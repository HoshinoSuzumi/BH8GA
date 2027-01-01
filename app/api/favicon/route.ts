import dns from "node:dns/promises";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 4500;
const DNS_TIMEOUT_MS = 3000;
const MAX_HTML_BYTES = 128 * 1024;
const MAX_ICON_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;
const FAVICON_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const FAVICON_CACHE_MAX_ENTRIES = 300;
const USER_AGENT = "Mozilla/5.0 (compatible; BH8GA-Favicon/1.0; +https://bh8.ga)";

type CachedFavicon = {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
};

const globalFavicon = globalThis as typeof globalThis & {
  __bh8gaFaviconCache?: Map<string, CachedFavicon>;
};
const faviconCache = (globalFavicon.__bh8gaFaviconCache ??= new Map<string, CachedFavicon>());

function readCachedFavicon(host: string): CachedFavicon | null {
  const entry = faviconCache.get(host);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    faviconCache.delete(host);
    return null;
  }
  return entry;
}

function writeCachedFavicon(host: string, bytes: Uint8Array, contentType: string) {
  if (faviconCache.size >= FAVICON_CACHE_MAX_ENTRIES) {
    const oldestKey = faviconCache.keys().next().value;
    if (oldestKey !== undefined) {
      faviconCache.delete(oldestKey);
    }
  }
  faviconCache.set(host, {
    bytes,
    contentType,
    expiresAt: Date.now() + FAVICON_CACHE_TTL_MS,
  });
}

const RESERVED_TLDS = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".home.arpa",
  ".invalid",
  ".test",
  ".example",
];

const SAFE_RESPONSE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

function validatePublicHost(raw: string): string | null {
  const host = raw.trim().toLowerCase();
  if (!host || host.length > 253 || host.endsWith(".")) return null;
  if (net.isIP(host) !== 0) return null;
  if (!host.includes(".")) return null;
  if (host === "localhost" || RESERVED_TLDS.some((suffix) => host.endsWith(suffix))) {
    return null;
  }

  const labels = host.split(".");
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return null;
    }
  }

  const tld = labels[labels.length - 1];
  if (/^\d+$/.test(tld)) return null;
  return host;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  return false;
}

function expandIpv6ToWords(ip: string): number[] | null {
  const clean = ip.toLowerCase().split("%")[0];
  if (clean.includes(".")) {
    const lastColon = clean.lastIndexOf(":");
    if (lastColon === -1) return null;
    const v4 = clean.slice(lastColon + 1);
    const v4Parts = v4.split(".").map(Number);
    if (v4Parts.length !== 4 || v4Parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return null;
    }
    const hi = ((v4Parts[0] << 8) | v4Parts[1]).toString(16);
    const lo = ((v4Parts[2] << 8) | v4Parts[3]).toString(16);
    return expandIpv6ToWords(`${clean.slice(0, lastColon + 1)}${hi}:${lo}`);
  }

  const halves = clean.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;

  const full = [...left, ...Array<string>(Math.max(0, missing)).fill("0"), ...right];
  if (full.length !== 8) return null;
  const words = full.map((segment) => Number.parseInt(segment, 16));
  if (words.some((w) => Number.isNaN(w) || w < 0 || w > 0xffff)) return null;
  return words;
}

