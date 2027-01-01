import { createKysely } from "@vercel/postgres-kysely";
import { sql } from "kysely";
import { unstable_cache } from "next/cache";
import { auth } from "@/auth";
import type { DB } from "@/types/database";
import { DEFAULT_HOME_BIO, sanitizeHomeBio, type HomeBioConfig } from "@/lib/bio";

export const HOME_BIO_CACHE_TAG = "site-home-bio";
const HOME_BIO_KEY = "home_bio";

let db: ReturnType<typeof createKysely<DB>> | undefined;

function settingsDB() {
  return (db ??= createKysely<DB>());
}

function hasDatabaseConfig(): boolean {
  return Boolean(process.env.POSTGRES_URL || process.env.DATABASE_URL);
}

async function ensureSiteSettingsTable() {
  const database = settingsDB();
  await sql`
    CREATE TABLE IF NOT EXISTS public.ga_site_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(database);
  return database;
}

async function readHomeBioFromDB(): Promise<HomeBioConfig> {
  if (!hasDatabaseConfig()) {
    return DEFAULT_HOME_BIO;
  }
  try {
    const row = await settingsDB()
      .selectFrom("ga_site_settings")
      .select("value")
      .where("key", "=", HOME_BIO_KEY)
      .executeTakeFirst();
    if (!row) {
      return DEFAULT_HOME_BIO;
    }
    return sanitizeHomeBio(row.value);
  } catch {
    return DEFAULT_HOME_BIO;
  }
}

const getCachedHomeBio = unstable_cache(readHomeBioFromDB, ["site-home-bio-config"], {
  tags: [HOME_BIO_CACHE_TAG],
  revalidate: 300,
});

export async function getStoredHomeBio(): Promise<HomeBioConfig> {
  if (!hasDatabaseConfig()) {
    return DEFAULT_HOME_BIO;
  }
  return sanitizeHomeBio(await getCachedHomeBio());
}

export async function getAdminHomeBio(): Promise<HomeBioConfig | null> {
  if (!(await auth())?.user) return null;
  return readHomeBioFromDB();
}

export async function saveHomeBioConfig(next: HomeBioConfig): Promise<HomeBioConfig> {
  const clean = sanitizeHomeBio(next);
  const database = await ensureSiteSettingsTable();

  await sql`
    INSERT INTO public.ga_site_settings (key, value, updated_at)
    VALUES (${HOME_BIO_KEY}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (key)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `.execute(database);

  return clean;
}

export async function resetHomeBioConfig(): Promise<HomeBioConfig> {
  const database = await ensureSiteSettingsTable();

  await sql`
    DELETE FROM public.ga_site_settings
    WHERE key = ${HOME_BIO_KEY}
  `.execute(database);

  return DEFAULT_HOME_BIO;
}
