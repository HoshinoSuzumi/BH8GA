import "server-only";

import { readDurableBadgeCache } from "@/lib/badge-cache";
import {
  parseMusicInput,
  type MusicItemKind,
  type MusicProvider,
  type ParsedMusicRef,
} from "@/lib/inline-badges";

export interface MusicMetadata {
  provider: MusicProvider;
  itemKind: MusicItemKind;
  id: string;
  title: string;
  artist: string;
  displayLabel: string;
  canonicalUrl: string;
  coverCandidateUrls: string[];
}

const ITUNES_TIMEOUT_MS = 4500;
const APPLE_HTML_TIMEOUT_MS = 5000;
const NETEASE_TIMEOUT_MS = 4500;
const MEMORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MEMORY_PARTIAL_TTL_MS = 2 * 60 * 1000; // 2m for degraded fallback results
const MEMORY_NEGATIVE_TTL_MS = 30 * 1000; // 30s only for confirmed not-found
const MEMORY_CACHE_MAX_ENTRIES = 500;
const MAX_HTML_BYTES = 256 * 1024;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

type CacheEntry = {
  value: MusicMetadata | null;
  expiresAt: number;
};

const globalMusic = globalThis as typeof globalThis & {
  __bh8gaMusicMetaCache?: Map<string, CacheEntry>;
  __bh8gaMusicInFlight?: Map<string, Promise<MusicMetadata | null>>;
};
const musicCache = (globalMusic.__bh8gaMusicMetaCache ??= new Map<string, CacheEntry>());
const musicInFlight = (globalMusic.__bh8gaMusicInFlight ??= new Map<
  string,
  Promise<MusicMetadata | null>
>());

export function isAllowedMusicImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      /^is\d+-ssl\.mzstatic\.com$/i.test(host) ||
      /^is\d+\.mzstatic\.com$/i.test(host) ||
      /^p\d+\.music\.126\.net$/i.test(host)
    );
  } catch {
    return false;
  }
}

function readCached(key: string): { hit: true; value: MusicMetadata | null } | { hit: false } {
  const entry = musicCache.get(key);
  if (!entry) return { hit: false };
  if (entry.expiresAt <= Date.now()) {
    musicCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function writeCached(key: string, value: MusicMetadata | null, ttlMs?: number) {
  if (musicCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = musicCache.keys().next().value;
    if (oldestKey !== undefined) {
      musicCache.delete(oldestKey);
    }
  }
  musicCache.set(key, {
    value,
    expiresAt: Date.now() + (ttlMs ?? (value ? MEMORY_CACHE_TTL_MS : MEMORY_NEGATIVE_TTL_MS)),
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m1 = html.match(
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=(?:"([^"]+)"|'([^']+)')`,
      "i",
    ),
  );
  const v1 = m1?.[1] ?? m1?.[2];
  if (v1) return decodeHtmlEntities(v1);
  const m2 = html.match(
    new RegExp(
      `<meta[^>]+content=(?:"([^"]+)"|'([^']+)')[^>]+(?:property|name)=["']${escaped}["']`,
      "i",
    ),
  );
  const v2 = m2?.[1] ?? m2?.[2];
  return v2 ? decodeHtmlEntities(v2) : null;
}

type MusicResolveResult = {
  metadata: MusicMetadata | null;
  transient: boolean;
  partial?: boolean;
};

function formatArtistsList(names: Array<string | null | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const cleaned = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 2) break;
  }
  return out.join(" / ");
}

function dedupeAllowedImages(urls: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (!raw) continue;
    const httpsUrl = raw.trim().replace(/^http:\/\//i, "https://");
    if (!seen.has(httpsUrl) && isAllowedMusicImageUrl(httpsUrl)) {
      seen.add(httpsUrl);
      out.push(httpsUrl);
    }
  }
  return out;
}

