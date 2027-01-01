// Run with: node scripts/migrate-now.mjs
// or:       node --env-file=.env.local scripts/migrate-now.mjs
import { existsSync, readFileSync } from "node:fs";
import { Client } from "pg";

function loadFallbackEnv(url) {
  if (!existsSync(url)) return {};
  const env = {};
  for (const line of readFileSync(url, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

const fallbackEnv =
  process.env.POSTGRES_URL || process.env.DATABASE_URL
    ? {}
    : loadFallbackEnv(new URL("../.env.local", import.meta.url));

const connectionString =
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  fallbackEnv.POSTGRES_URL ||
  fallbackEnv.DATABASE_URL;

if (!connectionString) {
  throw new Error("Missing POSTGRES_URL or DATABASE_URL environment variable.");
}

const client = new Client({ connectionString });

await client.connect();
try {
  await client.query("BEGIN");

  await client.query(`
    CREATE TABLE IF NOT EXISTS public.ga_now_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 5000),
      tag text NOT NULL DEFAULT '',
      location text NOT NULL DEFAULT '',
      hidden boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_entries_visible_created_idx
      ON public.ga_now_entries (hidden, created_at DESC)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_entries_created_idx
      ON public.ga_now_entries (created_at DESC)
  `);

  await client.query("COMMIT");

  const { rows } = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'ga_now_entries'
  `);
  console.log("Now table ready:", rows.map((row) => row.table_name).join(", "));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
