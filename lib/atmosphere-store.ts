import { createKysely } from "@vercel/postgres-kysely";
import { sql } from "kysely";
import { unstable_cache } from "next/cache";
import { auth } from "@/auth";
import type { DB } from "@/types/database";
import { getAtmosphereConfig, sanitizeAtmosphere, type AtmosphereConfig } from "@/lib/atmosphere";

export const ATMOSPHERE_CACHE_TAG = "site-atmosphere";
const ATMOSPHERE_KEY = "atmosphere";

let db: ReturnType<typeof createKysely<DB>> | undefined;

function settingsDB() {
  return (db ??= createKysely<DB>());
}

function hasDatabaseConfig(): boolean {
  return Boolean(process.env.POSTGRES_URL || process.env.DATABASE_URL);
}

async function readAtmosphereFromDB(): Promise<AtmosphereConfig> {
  if (!hasDatabaseConfig()) {
    return getAtmosphereConfig();
  }
  try {
    const row = await settingsDB()
      .selectFrom("ga_site_settings")
      .select("value")
      .where("key", "=", ATMOSPHERE_KEY)
      .executeTakeFirst();
    if (!row) {
      return getAtmosphereConfig();
    }
    return sanitizeAtmosphere(row.value);
  } catch {
    return getAtmosphereConfig();
  }
}

const getCachedAtmosphere = unstable_cache(readAtmosphereFromDB, ["site-atmosphere-config"], {
  tags: [ATMOSPHERE_CACHE_TAG],
  revalidate: 300,
});

export async function getStoredAtmosphere(): Promise<AtmosphereConfig> {
  if (!hasDatabaseConfig()) {
    return getAtmosphereConfig();
  }
  // Always normalize after cache retrieval so warm caches from older schemas hydrate newly added effects safely.
  return sanitizeAtmosphere(await getCachedAtmosphere());
}

export async function getAdminAtmosphere(): Promise<AtmosphereConfig | null> {
  if (!(await auth())?.user) return null;
  return readAtmosphereFromDB();
}

export async function saveAtmosphereConfig(next: AtmosphereConfig): Promise<AtmosphereConfig> {
  const clean = sanitizeAtmosphere(next);
  const database = settingsDB();

  await sql`
    CREATE TABLE IF NOT EXISTS public.ga_site_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(database);

  await sql`
    INSERT INTO public.ga_site_settings (key, value, updated_at)
    VALUES (${ATMOSPHERE_KEY}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (key)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `.execute(database);

  return clean;
}
