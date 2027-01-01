import { NextRequest, NextResponse } from "next/server";
import { parseBookInput, type ParsedBookRef } from "@/lib/inline-badges";
import { isAllowedBookImageUrl, resolveBookLink } from "@/lib/book";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 4500;
const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB cap for book covers
const MAX_REDIRECTS = 4;
const COVER_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const COVER_CACHE_MAX_ENTRIES = 300;
const USER_AGENT = "BH8GA/1.0 (https://bh8.ga)";

const SAFE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

type CachedCover = {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
};

const globalBookCover = globalThis as typeof globalThis & {
  __bh8gaBookCoverCache?: Map<string, CachedCover>;
};
const coverCache = (globalBookCover.__bh8gaBookCoverCache ??= new Map<string, CachedCover>());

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

async function readBoundedBytes(upstream: Response, maxBytes: number): Promise<Uint8Array | null> {
  const contentLengthHeader = upstream.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await upstream.body?.cancel();
      return null;
    }
  }

  if (!upstream.body) {
    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > maxBytes) {
      return null;
    }
    return new Uint8Array(arrayBuffer);
  }

  const reader = upstream.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return null;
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

function buildFallbackCoverCandidates(ref: ParsedBookRef): string[] {
  if (ref.provider !== "openlibrary") return [];
  const encoded = encodeURIComponent(ref.id);
  if (ref.itemKind === "isbn") {
    return [
      `https://covers.openlibrary.org/b/isbn/${encoded}-M.jpg?default=false`,
      `https://covers.openlibrary.org/b/isbn/${encoded}-S.jpg?default=false`,
    ];
  }
  if (ref.itemKind === "book") {
    return [
      `https://covers.openlibrary.org/b/olid/${encoded}-M.jpg?default=false`,
      `https://covers.openlibrary.org/b/olid/${encoded}-S.jpg?default=false`,
    ];
  }
  return [];
}

async function fetchCoverCandidate(
  initialUrl: string,
  referer?: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedBookImageUrl(currentUrl)) return null;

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

      const bytes = await readBoundedBytes(upstream, MAX_IMAGE_BYTES);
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
  const parsed = parseBookInput(rawUrl);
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

  const metadata = await resolveBookLink(parsed.canonicalUrl, "zh");
  const candidates =
    metadata && metadata.coverCandidateUrls.length > 0
      ? metadata.coverCandidateUrls
      : buildFallbackCoverCandidates(parsed);
  const referer = parsed.provider === "neodb" ? "https://neodb.social/" : undefined;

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
