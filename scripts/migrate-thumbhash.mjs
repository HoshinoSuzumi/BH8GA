// Run after migrate-projects.mjs with node --env-file=.env.local scripts/migrate-thumbhash.mjs
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import sharp from "sharp";
import { rgbaToThumbHash } from "thumbhash";

const db = new Client({ connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL });

async function readImage(src) {
  if (/^\/works\/[\w-]+\.\w+$/.test(src)) {
    return readFile(new URL(`../public${src}`, import.meta.url));
  }
  if (!/^https:\/\/[\w.-]+\.blob\.vercel-storage\.com\//.test(src)) return null;
  const response = await fetch(src, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

await db.connect();
try {
  for (const [table, column] of [
    ["ga_projects", "icon"],
    ["ga_card_designs", "image"],
  ]) {
    await db.query(`ALTER TABLE public.${table} ADD COLUMN IF NOT EXISTS thumbhash text`);
    const { rows } = await db.query(
      `SELECT id, ${column} AS src FROM public.${table} WHERE thumbhash IS NULL`,
    );
    for (const { id, src } of rows) {
      try {
        const bytes = await readImage(src);
        if (!bytes) continue;
        const { data, info } = await sharp(bytes)
          .autoOrient()
          .resize(100, 100, { fit: "inside", withoutEnlargement: true })
          .toColourspace("srgb")
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const hash = rgbaToThumbHash(info.width, info.height, data);
        await db.query(
          `UPDATE public.${table} SET thumbhash = $1 WHERE id = $2 AND ${column} = $3 AND thumbhash IS NULL`,
          [Buffer.from(hash).toString("base64"), id, src],
        );
      } catch (error) {
        console.error(table, id, error.message);
        process.exitCode = 1;
      }
    }
    console.log(
      table,
      (await db.query(`SELECT count(thumbhash) AS hashed, count(*) AS total FROM public.${table}`))
        .rows[0],
    );
  }
} finally {
  await db.end();
}
