import { NextRequest, NextResponse } from "next/server";
import { parseMovieInput } from "@/lib/inline-badges";
import { isAllowedMovieImageUrl, resolveMovieLink } from "@/lib/movie";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 4500;
const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB cap for movie posters
const MAX_REDIRECTS = 3;
const COVER_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const COVER_CACHE_MAX_ENTRIES = 300;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const SAFE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

type CachedCover = {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
};

const globalMovieCover = globalThis as typeof globalThis & {
  __bh8gaMovieCoverCache?: Map<string, CachedCover>;
};
const coverCache = (globalMovieCover.__bh8gaMovieCoverCache ??= new Map<string, CachedCover>());

function readCachedCover(key: string): CachedCover | null {
  const entry = coverCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    coverCache.delete(key);
    return null;
  }
  return entry;
}

function writeCachedCover(key: string, bytes: Uint8Array, contentType: string) {
  if (coverCache.size >= COVER_CACHE_MAX_ENTRIES) {
    const oldestKey = coverCache.keys().next().value;
    if (oldestKey !== undefined) {
      coverCache.delete(oldestKey);
    }
  }
  coverCache.set(key, {
    bytes,
    contentType,
    expiresAt: Date.now() + COVER_CACHE_TTL_MS,
  });
}

function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return "image/gif";
  }
  return null;
}

async function readBoundedBytes(upstream: Response): Promise<Uint8Array | null> {
  const contentLength = Number(upstream.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    await upstream.body?.cancel();
    return null;
  }

  if (!upstream.body) {
    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }
    return new Uint8Array(arrayBuffer);
  }

  const reader = upstream.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_IMAGE_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }

  if (total === 0) return null;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function fetchCoverCandidate(
  initialUrl: string,
  referer?: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedMovieImageUrl(currentUrl)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const upstream = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: {
          "User-Agent": USER_AGENT,
          ...(referer ? { Referer: referer } : {}),
        },
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get("location");
        await upstream.body?.cancel();
        if (!location || hop === MAX_REDIRECTS) return null;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!upstream.ok) {
        await upstream.body?.cancel();
        return null;
      }

      const bytes = await readBoundedBytes(upstream);
      if (!bytes) return null;

      const contentType = sniffImageType(bytes);
      if (!contentType) return null;

      return { bytes, contentType };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  const parsed = parseMovieInput(rawUrl);
  if (!parsed) {
    return new NextResponse(null, {
      status: 400,
      headers: { ...SAFE_HEADERS, "Cache-Control": "no-store" },
    });
  }

  const cacheKey = parsed.canonicalUrl;
  const cached = readCachedCover(cacheKey);
  if (cached) {
    return new NextResponse(Buffer.from(cached.bytes), {
      status: 200,
      headers: {
        ...SAFE_HEADERS,
        "Content-Type": cached.contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
      },
    });
  }

  const metadata = await resolveMovieLink(parsed.canonicalUrl, "zh");
  const candidates = metadata?.coverCandidateUrls ?? [];
  const referer =
    parsed.provider === "bangumi"
      ? "https://bgm.tv/"
      : parsed.provider === "neodb"
        ? "https://neodb.social/"
        : undefined;

  for (const candidateUrl of candidates) {
    const result = await fetchCoverCandidate(candidateUrl, referer);
    if (result) {
      writeCachedCover(cacheKey, result.bytes, result.contentType);
      return new NextResponse(Buffer.from(result.bytes), {
        status: 200,
        headers: {
          ...SAFE_HEADERS,
          "Content-Type": result.contentType,
          "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
        },
      });
    }
  }

  return new NextResponse(null, {
    status: 404,
    headers: {
      ...SAFE_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}