function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version !== 6) {
    return true;
  }

  const words = expandIpv6ToWords(ip);
  if (!words) return true;

  // :: (unspecified) and ::1 (loopback)
  const allZeroPrefix = words.slice(0, 7).every((w) => w === 0);
  if (allZeroPrefix && (words[7] === 0 || words[7] === 1)) return true;

  // IPv4-mapped IPv6 ::ffff:a.b.c.d
  if (words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff) {
    const a = words[6] >> 8;
    const b = words[6] & 0xff;
    const c = words[7] >> 8;
    const d = words[7] & 0xff;
    return isBlockedIpv4(`${a}.${b}.${c}.${d}`);
  }

  // Unique local fc00::/7
  if ((words[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((words[0] & 0xffc0) === 0xfe80) return true;
  // Site-local (deprecated) fec0::/10
  if ((words[0] & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((words[0] & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32
  if (words[0] === 0x2001 && words[1] === 0x0db8) return true;

  return false;
}

async function assertPublicHost(hostname: string): Promise<boolean> {
  const validHost = validatePublicHost(hostname);
  if (!validHost) return false;

  try {
    const records = await Promise.race([
      dns.lookup(validHost, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("DNS timeout")), DNS_TIMEOUT_MS);
      }),
    ]);

    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((record) => !isBlockedIp(record.address));
  } catch {
    return false;
  }
}

async function readBoundedBytes(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  truncate = false,
): Promise<Uint8Array | null> {
  if (!body) return null;
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      if (total + value.byteLength > maxBytes) {
        if (truncate) {
          const remaining = maxBytes - total;
          if (remaining > 0) {
            chunks.push(value.subarray(0, remaining));
            total += remaining;
          }
          await reader.cancel();
          break;
        }
        await reader.cancel();
        return null;
      }

      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    return null;
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

type SafeFetchResult = {
  finalUrl: string;
  contentType: string;
  bytes: Uint8Array;
};

async function safeFetch(
  initialUrl: string,
  options: { maxBytes: number; truncate?: boolean; accept: string },
): Promise<SafeFetchResult | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    if (!(await assertPublicHost(parsed.hostname))) return null;

    let response: Response;
    try {
      response = await fetch(parsed.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          "User-Agent": USER_AGENT,
          Accept: options.accept,
        },
      });
    } catch {
      return null;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === MAX_REDIRECTS) return null;
      try {
        currentUrl = new URL(location, parsed).toString();
      } catch {
        return null;
      }
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }

    const declaredLength = Number(response.headers.get("content-length"));
    if (!options.truncate && Number.isFinite(declaredLength) && declaredLength > options.maxBytes) {
      await response.body?.cancel();
      return null;
    }

    const bytes = await readBoundedBytes(response.body, options.maxBytes, options.truncate);
    if (!bytes || bytes.byteLength === 0) return null;

    return {
      finalUrl: parsed.toString(),
      contentType: (response.headers.get("content-type") ?? "").toLowerCase(),
      bytes,
    };
  }

  return null;
}

type IconCandidate = {
  url: string;
  score: number;
};

function parseHtmlTagAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match = attrRe.exec(tag);
  while (match !== null) {
    const key = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = value.trim();
    match = attrRe.exec(tag);
  }
  return attrs;
}

function extractIconCandidatesFromHtml(html: string, baseUrl: string): string[] {
  const headEnd = html.search(/<\/head>/i);
  const headSlice = headEnd > 0 ? html.slice(0, headEnd) : html;
  const linkRe = /<link\b[^>]*>/gi;
  const seen = new Set<string>();
  const candidates: IconCandidate[] = [];

  let match = linkRe.exec(headSlice);
  while (match !== null) {
    const attrs = parseHtmlTagAttributes(match[0]);
    const rel = (attrs.rel ?? "").toLowerCase();
    const href = attrs.href ?? "";
    if (!rel || !href || href.startsWith("data:")) {
      match = linkRe.exec(headSlice);
      continue;
    }

    const tokens = rel.split(/\s+/);
    const isIcon =
      tokens.includes("icon") ||
      rel === "shortcut icon" ||
      tokens.includes("apple-touch-icon") ||
      tokens.includes("apple-touch-icon-precomposed");

    if (!isIcon || tokens.includes("mask-icon")) {
      match = linkRe.exec(headSlice);
      continue;
    }

    let resolved: string;
    try {
      const url = new URL(href, baseUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        match = linkRe.exec(headSlice);
        continue;
      }
      resolved = url.toString();
    } catch {
      match = linkRe.exec(headSlice);
      continue;
    }

    if (seen.has(resolved)) {
      match = linkRe.exec(headSlice);
      continue;
    }
    seen.add(resolved);

    let score = 0;
    if (tokens.includes("icon")) score += 50;
    if (rel === "shortcut icon") score += 45;
    if (tokens.includes("apple-touch-icon")) score += 20;

    const type = (attrs.type ?? "").toLowerCase();
    const lowerUrl = resolved.toLowerCase();
    if (type.includes("svg") || lowerUrl.endsWith(".svg")) score += 30;
    else if (type.includes("png") || lowerUrl.endsWith(".png")) score += 25;
    else if (type.includes("webp") || lowerUrl.endsWith(".webp")) score += 20;
    else if (type.includes("icon") || lowerUrl.endsWith(".ico")) score += 15;

    if (attrs.sizes) {
      const sizeMatch = attrs.sizes.match(/(\d+)x(\d+)/i);
      if (sizeMatch) {
        const size = Number(sizeMatch[1]);
        if (size >= 32 && size <= 128) score += 10;
      }
    }

    candidates.push({ url: resolved, score });
    match = linkRe.exec(headSlice);
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 3).map((item) => item.url);
}

