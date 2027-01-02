import "server-only";

import { sql } from "kysely";
import { getDb, hasDatabaseConfig } from "@/lib/db";
import { decodeThumbhash } from "@/lib/thumbhash";

export interface MediaAsset {
  url: string;
  thumbhash: string;
  width: number | null;
  height: number | null;
}

const MEDIA_ASSET_CACHE_MAX_ENTRIES = 2000;
const MAX_PG_INT32 = 2_147_483_647;

const globalMediaStore = globalThis as typeof globalThis & {
  __bh8gaMediaAssetCache?: Map<string, MediaAsset>;
  __bh8gaMediaAssetsTablePromise?: Promise<void>;
};

const mediaAssetCache = (globalMediaStore.__bh8gaMediaAssetCache ??= new Map<string, MediaAsset>());

function normalizeDimension(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > MAX_PG_INT32
  ) {
    return null;
  }
  return value;
}

function writeCachedMediaAsset(asset: MediaAsset): void {
  if (mediaAssetCache.has(asset.url)) {
    mediaAssetCache.delete(asset.url);
  } else if (mediaAssetCache.size >= MEDIA_ASSET_CACHE_MAX_ENTRIES) {
    const oldestKey = mediaAssetCache.keys().next().value;
    if (oldestKey !== undefined) {
      mediaAssetCache.delete(oldestKey);
    }
  }
  mediaAssetCache.set(asset.url, asset);
}

export async function ensureMediaAssetsTable(): Promise<void> {
  if (!globalMediaStore.__bh8gaMediaAssetsTablePromise) {
    const database = getDb();
    globalMediaStore.__bh8gaMediaAssetsTablePromise = sql`
      CREATE TABLE IF NOT EXISTS public.ga_media_assets (
        url text PRIMARY KEY,
        thumbhash text NOT NULL,
        width integer,
        height integer,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `
      .execute(database)
      .then(() => undefined)
      .catch((error) => {
        globalMediaStore.__bh8gaMediaAssetsTablePromise = undefined;
        throw error;
      });
  }

  return globalMediaStore.__bh8gaMediaAssetsTablePromise;
}

export async function saveMediaAsset(input: MediaAsset): Promise<void> {
  const url = input.url.trim();
  if (!url) {
    throw new Error("Invalid media asset URL");
  }

  const thumbhash = input.thumbhash.trim();
  if (!decodeThumbhash(thumbhash)) {
    throw new Error("Invalid thumbhash");
  }

  const width = normalizeDimension(input.width);
  const height = normalizeDimension(input.height);

  await ensureMediaAssetsTable();

  const result = await sql<MediaAsset>`
    INSERT INTO public.ga_media_assets (url, thumbhash, width, height)
    VALUES (${url}, ${thumbhash}, ${width}, ${height})
    ON CONFLICT (url)
    DO UPDATE SET
      thumbhash = EXCLUDED.thumbhash,
      width = COALESCE(EXCLUDED.width, public.ga_media_assets.width),
      height = COALESCE(EXCLUDED.height, public.ga_media_assets.height)
    RETURNING url, thumbhash, width, height
  `.execute(getDb());

  const row = result.rows[0];
  writeCachedMediaAsset(
    row
      ? {
          url: row.url,
          thumbhash: row.thumbhash,
          width: normalizeDimension(row.width),
          height: normalizeDimension(row.height),
        }
      : { url, thumbhash, width, height },
  );
}

export async function getMediaAssetsByUrls(
  urls: readonly string[],
): Promise<Map<string, MediaAsset>> {
  const result = new Map<string, MediaAsset>();
  const seen = new Set<string>();
  const misses: string[] = [];

  for (const rawUrl of urls) {
    const url = rawUrl.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const cached = mediaAssetCache.get(url);
    if (cached) {
      result.set(url, cached);
    } else {
      misses.push(url);
    }
  }

  if (misses.length === 0 || !hasDatabaseConfig()) {
    return result;
  }

  try {
    const rows = await getDb()
      .selectFrom("ga_media_assets")
      .select(["url", "thumbhash", "width", "height"])
      .where("url", "in", misses)
      .execute();

    for (const row of rows) {
      const asset: MediaAsset = {
        url: row.url,
        thumbhash: row.thumbhash,
        width: normalizeDimension(row.width),
        height: normalizeDimension(row.height),
      };
      writeCachedMediaAsset(asset);
      result.set(asset.url, asset);
    }
  } catch {
    // Gracefully fall back if the table does not exist yet on a cold database.
  }

  return result;
}