function buildAppleSquareArtwork(url: string | null | undefined): string[] {
  if (!url) return [];
  const httpsUrl = url.trim().replace(/^http:\/\//i, "https://");
  const square = httpsUrl.replace(/\/\d+x\d+[^/?]*(\?.*)?$/, "/100x100bb.jpg");
  return dedupeAllowedImages([square, httpsUrl]);
}

function buildNeteaseThumbUrls(url: string | null | undefined): string[] {
  if (!url) return [];
  const httpsUrl = url
    .trim()
    .replace(/^http:\/\//i, "https://")
    .split("?")[0];
  return dedupeAllowedImages([`${httpsUrl}?param=96y96`, httpsUrl]);
}

function formatDisplayLabel(title: string, artist: string, itemKind: MusicItemKind): string {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle) return "";
  if (itemKind === "playlist" || !cleanArtist) return cleanTitle;
  return `${cleanTitle} - ${cleanArtist}`;
}

async function fetchJson<T>(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>,
): Promise<{ ok: true; data: T } | { ok: false; transient: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": BROWSER_UA,
        ...headers,
      },
      next: { revalidate: 86400 },
    });
    if (!res.ok) {
      return { ok: false, transient: res.status >= 500 || res.status === 429 };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, transient: true };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlHead(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>,
): Promise<{ ok: true; html: string } | { ok: false; transient: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "User-Agent": BROWSER_UA,
        ...headers,
      },
    });
    if (!res.ok) {
      await res.body?.cancel();
      return { ok: false, transient: res.status >= 500 || res.status === 429 };
    }
    if (!res.body) {
      return { ok: true, html: await res.text() };
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, html: new TextDecoder("utf-8", { fatal: false }).decode(merged) };
  } catch {
    return { ok: false, transient: true };
  } finally {
    clearTimeout(timer);
  }
}

interface ItunesLookupResponse {
  results?: Array<{
    wrapperType?: string;
    trackName?: string;
    collectionName?: string;
    artistName?: string;
    artworkUrl100?: string;
    artworkUrl60?: string;
  }>;
}

function cleanAppleHtmlTitle(raw: string): string {
  return raw
    .replace(/^Apple\s+Music\s+上的歌单[“"](.+)[”"]$/i, "$1")
    .replace(/^Apple\s+Music\s+上.+?的歌曲[《"](.+)[》"]$/i, "$1")
    .replace(/\s*[-–—]\s*(?:歌单|专辑|单曲|Playlist|Album|Song)\s*[-–—]\s*Apple\s+Music$/i, "")
    .replace(/\s*on\s+Apple\s+Music$/i, "")
    .replace(/\s*[-–—]\s*Apple\s+Music$/i, "")
    .trim();
}

async function resolveAppleMusicHtml(
  ref: ParsedMusicRef,
  locale: string,
): Promise<MusicResolveResult> {
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(ref.canonicalUrl, APPLE_HTML_TIMEOUT_MS, {
    "Accept-Language": acceptLang,
  });
  if (!res.ok) return { metadata: null, transient: res.transient };

  const appleTitle = extractMetaContent(res.html, "apple:title");
  const ogTitle = extractMetaContent(res.html, "og:title");
  const titleTag = res.html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const rawTitle = appleTitle || (titleTag ? decodeHtmlEntities(titleTag) : "") || ogTitle || "";
  const title = cleanAppleHtmlTitle(rawTitle);
  if (!title || /^Apple\s+Music$/i.test(title)) {
    return { metadata: null, transient: false };
  }

  const ogImage = extractMetaContent(res.html, "og:image");
  const twitterImage = extractMetaContent(res.html, "twitter:image");
  const coverCandidateUrls = dedupeAllowedImages([
    ...buildAppleSquareArtwork(ogImage),
    ...buildAppleSquareArtwork(twitterImage),
  ]);

  return {
    metadata: {
      provider: "apple-music",
      itemKind: ref.itemKind,
      id: ref.id,
      title,
      artist: "",
      displayLabel: title,
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls,
    },
    transient: false,
  };
}