function sniffImageContentType(bytes: Uint8Array, declaredContentType: string): string | null {
  const mime = declaredContentType.split(";")[0].trim();

  // Reject HTML pages disguised with wrong status/mime.
  const headText = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, 256))
    .trimStart()
    .toLowerCase();
  if (headText.startsWith("<!doctype html") || headText.startsWith("<html")) {
    return null;
  }

  // Magic byte detection for common favicon formats
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return "image/x-icon";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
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
  if (headText.startsWith("<svg") || (headText.startsWith("<?xml") && headText.includes("<svg"))) {
    return "image/svg+xml";
  }

  if (
    mime === "image/png" ||
    mime === "image/x-icon" ||
    mime === "image/vnd.microsoft.icon" ||
    mime === "image/svg+xml" ||
    mime === "image/webp" ||
    mime === "image/jpeg" ||
    mime === "image/gif" ||
    mime === "image/avif"
  ) {
    return mime;
  }

  return null;
}

async function fetchValidIcon(
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const result = await safeFetch(url, {
    maxBytes: MAX_ICON_BYTES,
    truncate: false,
    accept: "image/avif,image/webp,image/svg+xml,image/png,image/x-icon,image/*;q=0.8,*/*;q=0.2",
  });
  if (!result) return null;

  const contentType = sniffImageContentType(result.bytes, result.contentType);
  if (!contentType) return null;
  return { bytes: result.bytes, contentType };
}

export async function GET(request: NextRequest) {
  const rawHost = request.nextUrl.searchParams.get("host") ?? "";
  const host = validatePublicHost(rawHost);

  if (!host) {
    return new NextResponse(null, {
      status: 400,
      headers: {
        ...SAFE_RESPONSE_HEADERS,
        "Cache-Control": "no-store",
      },
    });
  }

  if (!(await assertPublicHost(host))) {
    return new NextResponse(null, {
      status: 403,
      headers: {
        ...SAFE_RESPONSE_HEADERS,
        "Cache-Control": "no-store",
      },
    });
  }

  const cached = readCachedFavicon(host);
  if (cached) {
    return new NextResponse(Buffer.from(cached.bytes), {
      status: 200,
      headers: {
        ...SAFE_RESPONSE_HEADERS,
        "Content-Type": cached.contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      },
    });
  }

  // Step 1: Discover `<link rel="icon">` from the target page's `<head>`
  const triedUrls = new Set<string>();
  const pageResult = await safeFetch(`https://${host}/`, {
    maxBytes: MAX_HTML_BYTES,
    truncate: true,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
  });

  if (pageResult && pageResult.contentType.includes("html")) {
    const html = new TextDecoder("utf-8", { fatal: false }).decode(pageResult.bytes);
    const candidates = extractIconCandidatesFromHtml(html, pageResult.finalUrl);
    for (const candidateUrl of candidates) {
      triedUrls.add(candidateUrl);
      const icon = await fetchValidIcon(candidateUrl);
      if (icon) {
        writeCachedFavicon(host, icon.bytes, icon.contentType);
        return new NextResponse(Buffer.from(icon.bytes), {
          status: 200,
          headers: {
            ...SAFE_RESPONSE_HEADERS,
            "Content-Type": icon.contentType,
            "Cache-Control":
              "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
          },
        });
      }
    }
  }

  // Step 2: Direct fallbacks to common root icon paths
  const fallbackPaths = ["/favicon.ico", "/favicon.svg", "/favicon.png", "/apple-touch-icon.png"];
  for (const path of fallbackPaths) {
    const fallbackUrl = `https://${host}${path}`;
    if (triedUrls.has(fallbackUrl)) continue;
    triedUrls.add(fallbackUrl);
    const icon = await fetchValidIcon(fallbackUrl);
    if (icon) {
      writeCachedFavicon(host, icon.bytes, icon.contentType);
      return new NextResponse(Buffer.from(icon.bytes), {
        status: 200,
        headers: {
          ...SAFE_RESPONSE_HEADERS,
          "Content-Type": icon.contentType,
          "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
        },
      });
    }
  }

  // Never cache transient upstream failures in the browser or CDN
  return new NextResponse(null, {
    status: 404,
    headers: {
      ...SAFE_RESPONSE_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}
