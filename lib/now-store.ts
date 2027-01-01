import "server-only";

import { sql } from "kysely";
import { unstable_cache } from "next/cache";
import { requireAdmin } from "@/lib/auth-guards";
import { getDb, hasDatabaseConfig } from "@/lib/db";
import { renderPostMarkdown } from "@/lib/md2html";
import {
  DEFAULT_NOW_METADATA,
  NOW_ENTRY_MAX_LENGTH,
  normalizeNowEntryContent,
  normalizeNowLocation,
  normalizeNowTag,
  sanitizeNowMetadata,
  type AdminNowData,
  type NowEntryDTO,
  type NowMetadataConfig,
} from "@/lib/now";
import { isUuid } from "@/lib/request-security";

export const NOW_CACHE_TAG = "site-now-status";
const NOW_SETTINGS_KEY = "now_status";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapEntryRow(row: {
  id: string;
  content: string;
  tag: string;
  location: string;
  hidden: boolean;
  created_at: Date;
  updated_at: Date;
}): NowEntryDTO {
  return {
    id: row.id,
    content: row.content,
    tag: row.tag,
    location: row.location,
    hidden: row.hidden,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function ensureNowTables() {
  const database = getDb();
  await sql`
    CREATE TABLE IF NOT EXISTS public.ga_site_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(database);
  await sql`
    CREATE TABLE IF NOT EXISTS public.ga_now_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 5000),
      tag text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT '',
      hidden boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(database);
  return database;
}

async function readMetadataFromDB(): Promise<NowMetadataConfig> {
  if (!hasDatabaseConfig()) {
    return DEFAULT_NOW_METADATA;
  }
  try {
    const row = await getDb()
      .selectFrom("ga_site_settings")
      .select(["value", "updated_at"])
      .where("key", "=", NOW_SETTINGS_KEY)
      .executeTakeFirst();
    if (!row) {
      return DEFAULT_NOW_METADATA;
    }
    const clean = sanitizeNowMetadata(row.value);
    if (!clean.updatedAt && row.updated_at) {
      clean.updatedAt = toIso(row.updated_at);
    }
    return clean;
  } catch {
    return DEFAULT_NOW_METADATA;
  }
}

async function readVisibleEntriesFromDB(): Promise<NowEntryDTO[]> {
  if (!hasDatabaseConfig()) {
    return [];
  }
  try {
    const rows = await getDb()
      .selectFrom("ga_now_entries")
      .selectAll()
      .where("hidden", "=", false)
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .execute();
    return rows.map(mapEntryRow);
  } catch {
    return [];
  }
}

const getCachedPublicNow = unstable_cache(
  async () => {
    const [metadata, entries] = await Promise.all([
      readMetadataFromDB(),
      readVisibleEntriesFromDB(),
    ]);
    return { metadata, entries };
  },
  ["site-now-public-data"],
  {
    tags: [NOW_CACHE_TAG],
    revalidate: 300,
  },
);

export async function getPublicNowData(): Promise<{
  metadata: NowMetadataConfig;
  entries: NowEntryDTO[];
}> {
  if (!hasDatabaseConfig()) {
    return { metadata: DEFAULT_NOW_METADATA, entries: [] };
  }
  const cached = await getCachedPublicNow();
  return {
    metadata: sanitizeNowMetadata(cached.metadata),
    entries: cached.entries,
  };
}

async function attachEntryHtml(entry: NowEntryDTO): Promise<NowEntryDTO> {
  const rendered = await renderPostMarkdown(entry.content);
  return { ...entry, html: rendered.html };
}

export async function getAdminNowData(): Promise<AdminNowData> {
  await requireAdmin();
  if (!hasDatabaseConfig()) {
    return { metadata: DEFAULT_NOW_METADATA, entries: [] };
  }
  const [metadata, rows] = await Promise.all([
    readMetadataFromDB(),
    getDb()
      .selectFrom("ga_now_entries")
      .selectAll()
      .orderBy("created_at", "desc")
      .orderBy("id", "desc")
      .execute()
      .catch(() => []),
  ]);
  const entries = await Promise.all(rows.map((row) => attachEntryHtml(mapEntryRow(row))));
  return {
    metadata,
    entries,
  };
}

export async function getAdminNowSummary(): Promise<{
  total: number;
  visible: number;
  hidden: number;
}> {
  await requireAdmin();
  if (!hasDatabaseConfig()) {
    return { total: 0, visible: 0, hidden: 0 };
  }
  try {
    const rows = await getDb().selectFrom("ga_now_entries").select("hidden").execute();
    const hidden = rows.filter((row) => row.hidden).length;
    return { total: rows.length, visible: rows.length - hidden, hidden };
  } catch {
    return { total: 0, visible: 0, hidden: 0 };
  }
}

export async function saveNowMetadata(next: NowMetadataConfig): Promise<NowMetadataConfig> {
  await requireAdmin();
  const database = await ensureNowTables();
  const nowIso = new Date().toISOString();
  const clean: NowMetadataConfig = {
    ...sanitizeNowMetadata(next),
    updatedAt: nowIso,
  };

  await sql`
    INSERT INTO public.ga_site_settings (key, value, updated_at)
    VALUES (${NOW_SETTINGS_KEY}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (key)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `.execute(database);

  return clean;
}

export async function createNowEntry(input: {
  content: string;
  tag?: string;
  location?: string;
}): Promise<NowEntryDTO> {
  await requireAdmin();
  const content = normalizeNowEntryContent(input.content);
  if (!content) {
    throw new Error("EMPTY_CONTENT");
  }
  if (content.length > NOW_ENTRY_MAX_LENGTH) {
    throw new Error("CONTENT_TOO_LONG");
  }

  const database = await ensureNowTables();
  const inserted = await database
    .insertInto("ga_now_entries")
    .values({
      content,
      tag: normalizeNowTag(input.tag),
      location: normalizeNowLocation(input.location),
      hidden: false,
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  return attachEntryHtml(mapEntryRow(inserted));
}

export async function updateNowEntry(
  id: string,
  input: { content: string; tag?: string; location?: string },
): Promise<NowEntryDTO> {
  await requireAdmin();
  if (!isUuid(id)) {
    throw new Error("INVALID_ID");
  }
  const content = normalizeNowEntryContent(input.content);
  if (!content) {
    throw new Error("EMPTY_CONTENT");
  }
  if (content.length > NOW_ENTRY_MAX_LENGTH) {
    throw new Error("CONTENT_TOO_LONG");
  }

  const updated = await getDb()
    .updateTable("ga_now_entries")
    .set({
      content,
      tag: normalizeNowTag(input.tag),
      location: normalizeNowLocation(input.location),
      updated_at: new Date(),
    })
    .where("id", "=", id)
    .returningAll()
    .executeTakeFirst();

  if (!updated) {
    throw new Error("NOT_FOUND");
  }
  return attachEntryHtml(mapEntryRow(updated));
}

export async function setNowEntryHidden(id: string, hidden: boolean): Promise<NowEntryDTO> {
  await requireAdmin();
  if (!isUuid(id)) {
    throw new Error("INVALID_ID");
  }

  const updated = await getDb()
    .updateTable("ga_now_entries")
    .set({
      hidden,
      updated_at: new Date(),
    })
    .where("id", "=", id)
    .returningAll()
    .executeTakeFirst();

  if (!updated) {
    throw new Error("NOT_FOUND");
  }
  return attachEntryHtml(mapEntryRow(updated));
}

export async function deleteNowEntry(id: string): Promise<{ ok: true; deletedId: string }> {
  await requireAdmin();
  if (!isUuid(id)) {
    throw new Error("INVALID_ID");
  }

  const deleted = await getDb()
    .deleteFrom("ga_now_entries")
    .where("id", "=", id)
    .returning("id")
    .executeTakeFirst();

  if (!deleted) {
    throw new Error("NOT_FOUND");
  }
  return { ok: true, deletedId: deleted.id };
}