async function resolveAppleMusic(ref: ParsedMusicRef, locale: string): Promise<MusicResolveResult> {
  // Playlists (pl.*) are not served by iTunes Lookup API; read official Apple Music meta tags directly.
  if (ref.itemKind === "playlist") {
    return resolveAppleMusicHtml(ref, locale);
  }

  const country = ref.country ?? "cn";
  const lang = locale === "en" ? "en_us" : "zh_cn";
  const lookupUrl = `https://itunes.apple.com/lookup?id=${encodeURIComponent(ref.id)}&country=${encodeURIComponent(country)}&lang=${lang}`;

  const res = await fetchJson<ItunesLookupResponse>(lookupUrl, ITUNES_TIMEOUT_MS);
  if (res.ok) {
    const item = res.data.results?.[0];
    const title =
      ref.itemKind === "song"
        ? (item?.trackName ?? item?.collectionName ?? "").trim()
        : (item?.collectionName ?? item?.trackName ?? "").trim();
    const artist = (item?.artistName ?? "").trim();
    if (title) {
      const coverCandidateUrls = dedupeAllowedImages([
        ...buildAppleSquareArtwork(item?.artworkUrl100),
        ...buildAppleSquareArtwork(item?.artworkUrl60),
      ]);
      return {
        metadata: {
          provider: "apple-music",
          itemKind: ref.itemKind,
          id: ref.id,
          title,
          artist,
          displayLabel: formatDisplayLabel(title, artist, ref.itemKind),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  // Fallback to Apple Music HTML page if iTunes Lookup missed (e.g. storefront mismatch)
  const fallback = await resolveAppleMusicHtml(ref, locale);
  if (fallback.metadata) {
    return {
      ...fallback,
      partial: !fallback.metadata.artist || (!res.ok && res.transient),
    };
  }
  return {
    metadata: null,
    transient: (!res.ok && res.transient) || fallback.transient,
  };
}

interface NeteaseSongResponse {
  code?: number;
  songs?: Array<{
    name?: string;
    artists?: Array<{ name?: string }>;
    album?: { picUrl?: string };
  }>;
}

interface NeteasePlaylistResponse {
  code?: number;
  playlist?: {
    name?: string;
    coverImgUrl?: string;
    creator?: { nickname?: string };
  };
}

interface NeteaseAlbumResponse {
  code?: number;
  album?: {
    name?: string;
    picUrl?: string;
    artist?: { name?: string };
  };
  songs?: Array<{
    ar?: Array<{ name?: string }>;
    al?: { name?: string; picUrl?: string };
  }>;
}

function extractNeteaseHtmlArtist(html: string, itemKind: MusicItemKind): string {
  if (itemKind === "playlist") return "";
  const ogArtist = extractMetaContent(html, "og:music:artist");
  if (ogArtist) {
    const formatted = formatArtistsList(ogArtist.split(/[/、,，]+/));
    if (formatted) return formatted;
  }
  const desc =
    extractMetaContent(html, "og:description") ?? extractMetaContent(html, "description") ?? "";
  const sungByMatch = desc.match(/由\s*([^，。,；;《》]+?)\s*演唱/);
  if (sungByMatch?.[1]) {
    const formatted = formatArtistsList(sungByMatch[1].split(/[/、,，]+/));
    if (formatted) return formatted;
  }
  return "";
}

async function resolveNeteaseHtmlFallback(ref: ParsedMusicRef): Promise<MusicResolveResult> {
  const pageUrl =
    ref.itemKind === "album"
      ? `https://y.music.163.com/m/album?id=${encodeURIComponent(ref.id)}`
      : `https://music.163.com/${ref.itemKind}?id=${encodeURIComponent(ref.id)}`;

  const res = await fetchHtmlHead(pageUrl, NETEASE_TIMEOUT_MS, {
    Referer: "https://music.163.com/",
  });
  if (!res.ok) return { metadata: null, transient: res.transient };

  const rawTitle = extractMetaContent(res.html, "og:title") ?? "";
  const cleaned = rawTitle
    .replace(/\s*[-–—]\s*(?:单曲|歌单|专辑)\s*[-–—]\s*网易云音乐$/i, "")
    .replace(/\s*[-–—]\s*网易云音乐$/i, "")
    .trim();
  if (!cleaned || cleaned === "网易云音乐") {
    return { metadata: null, transient: false };
  }

  const artist = extractNeteaseHtmlArtist(res.html, ref.itemKind);
  const ogImage = extractMetaContent(res.html, "og:image");
  return {
    metadata: {
      provider: "netease",
      itemKind: ref.itemKind,
      id: ref.id,
      title: cleaned,
      artist,
      displayLabel: formatDisplayLabel(cleaned, artist, ref.itemKind),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls: buildNeteaseThumbUrls(ogImage),
    },
    transient: false,
    partial: ref.itemKind !== "playlist" && !artist,
  };
}

async function resolveNetease(ref: ParsedMusicRef): Promise<MusicResolveResult> {
  const headers = { Referer: "https://music.163.com/" };

  if (ref.itemKind === "song") {
    const idEnc = encodeURIComponent(ref.id);
    const url = `https://music.163.com/api/song/detail/?id=${idEnc}&ids=%5B${idEnc}%5D`;
    const res = await fetchJson<NeteaseSongResponse>(url, NETEASE_TIMEOUT_MS, headers);
    const song = res.ok ? res.data.songs?.[0] : undefined;
    const title = song?.name?.trim() ?? "";
    if (title) {
      const artists = formatArtistsList((song?.artists ?? []).map((a) => a.name));
      return {
        metadata: {
          provider: "netease",
          itemKind: "song",
          id: ref.id,
          title,
          artist: artists,
          displayLabel: formatDisplayLabel(title, artists, "song"),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls: buildNeteaseThumbUrls(song?.album?.picUrl),
        },
        transient: false,
      };
    }
    const fallback = await resolveNeteaseHtmlFallback(ref);
    return fallback.metadata
      ? { ...fallback, partial: fallback.partial || (!res.ok && res.transient) }
      : { metadata: null, transient: (!res.ok && res.transient) || fallback.transient };
  }

  if (ref.itemKind === "playlist") {
    const url = `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(ref.id)}`;
    const res = await fetchJson<NeteasePlaylistResponse>(url, NETEASE_TIMEOUT_MS, headers);
    const playlist = res.ok && res.data.code === 200 ? res.data.playlist : undefined;
    const title = playlist?.name?.trim() ?? "";
    if (title) {
      return {
        metadata: {
          provider: "netease",
          itemKind: "playlist",
          id: ref.id,
          title,
          artist: playlist?.creator?.nickname?.trim() ?? "",
          displayLabel: title,
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls: buildNeteaseThumbUrls(playlist?.coverImgUrl),
        },
        transient: false,
      };
    }
    const fallback = await resolveNeteaseHtmlFallback(ref);
    return fallback.metadata
      ? { ...fallback, partial: fallback.partial || (!res.ok && res.transient) }
      : { metadata: null, transient: (!res.ok && res.transient) || fallback.transient };
  }

  // Album
  const url = `https://music.163.com/api/v1/album/${encodeURIComponent(ref.id)}`;
  const res = await fetchJson<NeteaseAlbumResponse>(url, NETEASE_TIMEOUT_MS, headers);
  if (res.ok && res.data.code === 200) {
    const firstSong = res.data.songs?.[0];
    const title = (res.data.album?.name ?? firstSong?.al?.name ?? "").trim();
    const artist = (res.data.album?.artist?.name ?? firstSong?.ar?.[0]?.name ?? "").trim();
    const picUrl = res.data.album?.picUrl ?? firstSong?.al?.picUrl;
    if (title) {
      return {
        metadata: {
          provider: "netease",
          itemKind: "album",
          id: ref.id,
          title,
          artist,
          displayLabel: formatDisplayLabel(title, artist, "album"),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls: buildNeteaseThumbUrls(picUrl),
        },
        transient: false,
      };
    }
  }

  const fallback = await resolveNeteaseHtmlFallback(ref);
  return fallback.metadata
    ? { ...fallback, partial: fallback.partial || (!res.ok && res.transient) }
    : { metadata: null, transient: (!res.ok && res.transient) || fallback.transient };
}

export async function resolveMusicLink(
  rawUrl: string,
  locale = "zh",
): Promise<MusicMetadata | null> {
  const ref = parseMusicInput(rawUrl);
  if (!ref) return null;

  const langKey = locale === "en" ? "en" : "zh";
  const cacheKey = `${ref.canonicalUrl}:${langKey}`;
  const cached = readCached(cacheKey);
  if (cached.hit) return cached.value;

  const pending = musicInFlight.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<MusicMetadata | null> => {
    let confirmedNotFound = false;

    const resolved = await readDurableBadgeCache<MusicMetadata>("music", cacheKey, async () => {
      const result =
        ref.provider === "apple-music"
          ? await resolveAppleMusic(ref, langKey)
          : await resolveNetease(ref);

      if (result.metadata) {
        return { value: result.metadata, persist: !result.partial };
      }
      if (!result.transient) {
        confirmedNotFound = true;
      }
      return null;
    });

    if (resolved) {
      writeCached(
        cacheKey,
        resolved.value,
        resolved.persisted ? MEMORY_CACHE_TTL_MS : MEMORY_PARTIAL_TTL_MS,
      );
      return resolved.value;
    }

    if (confirmedNotFound) {
      writeCached(cacheKey, null, MEMORY_NEGATIVE_TTL_MS);
    }
    return null;
  })().finally(() => {
    musicInFlight.delete(cacheKey);
  });

  musicInFlight.set(cacheKey, task);
  return task;
}
