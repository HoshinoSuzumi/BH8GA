import { NextRequest, NextResponse } from "next/server";
import { isAllowedSteamImageUrl, isValidSteamAppId, resolveSteamApp } from "@/lib/steam";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 4000;
const MAX_IMAGE_BYTES = 512 * 1024;
const MAX_REDIRECTS = 2;
const ICON_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const ICON_CACHE_MAX_ENTRIES = 300;
const USER_AGENT = "Mozilla/5.0 (compatible; BH8GA-SteamIcon/1.0; +https://bh8.ga)";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/x-icon",
]);

const SAFE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

type CachedIcon = {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
};

const globalSteamIcon = globalThis as typeof globalThis & {
  __bh8gaSteamIconCache?: Map<string, CachedIcon>;
};
const iconCache = (globalSteamIcon.__bh8gaSteamIconCache ??= new Map<string, CachedIcon>());

function readCachedIcon(appId: string): CachedIcon | null {
  const entry = iconCache.get(appId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    iconCache.delete(appId);
    return null;
  }
  return entry;
}

function writeCachedIcon(appId: string, bytes: Uint8Array, contentType: string) {
  if (iconCache.size >= ICON_CACHE_MAX_ENTRIES) {
    const oldestKey = iconCache.keys().next().value;
    if (oldestKey !== undefined) {
      iconCache.delete(oldestKey);
    }
  }
  iconCache.set(appId, {
    bytes,
    contentType,
    expiresAt: Date.now() + ICON_CACHE_TTL_MS,
  });
}

function sniffImageType(bytes: Uint8Array, declared: string | undefined): string | null {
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
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return "image/x-icon";
  }
  if (declared && ALLOWED_IMAGE_TYPES.has(declared)) {
    return declared;
  }
  return null;
}

async function fetchSteamImageCandidate(
  initialUrl: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedSteamImageUrl(currentUrl)) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const upstream = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: "manual",
        headers: { "User-Agent": USER_AGENT },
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

      const declared = upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
      const arrayBuffer = await upstream.arrayBuffer();
      if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
        return null;
      }

      const bytes = new Uint8Array(arrayBuffer);
      const contentType = sniffImageType(bytes, declared);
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
  const appId = req.nextUrl.searchParams.get("appid")?.trim() ?? "";
  if (!isValidSteamAppId(appId)) {
    return new NextResponse(null, {
      status: 400,
      headers: { ...SAFE_HEADERS, "Cache-Control": "no-store" },
    });
  }

  const cached = readCachedIcon(appId);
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

  const metadata = await resolveSteamApp(appId, "zh");
  const candidates =
    metadata?.iconCandidateUrls && metadata.iconCandidateUrls.length > 0
      ? metadata.iconCandidateUrls
      : metadata?.iconSourceUrl
        ? [metadata.iconSourceUrl]
        : [];

  for (const candidateUrl of candidates) {
    const result = await fetchSteamImageCandidate(candidateUrl);
    if (result) {
      writeCachedIcon(appId, result.bytes, result.contentType);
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

  // Never cache transient upstream failures in the browser
  return new NextResponse(null, {
    status: 404,
    headers: {
      ...SAFE_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}
