import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { Client } from "pg";

function loadEnv(path) {
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return env;
}

const env = loadEnv(fileURLToPath(new URL("../.env.local", import.meta.url)));
const postsDirectory = fileURLToPath(new URL("../_posts", import.meta.url));
const client = new Client({ connectionString: env.POSTGRES_URL || env.DATABASE_URL });

await client.connect();

for (const file of readdirSync(postsDirectory).filter((name) => name.endsWith(".md"))) {
  const slug = file.replace(/\.md$/, "");
  const { data, content } = matter(readFileSync(join(postsDirectory, file), "utf8"));
  const publishedAt = data.date ? new Date(data.date) : new Date();

  await client.query(
    `INSERT INTO ga_posts (slug, title, excerpt, content, tags, status, published_at, create_at, update_at)
     VALUES ($1, $2, $3, $4, $5, 'published', $6, $6, $6)
     ON CONFLICT (slug) DO NOTHING`,
    [slug, data.title ?? slug, data.excerpt ?? "", content, data.tags ?? [], publishedAt],
  );

  console.log(`seeded ${slug}`);
}

await client.end();
