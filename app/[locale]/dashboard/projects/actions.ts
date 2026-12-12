"use server";

import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { head } from "@vercel/blob";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE, PROJECT_ICON_PREFIX } from "@/lib/blob-config";
import { deleteBlob, isBlobUrl } from "@/lib/blob";
import { projectsDB } from "@/lib/project-store";
import { decodeThumbhash } from "@/lib/thumbhash";
import { library, type ProjectCopy } from "@/lib/projects";
import { locales } from "@/navigation";

async function removeUpload(icon: string) {
  if (isBlobUrl(icon) && new URL(icon).pathname.startsWith(`/${PROJECT_ICON_PREFIX}`))
    await deleteBlob(icon);
}

export async function changeProject(data: FormData) {
  if (!(await auth())?.user) return "unauthorized";
  const field = (key: string) => String(data.get(key) ?? "").trim();
  const action = field("action");
  const id = Number(field("id"));
  if (!Number.isSafeInteger(id) || id < 0 || (!id && action !== "save")) return "invalid";
  const db = projectsDB();
  if (action === "delete") {
    const removed = await db
      .deleteFrom("ga_projects")
      .where("id", "=", id)
      .returning("icon")
      .executeTakeFirstOrThrow();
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
          .select(["icon", "thumbhash"])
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
    const values = { translations, href, icon, thumbhash, hidden: field("hidden") === "on" };
    try {
      if (id)
        await db
          .updateTable("ga_projects")
          .set(values)
          .where("id", "=", id)
          .where("icon", "=", old!.icon)
          .returning("id")
          .executeTakeFirstOrThrow();
      else await db.insertInto("ga_projects").values(values).execute();
    } catch (error) {
      if (uploaded) await removeUpload(icon);
      throw error;
    }
    if (old && old.icon !== icon) await removeUpload(old.icon);
  } else return "invalid";
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/dashboard/projects", "page");
  return "ok";
}
