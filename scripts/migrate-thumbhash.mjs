// Run after migrate-projects.mjs with:
//   node scripts/migrate-thumbhash.mjs
// or:
//   node --env-file=.env.local scripts/migrate-thumbhash.mjs
import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import sharp from "sharp";
import { rgbaToThumbHash } from "thumbhash";

const LOCAL_WORK_ASSET_PATTERN = /^\/works\/[\w-]+\.\w+$/;
const LOCAL_POST_ASSET_PATTERN = /^\/assets\/posts\/[a-zA-Z0-9/_-]+\.[a-zA-Z0-9]+$/;
const BLOB_URL_PATTERN = /^https:\/\/[\w.-]+\.blob\.vercel-storage\.com\//;
const IMAGE_EXTENSION_PATTERN = /\.(png|jpe?g|webp|gif|avif)$/i;
const MARKDOWN_IMAGE_PATTERN = /!\[[^\]]*\]\(\s*(?:<([^>\r\n]+)>|([^\s)\r\n]+))/g;
const INLINE_BLOB_URL_PATTERN = /https:\/\/[\w.-]+\.blob\.vercel-storage\.com\/[^\s"'<>()[\]]+/g;
const INLINE_LOCAL_POST_URL_PATTERN =
  /(?:^|[\s("'<=])(\/assets\/posts\/[a-zA-Z0-9/_-]+\.[a-zA-Z0-9]+)/g;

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

const db = new Client({ connectionString });

function isAllowedBlobUrl(src) {
  if (!BLOB_URL_PATTERN.test(src) || src.includes("..")) {
    return false;
  }
  try {
    const parsed = new URL(src);
    return (
      parsed.protocol === "https:" &&
      !parsed.port &&
      !parsed.username &&
      !parsed.password &&
      parsed.hostname.toLowerCase().endsWith(".blob.vercel-storage.com") &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

function isSupportedMediaAssetUrl(src) {
  if (LOCAL_POST_ASSET_PATTERN.test(src) && !src.includes("..") && !src.includes("//")) {
    return true;
  }
  return isAllowedBlobUrl(src);
}

function cleanCandidateUrl(raw) {
  let cleaned = raw.trim();
  if (cleaned.startsWith("<") && cleaned.endsWith(">")) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.replace(/[.,;!?]+$/, "");
}

function extractMediaUrlsFromText(text, urls) {
  if (typeof text !== "string" || !text) return;

  for (const match of text.matchAll(MARKDOWN_IMAGE_PATTERN)) {
    const candidate = cleanCandidateUrl(match[1] ?? match[2] ?? "");
    if (isSupportedMediaAssetUrl(candidate)) {
      urls.add(candidate);
    }
  }

  for (const match of text.matchAll(INLINE_BLOB_URL_PATTERN)) {
    const candidate = cleanCandidateUrl(match[0]);
    if (isSupportedMediaAssetUrl(candidate)) {
      urls.add(candidate);
    }
  }

  for (const match of text.matchAll(INLINE_LOCAL_POST_URL_PATTERN)) {
    const candidate = cleanCandidateUrl(match[1] ?? "");
    if (isSupportedMediaAssetUrl(candidate)) {
      urls.add(candidate);
    }
  }
}

function collectStringsFromJson(value, out) {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      collectStringsFromJson(item, out);
    }
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) {
      collectStringsFromJson(item, out);
    }
  }
}

async function collectLocalPostImages(dirUrl, webPrefix, urls) {
  let entries;
  try {
    entries = await readdir(dirUrl, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  }

  for (const entry of entries) {
    const nextWebPath = `${webPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      await collectLocalPostImages(
        new URL(`${encodeURIComponent(entry.name)}/`, dirUrl),
        nextWebPath,
        urls,
      );
    } else if (
      entry.isFile() &&
      IMAGE_EXTENSION_PATTERN.test(entry.name) &&
      isSupportedMediaAssetUrl(nextWebPath)
    ) {
      urls.add(nextWebPath);
    }
  }
}

async function tableExists(tableName) {
  const { rows } = await db.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
    [tableName],
  );
  return rows.length > 0;
}

async function readImage(src) {
  if (LOCAL_WORK_ASSET_PATTERN.test(src)) {
    return readFile(new URL(`../public${src}`, import.meta.url));
  }
  if (LOCAL_POST_ASSET_PATTERN.test(src) && !src.includes("..") && !src.includes("//")) {
    return readFile(new URL(`../public${src}`, import.meta.url));
  }
  if (!isAllowedBlobUrl(src)) return null;
  const response = await fetch(src, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function computeThumbhashAndDimensions(bytes) {
  const metadata = await sharp(bytes).metadata();
  const rotated =
    typeof metadata.orientation === "number" &&
    metadata.orientation >= 5 &&
    metadata.orientation <= 8;
  const rawWidth = metadata.autoOrient?.width ?? (rotated ? metadata.height : metadata.width);
  const rawHeight = metadata.autoOrient?.height ?? (rotated ? metadata.width : metadata.height);
  const width = Number.isSafeInteger(rawWidth) && rawWidth > 0 ? rawWidth : null;
  const height = Number.isSafeInteger(rawHeight) && rawHeight > 0 ? rawHeight : null;

  const { data, info } = await sharp(bytes)
    .autoOrient()
    .resize(100, 100, { fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const thumbhash = Buffer.from(rgbaToThumbHash(info.width, info.height, data)).toString("base64");
  return { thumbhash, width, height };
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

  await db.query(`
    CREATE TABLE IF NOT EXISTS public.ga_media_assets (
      url text PRIMARY KEY,
      thumbhash text NOT NULL,
      width integer,
      height integer,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const mediaUrls = new Set();

  if (await tableExists("ga_posts")) {
    const { rows } = await db.query(`SELECT content FROM public.ga_posts`);
    for (const row of rows) {
      extractMediaUrlsFromText(row.content, mediaUrls);
    }
  }

  if (await tableExists("ga_now_entries")) {
    const { rows } = await db.query(`SELECT content FROM public.ga_now_entries`);
    for (const row of rows) {
      extractMediaUrlsFromText(row.content, mediaUrls);
    }
  }

  if (await tableExists("ga_site_settings")) {
    const { rows } = await db.query(
      `SELECT value FROM public.ga_site_settings WHERE key = 'home_bio'`,
    );
    const bioStrings = [];
    for (const row of rows) {
      collectStringsFromJson(row.value, bioStrings);
    }
    for (const text of bioStrings) {
      extractMediaUrlsFromText(text, mediaUrls);
    }
  }

  await collectLocalPostImages(
    new URL("../public/assets/posts/", import.meta.url),
    "/assets/posts",
    mediaUrls,
  );

  const { rows: existingRows } = await db.query(
    `SELECT url FROM public.ga_media_assets WHERE thumbhash IS NOT NULL AND width IS NOT NULL AND height IS NOT NULL`,
  );
  const existingCompleteUrls = new Set(existingRows.map((row) => row.url));

  for (const src of mediaUrls) {
    if (existingCompleteUrls.has(src)) continue;
    try {
      const bytes = await readImage(src);
      if (!bytes) continue;
      const { thumbhash, width, height } = await computeThumbhashAndDimensions(bytes);
      await db.query(
        `
          INSERT INTO public.ga_media_assets (url, thumbhash, width, height)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (url)
          DO UPDATE SET
            thumbhash = EXCLUDED.thumbhash,
            width = COALESCE(EXCLUDED.width, public.ga_media_assets.width),
            height = COALESCE(EXCLUDED.height, public.ga_media_assets.height)
        `,
        [src, thumbhash, width, height],
      );
    } catch (error) {
      console.error("ga_media_assets", src, error.message);
      process.exitCode = 1;
    }
  }

  console.log(
    "ga_media_assets",
    (
      await db.query(
        `SELECT count(thumbhash) AS hashed, count(*) AS total FROM public.ga_media_assets`,
      )
    ).rows[0],
  );
} finally {
  await db.end();
}
