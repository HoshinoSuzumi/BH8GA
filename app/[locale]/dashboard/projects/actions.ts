"use server";

import { revalidatePath } from "next/cache";
import { head } from "@vercel/blob";
import { sql } from "kysely";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE, PROJECT_ICON_PREFIX } from "@/lib/blob-config";
import { deleteBlob, isBlobUrl } from "@/lib/blob";
import { projectsDB } from "@/lib/project-store";
import { decodeThumbhash } from "@/lib/thumbhash";
import { library, type ProjectCopy } from "@/lib/projects";
import { locales } from "@/navigation";

function parsePositiveInt(raw: string, max = 10000): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > max) return null;
  return value;
}

async function removeUpload(icon: string) {
  if (isBlobUrl(icon) && new URL(icon).pathname.startsWith(`/${PROJECT_ICON_PREFIX}`))
    await deleteBlob(icon);
}

export async function changeProject(data: FormData) {
  if (!isAdminSession(await getSession())) return "unauthorized";
  const field = (key: string) => String(data.get(key) ?? "").trim();
  const action = field("action");
  const db = projectsDB();
  if (action === "reorder") {
    const raw = field("order");
    const parts = raw ? raw.split(",") : [];
    const ids: number[] = [];
    const seen = new Set<number>();
    for (const part of parts) {
      const parsed = parsePositiveInt(part.trim(), 2147483647);
      if (parsed === null || seen.has(parsed)) return "invalid";
      seen.add(parsed);
      ids.push(parsed);
    }
    if (!ids.length) return "invalid";
    const result = await sql<{ id: number }>`
      WITH incoming AS (
        SELECT id, ord::integer AS sort_order
        FROM unnest(${ids}::integer[]) WITH ORDINALITY AS t(id, ord)
      ),
      valid AS (
        SELECT
          (SELECT count(*) FROM public.ga_projects) = (SELECT count(*) FROM incoming)
          AND (SELECT count(*) FROM public.ga_projects p JOIN incoming i ON p.id = i.id)
            = (SELECT count(*) FROM incoming) AS ok
      )
      UPDATE public.ga_projects AS p
      SET sort_order = i.sort_order
      FROM incoming AS i, valid
      WHERE valid.ok AND p.id = i.id
      RETURNING p.id
    `.execute(db);
    if (result.rows.length !== ids.length) {
      revalidatePath("/[locale]/dashboard/projects", "page");
      return "stale";
    }
    revalidatePath("/[locale]", "page");
    revalidatePath("/[locale]/projects", "page");
    revalidatePath("/[locale]/dashboard/projects", "page");
    return "ok";
  }
  const id = Number(field("id"));
  if (!Number.isSafeInteger(id) || id < 0 || (!id && action !== "save")) return "invalid";
  if (action === "move") {
    const sortOrder = parsePositiveInt(field("sortOrder"));
    if (sortOrder === null) return "invalidOrder";
    const result = await sql<{ id: number }>`
      WITH others AS (
        SELECT id, row_number() OVER (ORDER BY sort_order ASC, id ASC)::integer AS rn
        FROM public.ga_projects
        WHERE id <> ${id}
      ),
      clamped AS (
        SELECT LEAST(GREATEST(${sortOrder}::integer, 1), (SELECT count(*)::integer FROM others) + 1) AS pos
      ),
      desired AS (
        SELECT ${id}::integer AS id, c.pos AS sort_order
        FROM clamped c
        WHERE EXISTS (SELECT 1 FROM public.ga_projects WHERE id = ${id})
        UNION ALL
        SELECT o.id, CASE WHEN o.rn >= c.pos THEN o.rn + 1 ELSE o.rn END AS sort_order
        FROM others o, clamped c
        WHERE EXISTS (SELECT 1 FROM public.ga_projects WHERE id = ${id})
      )
      UPDATE public.ga_projects AS p
      SET sort_order = d.sort_order
      FROM desired d
      WHERE p.id = d.id
      RETURNING p.id
    `.execute(db);
    if (!result.rows.length) {
      revalidatePath("/[locale]/dashboard/projects", "page");
      return "stale";
    }
  } else if (action === "delete") {
    const result = await sql<{ icon: string }>`
      WITH removed AS (
        DELETE FROM public.ga_projects
        WHERE id = ${id}
        RETURNING id, icon
      ),
      ranked AS (
        SELECT id, row_number() OVER (ORDER BY sort_order ASC, id ASC)::integer AS pos
        FROM public.ga_projects
        WHERE id NOT IN (SELECT id FROM removed)
      ),
      reindexed AS (
        UPDATE public.ga_projects AS p
        SET sort_order = r.pos
        FROM ranked AS r
        WHERE EXISTS (SELECT 1 FROM removed)
          AND p.id = r.id
          AND p.sort_order IS DISTINCT FROM r.pos
      )
      SELECT icon FROM removed
    `.execute(db);
    const removed = result.rows[0];
    if (!removed) {
      revalidatePath("/[locale]/dashboard/projects", "page");
      return "stale";
    }
    await removeUpload(removed.icon);
  } else if (action === "hide" || action === "show") {
    await db
      .updateTable("ga_projects")
      .set({ hidden: action === "hide" })
      .where("id", "=", id)
      .returning("id")
      .executeTakeFirstOrThrow();
  } else if (action === "save") {
    const href = field("href");
    if (
      href.length > 2048 ||
      !URL.canParse(href) ||
      !["http:", "https:"].includes(new URL(href).protocol)
    )
      return "invalid";
    const sortOrderRaw = field("sortOrder");
    const sortOrder = sortOrderRaw ? parsePositiveInt(sortOrderRaw) : null;
    if (sortOrderRaw && sortOrder === null) return "invalidOrder";
    const translations: Record<string, ProjectCopy> = {};
    for (const locale of locales) {
      const name = field(`name-${locale}`),
        desc = field(`desc-${locale}`);
      if (!name && !desc) continue;
      if (!name || !desc || name.length > 80 || desc.length > 300) return "invalid";
      translations[locale] = { name, desc };
    }
    if (!Object.keys(translations).length) return "invalid";
    const old = id
      ? await db
          .selectFrom("ga_projects")
          .select(["icon", "thumbhash", "sort_order"])
          .where("id", "=", id)
          .executeTakeFirstOrThrow()
      : null;
    let icon = field("icon");
    let thumbhash: string | null = null;
    let uploaded = false;
    if (icon === "upload") {
      thumbhash = field("thumbhash");
      if (!decodeThumbhash(thumbhash)) return "badImage";
      const path = field("pathname");
      if (
        !path.startsWith(PROJECT_ICON_PREFIX) ||
        !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(path.slice(PROJECT_ICON_PREFIX.length))
      )
        return "badImage";
      const blob = await head(path, { token: process.env.BLOB_READ_WRITE_TOKEN });
      if (
        blob.pathname !== path ||
        !ALLOWED_IMAGE_TYPES.includes(blob.contentType) ||
        blob.size > MAX_IMAGE_SIZE
      )
        return "badImage";
      icon = blob.url;
      const inUse = await db
        .selectFrom("ga_projects")
        .select("id")
        .where("icon", "=", icon)
        .executeTakeFirst();
      if (inUse) return "badImage";
      uploaded = true;
    } else if (icon === "keep" && old) {
      icon = old.icon;
      thumbhash = old.thumbhash;
    } else if (!library.some((key) => key === icon)) return "badImage";
    const hidden = field("hidden") === "on";
    try {
      if (id) {
        const targetPos = sortOrder ?? old!.sort_order;
        const result = await sql<{ id: number }>`
          WITH guard AS (
            SELECT id
            FROM public.ga_projects
            WHERE id = ${id} AND icon = ${old!.icon}
          ),
          others AS (
            SELECT id, row_number() OVER (ORDER BY sort_order ASC, id ASC)::integer AS rn
            FROM public.ga_projects
            WHERE id <> ${id}
          ),
          clamped AS (
            SELECT LEAST(GREATEST(${targetPos}::integer, 1), (SELECT count(*)::integer FROM others) + 1) AS pos
          ),
          desired AS (
            SELECT g.id, c.pos AS sort_order
            FROM guard g, clamped c
            UNION ALL
            SELECT o.id, CASE WHEN o.rn >= c.pos THEN o.rn + 1 ELSE o.rn END AS sort_order
            FROM others o, clamped c
            WHERE EXISTS (SELECT 1 FROM guard)
          )
          UPDATE public.ga_projects AS p
          SET
            sort_order = d.sort_order,
            translations = CASE WHEN p.id = ${id} THEN ${JSON.stringify(translations)}::jsonb ELSE p.translations END,
            href = CASE WHEN p.id = ${id} THEN ${href} ELSE p.href END,
            icon = CASE WHEN p.id = ${id} THEN ${icon} ELSE p.icon END,
            thumbhash = CASE WHEN p.id = ${id} THEN ${thumbhash} ELSE p.thumbhash END,
            hidden = CASE WHEN p.id = ${id} THEN ${hidden} ELSE p.hidden END
          FROM desired d
          WHERE p.id = d.id
            AND (p.id = ${id} OR p.sort_order IS DISTINCT FROM d.sort_order)
          RETURNING p.id
        `.execute(db);
        if (!result.rows.length) throw new Error("project update conflict");
      } else {
        const targetPos = sortOrder ?? 10000;
        await sql<{ id: number }>`
          WITH others AS (
            SELECT id, row_number() OVER (ORDER BY sort_order ASC, id ASC)::integer AS rn
            FROM public.ga_projects
          ),
          clamped AS (
            SELECT LEAST(GREATEST(${targetPos}::integer, 1), (SELECT count(*)::integer FROM others) + 1) AS pos
          ),
          shifted AS (
            UPDATE public.ga_projects AS p
            SET sort_order = CASE WHEN o.rn >= c.pos THEN o.rn + 1 ELSE o.rn END
            FROM others o, clamped c
            WHERE p.id = o.id
              AND p.sort_order IS DISTINCT FROM (CASE WHEN o.rn >= c.pos THEN o.rn + 1 ELSE o.rn END)
          )
          INSERT INTO public.ga_projects (translations, href, icon, thumbhash, hidden, sort_order)
          SELECT ${JSON.stringify(translations)}::jsonb, ${href}, ${icon}, ${thumbhash}, ${hidden}, c.pos
          FROM clamped c
          RETURNING id
        `.execute(db);
      }
    } catch (error) {
      if (uploaded) await removeUpload(icon);
      throw error;
    }
    if (old && old.icon !== icon) await removeUpload(old.icon);
  } else return "invalid";
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/projects", "page");
  revalidatePath("/[locale]/dashboard/projects", "page");
  return "ok";
}
