import { readFileSync } from "node:fs";
import { Client } from "pg";

function loadEnv(path) {
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return env;
}

const env = loadEnv(new URL("../.env.local", import.meta.url));
const client = new Client({ connectionString: env.POSTGRES_URL || env.DATABASE_URL });

await client.connect();

await client.query(`
  CREATE TABLE IF NOT EXISTS ga_posts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    title text NOT NULL,
    excerpt text NOT NULL DEFAULT '',
    content text NOT NULL DEFAULT '',
    tags text[] NOT NULL DEFAULT '{}',
    status text NOT NULL DEFAULT 'draft',
    comments_enabled boolean NOT NULL DEFAULT true,
    reactions_enabled boolean NOT NULL DEFAULT true,
    published_at timestamptz,
    create_at timestamptz NOT NULL DEFAULT now(),
    update_at timestamptz NOT NULL DEFAULT now()
  )
`);

await client.query(`
  CREATE INDEX IF NOT EXISTS ga_posts_status_published_at_idx
    ON ga_posts (status, published_at DESC)
`);

await client.query(`
  CREATE INDEX IF NOT EXISTS ga_posts_status_create_at_idx
    ON ga_posts (status, create_at DESC)
`);

await client.end();

console.log("ga_posts is ready");
