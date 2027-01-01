// Run with: node scripts/migrate-now-engagement.mjs
// or:       node --env-file=.env.local scripts/migrate-now-engagement.mjs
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

  // Ensure prerequisite tables exist for fresh databases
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

  // 1. /now timeline entry comments (2-level threaded, moderation-ready)
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.ga_now_comments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_id uuid NOT NULL REFERENCES public.ga_now_entries(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.ga_users(id) ON DELETE CASCADE,
      parent_id uuid REFERENCES public.ga_now_comments(id) ON DELETE CASCADE,
      reply_to_id uuid REFERENCES public.ga_now_comments(id) ON DELETE SET NULL,
      content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000),
      hidden_at timestamptz,
      hidden_by uuid REFERENCES public.ga_users(id) ON DELETE SET NULL,
      deleted_at timestamptz,
      deleted_by uuid REFERENCES public.ga_users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ga_now_comments_no_self_parent CHECK (parent_id IS DISTINCT FROM id),
      CONSTRAINT ga_now_comments_no_self_reply_to CHECK (reply_to_id IS DISTINCT FROM id)
    )
  `);

  await client.query(`
    ALTER TABLE public.ga_now_comments
      ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
      ADD COLUMN IF NOT EXISTS hidden_by uuid REFERENCES public.ga_users(id) ON DELETE SET NULL
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_comments_entry_created_idx
      ON public.ga_now_comments (entry_id, created_at DESC)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_comments_created_idx
      ON public.ga_now_comments (created_at DESC)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_comments_parent_created_idx
      ON public.ga_now_comments (parent_id, created_at ASC)
      WHERE parent_id IS NOT NULL
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_comments_user_created_idx
      ON public.ga_now_comments (user_id, created_at DESC)
  `);

  // 2. /now timeline entry reactions (Uniiem ID users + HMAC-hashed guests)
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.ga_now_reactions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_id uuid NOT NULL REFERENCES public.ga_now_entries(id) ON DELETE CASCADE,
      reaction_type text NOT NULL CHECK (reaction_type IN ('like', 'insightful', 'cheer', 'qsl')),
      actor_key text NOT NULL CHECK (actor_key ~ '^(user|guest):[a-zA-Z0-9_-]{8,128}$'),
      user_id uuid REFERENCES public.ga_users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT ga_now_reactions_actor_user_consistency CHECK (
        (user_id IS NOT NULL AND actor_key = 'user:' || user_id::text)
        OR (user_id IS NULL AND actor_key LIKE 'guest:%')
      ),
      CONSTRAINT ga_now_reactions_entry_actor_type_uniq UNIQUE (entry_id, actor_key, reaction_type)
    )
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_reactions_entry_type_idx
      ON public.ga_now_reactions (entry_id, reaction_type)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS ga_now_reactions_actor_created_idx
      ON public.ga_now_reactions (actor_key, created_at DESC)
  `);

  await client.query("COMMIT");

  const { rows } = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('ga_now_comments', 'ga_now_reactions')
    ORDER BY table_name
  `);
  console.log("Now engagement tables ready:", rows.map((row) => row.table_name).join(", "));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
