import "server-only";

import { readDurableBadgeCache } from "@/lib/badge-cache";
import {
  parseMovieInput,
  type MovieItemKind,
  type MovieProvider,
  type ParsedMovieRef,
} from "@/lib/inline-badges";

export interface MovieMetadata {
  provider: MovieProvider;
  itemKind: MovieItemKind;
  id: string;
  title: string;
  year?: string;
  displayLabel: string;
  canonicalUrl: string;
  coverCandidateUrls: string[];
}

const TMDB_TIMEOUT_MS = 4500;
const IMDB_TIMEOUT_MS = 4500;
const BANGUMI_TIMEOUT_MS = 4500;
const NEODB_TIMEOUT_MS = 4500;
const HTML_TIMEOUT_MS = 5000;
const MEMORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MEMORY_PARTIAL_TTL_MS = 2 * 60 * 1000; // 2m for degraded fallback results
const MEMORY_NEGATIVE_TTL_MS = 30 * 1000; // 30s only for confirmed not-found
const MEMORY_CACHE_MAX_ENTRIES = 500;
const MAX_HTML_BYTES = 256 * 1024;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const APP_UA = "BH8GA/1.0 (https://bh8.ga)";

const ALLOWED_MOVIE_IMAGE_HOSTS = new Set([
  "image.tmdb.org",
  "media.themoviedb.org",
  "m.media-amazon.com",
  "ia.media-imdb.com",
  "lain.bgm.tv",
  "neodb.social",
]);

const NEODB_SUBDOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.neodb\.social$/;

const TMDB_POSTER_PATH_RE = /^\/(?!\.\.?$)[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/;
const TMDB_IMAGE_URL_RE =
  /^https?:\/\/(?:image\.tmdb\.org|media\.themoviedb\.org)\/t\/p\/[^/]+(\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*)(?:[?#].*)?$/i;

type CacheEntry = {
  value: MovieMetadata | null;
  expiresAt: number;
};

type ResolveOutcome = {
  metadata: MovieMetadata | null;
  transient: boolean;
  partial?: boolean;
};

const globalMovie = globalThis as typeof globalThis & {
  __bh8gaMovieMetaCache?: Map<string, CacheEntry>;
  __bh8gaMovieInFlight?: Map<string, Promise<MovieMetadata | null>>;
};
const movieCache = (globalMovie.__bh8gaMovieMetaCache ??= new Map<string, CacheEntry>());
const movieInFlight = (globalMovie.__bh8gaMovieInFlight ??= new Map<
  string,
  Promise<MovieMetadata | null>
>());

export function isAllowedMovieImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_MOVIE_IMAGE_HOSTS.has(host) || NEODB_SUBDOMAIN_RE.test(host);
  } catch {
    return false;
  }
}

function readCached(key: string): { hit: true; value: MovieMetadata | null } | { hit: false } {
  const entry = movieCache.get(key);
  if (!entry) return { hit: false };
  if (entry.expiresAt <= Date.now()) {
    movieCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function writeCached(key: string, value: MovieMetadata | null, ttlMs?: number) {
  if (movieCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = movieCache.keys().next().value;
    if (oldestKey !== undefined) {
      movieCache.delete(oldestKey);
    }
  }
  movieCache.set(key, {
    value,
    expiresAt: Date.now() + (ttlMs ?? (value ? MEMORY_CACHE_TTL_MS : MEMORY_NEGATIVE_TTL_MS)),
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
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

function extractTitleTag(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function extractYear(raw: string | number | null | undefined): string | undefined {
  if (typeof raw === "number") {
    if (Number.isInteger(raw) && raw >= 1880 && raw <= 2100) {
      return String(raw);
    }
    return undefined;
  }
  if (typeof raw !== "string") return undefined;
  const match = raw.match(/\b((?:18|19|20)\d{2})\b/);
  return match?.[1];
}

function splitTrailingYear(rawTitle: string): { title: string; year?: string } {
  const cleaned = decodeHtmlEntities(rawTitle);
  const match = cleaned.match(
    /^(.*?)\s*[(\uff08]((?:18|19|20)\d{2})(?:\s*[-–—~]\s*(?:(?:18|19|20)\d{2})?\s*)?[)\uff09]\s*$/,
  );
  if (match?.[1]?.trim() && match[2]) {
    return { title: match[1].trim(), year: match[2] };
  }
  return { title: cleaned };
}

function formatDisplayLabel(rawTitle: string, rawYear?: string): string {
  const title = decodeHtmlEntities(rawTitle);
  if (!title) return "";
  const year = extractYear(rawYear);
  if (!year) return title;
  const trailingYearRe = new RegExp(`\\s*[(\\uff08]${year}[)\\uff09]\\s*$`);
  if (trailingYearRe.test(title)) {
    return title;
  }
  return `${title} (${year})`;
}

function normalizeImageUrl(raw: string | null | undefined, baseOrigin?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }
  if (trimmed.startsWith("/") && baseOrigin) {
    try {
      return new URL(trimmed, baseOrigin).toString().replace(/^http:\/\//i, "https://");
    } catch {
      return null;
    }
  }
  return trimmed.replace(/^http:\/\//i, "https://");
}

function dedupeAllowedImages(
  urls: Array<string | null | undefined>,
  baseOrigin?: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    const normalized = normalizeImageUrl(raw, baseOrigin);
    if (!normalized) continue;
    if (!seen.has(normalized) && isAllowedMovieImageUrl(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

function buildTmdbPosterCandidates(posterPathOrUrl: string | null | undefined): string[] {
  if (!posterPathOrUrl) return [];
  const trimmed = posterPathOrUrl.trim();
  if (!trimmed) return [];

  if (TMDB_POSTER_PATH_RE.test(trimmed) && !trimmed.includes("..")) {
    return dedupeAllowedImages([
      `https://image.tmdb.org/t/p/w154${trimmed}`,
      `https://image.tmdb.org/t/p/w92${trimmed}`,
    ]);
  }

  const normalized = normalizeImageUrl(trimmed);
  if (!normalized) return [];
  const match = normalized.match(TMDB_IMAGE_URL_RE);
  if (match?.[1] && TMDB_POSTER_PATH_RE.test(match[1]) && !match[1].includes("..")) {
    return dedupeAllowedImages([
      `https://image.tmdb.org/t/p/w154${match[1]}`,
      `https://image.tmdb.org/t/p/w92${match[1]}`,
      normalized,
    ]);
  }
  return dedupeAllowedImages([normalized]);
}

function buildImdbImageCandidates(rawUrl: string | null | undefined): string[] {
  const normalized = normalizeImageUrl(rawUrl);
  if (!normalized) return [];
  const candidates: string[] = [];
  if (/\._V1_[^/]*\.(?:jpe?g|png|webp)$/i.test(normalized)) {
    candidates.push(normalized.replace(/\._V1_[^/]*\.(?:jpe?g|png|webp)$/i, "._V1_UX180_.jpg"));
    candidates.push(normalized.replace(/\._V1_[^/]*\.(?:jpe?g|png|webp)$/i, "._V1_SX160_.jpg"));
  }
  candidates.push(normalized);
  return dedupeAllowedImages(candidates);
}

async function fetchJson<T>(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>,
): Promise<{ ok: true; data: T } | { ok: false; status?: number; transient: boolean }> {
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
      return {
        ok: false,
        status: res.status,
        transient: res.status >= 500 || res.status === 429 || res.status === 403,
      };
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
): Promise<{ ok: true; html: string } | { ok: false; status?: number; transient: boolean }> {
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
      return {
        ok: false,
        status: res.status,
        transient: res.status >= 500 || res.status === 429 || res.status === 403,
      };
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

function getTmdbCredentials(): { accessToken?: string; apiKey?: string } {
  const accessToken = process.env.TMDB_ACCESS_TOKEN?.trim() || undefined;
  const apiKey = process.env.TMDB_API_KEY?.trim() || undefined;
  return { accessToken, apiKey };
}

async function fetchTmdbApi<T>(
  pathAndQuery: string,
): Promise<{ ok: true; data: T } | { ok: false; status?: number; transient: boolean } | null> {
  const { accessToken, apiKey } = getTmdbCredentials();
  if (!accessToken && !apiKey) return null;

  const baseUrl = `https://api.themoviedb.org/3${pathAndQuery}`;

  if (accessToken) {
    const res = await fetchJson<T>(baseUrl, TMDB_TIMEOUT_MS, {
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": APP_UA,
    });
    if (res.ok || !apiKey || res.status !== 401) {
      return res;
    }
  }

  if (apiKey) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    return fetchJson<T>(`${baseUrl}${sep}api_key=${encodeURIComponent(apiKey)}`, TMDB_TIMEOUT_MS, {
      "User-Agent": APP_UA,
    });
  }

  return null;
}

interface TmdbDetailResponse {
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
}

interface TmdbFindResponse {
  movie_results?: Array<{
    title?: string;
    original_title?: string;
    release_date?: string;
    poster_path?: string | null;
  }>;
  tv_results?: Array<{
    name?: string;
    original_name?: string;
    first_air_date?: string;
    poster_path?: string | null;
  }>;
}

function cleanTmdbHtmlTitle(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/\s*[-–—|]\s*The Movie Database(?:\s*\(TMDB\))?$/i, "")
    .replace(/\s*[-–—|]\s*TMDB$/i, "")
    .trim();
}

async function resolveTmdbHtml(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const mediaType = ref.itemKind === "tv" ? "tv" : "movie";
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(
    `https://www.themoviedb.org/${mediaType}/${encodeURIComponent(ref.id)}`,
    HTML_TIMEOUT_MS,
    { "Accept-Language": acceptLang },
  );
  if (!res.ok) return { metadata: null, transient: res.transient };

  const ogTitleRaw = extractMetaContent(res.html, "og:title");
  const titleTagRaw = extractTitleTag(res.html);

  const cleanedOg = ogTitleRaw ? cleanTmdbHtmlTitle(ogTitleRaw) : "";
  const cleanedTag = titleTagRaw ? cleanTmdbHtmlTitle(titleTagRaw) : "";
  const primaryRaw = cleanedOg || cleanedTag;

  const { title, year: primaryYear } = splitTrailingYear(primaryRaw);
  const tagYear = !primaryYear && cleanedTag ? splitTrailingYear(cleanedTag).year : undefined;
  const year = primaryYear ?? tagYear;

  if (
    !title ||
    /^(?:The Movie Database(?:\s*\(TMDB\))?|TMDB|Just a moment\.{0,3}|Page Not Found)$/i.test(title)
  ) {
    return { metadata: null, transient: false };
  }

  const ogImage = extractMetaContent(res.html, "og:image");
  const twitterImage = extractMetaContent(res.html, "twitter:image");
  const coverCandidateUrls = dedupeAllowedImages([
    ...buildTmdbPosterCandidates(ogImage),
    ...buildTmdbPosterCandidates(twitterImage),
  ]);

  return {
    metadata: {
      provider: "tmdb",
      itemKind: mediaType,
      id: ref.id,
      title,
      ...(year ? { year } : {}),
      displayLabel: formatDisplayLabel(title, year),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls,
    },
    transient: false,
  };
}

async function resolveTmdb(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const mediaType = ref.itemKind === "tv" ? "tv" : "movie";
  const lang = locale === "en" ? "en-US" : "zh-CN";

  const apiRes = await fetchTmdbApi<TmdbDetailResponse>(
    `/${mediaType}/${encodeURIComponent(ref.id)}?language=${lang}`,
  );
  if (apiRes?.ok) {
    const rawTitle =
      mediaType === "tv"
        ? (apiRes.data.name ?? apiRes.data.original_name ?? "")
        : (apiRes.data.title ?? apiRes.data.original_title ?? "");
    const title = decodeHtmlEntities(rawTitle);
    const year = extractYear(
      mediaType === "tv" ? apiRes.data.first_air_date : apiRes.data.release_date,
    );
    if (title) {
      return {
        metadata: {
          provider: "tmdb",
          itemKind: mediaType,
          id: ref.id,
          title,
          ...(year ? { year } : {}),
          displayLabel: formatDisplayLabel(title, year),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls: buildTmdbPosterCandidates(apiRes.data.poster_path),
        },
        transient: false,
      };
    }
  }

  const fallback = await resolveTmdbHtml(ref, locale);
  if (fallback.metadata) return fallback;
  const apiTransient = Boolean(apiRes && !apiRes.ok && (apiRes.transient || apiRes.status === 401));
  return {
    metadata: null,
    transient: apiTransient || fallback.transient,
  };
}

interface ImdbSuggestionResponse {
  d?: Array<{
    id?: string;
    l?: string;
    y?: number;
    qid?: string;
    i?: {
      imageUrl?: string;
    };
  }>;
}

interface ImdbJsonLdItem {
  "@type"?: string | string[];
  name?: string;
  alternateName?: string;
  datePublished?: string;
  image?: string | { url?: string } | Array<string | { url?: string }>;
}

function cleanImdbHtmlTitle(raw: string): { title: string; year?: string; isTv: boolean } {
  const stripped = decodeHtmlEntities(raw)
    .replace(/\s*⭐.*$/, "")
    .replace(/\s*[-–—|]\s*IMDb$/i, "")
    .trim();

  const match = stripped.match(
    /^(.*?)\s*\((?:(TV\s+(?:Mini\s+)?Series|TV\s+Movie|TV\s+Special|TV\s+Short|Short|Video(?:\s+Game)?|Podcast\s+Series)\s+)?((?:18|19|20)\d{2})(?:\s*[-–—~]\s*(?:(?:18|19|20)\d{2})?\s*)?\)\s*$/i,
  );
  if (match?.[1]?.trim() && match[3]) {
    const kindHint = match[2] ?? "";
    return {
      title: match[1].trim(),
      year: match[3],
      isTv: /^TV\s+(?:Mini\s+)?Series$/i.test(kindHint),
    };
  }

  const fallback = splitTrailingYear(stripped);
  return { title: fallback.title, year: fallback.year, isTv: false };
}

function extractJsonLdImageUrl(image: ImdbJsonLdItem["image"]): string | undefined {
  if (typeof image === "string") return image;
  if (Array.isArray(image)) {
    for (const entry of image) {
      if (typeof entry === "string" && entry.trim()) return entry;
      if (entry && typeof entry === "object" && typeof entry.url === "string" && entry.url.trim()) {
        return entry.url;
      }
    }
    return undefined;
  }
  if (image && typeof image === "object" && typeof image.url === "string") {
    return image.url;
  }
  return undefined;
}

function extractImdbJsonLd(html: string): {
  title?: string;
  year?: string;
  imageUrl?: string;
  isTv: boolean;
} | null {
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  let count = 0;

  while ((match = scriptRe.exec(html)) !== null && count < 5) {
    count += 1;
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as
        | ImdbJsonLdItem
        | ImdbJsonLdItem[]
        | { "@graph"?: ImdbJsonLdItem[] };
      const items: ImdbJsonLdItem[] = Array.isArray(parsed)
        ? parsed
        : "@graph" in parsed && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed as ImdbJsonLdItem];

      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const types = Array.isArray(item["@type"])
          ? item["@type"]
          : typeof item["@type"] === "string"
            ? [item["@type"]]
            : [];
        const isMedia = types.some((t) =>
          /^(?:Movie|TVSeries|TVMiniSeries|TVEpisode|VideoObject)$/i.test(t),
        );
        if (!isMedia) continue;

        const name = typeof item.name === "string" ? decodeHtmlEntities(item.name) : "";
        const altName =
          typeof item.alternateName === "string" ? decodeHtmlEntities(item.alternateName) : "";
        const title = name || altName;
        if (!title) continue;

        const isTv = types.some((t) => /^(?:TVSeries|TVMiniSeries|TVEpisode)$/i.test(t));
        return {
          title,
          year: extractYear(item.datePublished),
          imageUrl: extractJsonLdImageUrl(item.image),
          isTv,
        };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return null;
}

async function resolveImdbHtml(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(
    `https://www.imdb.com/title/${encodeURIComponent(ref.id)}/`,
    HTML_TIMEOUT_MS,
    { "Accept-Language": acceptLang },
  );
  if (!res.ok) return { metadata: null, transient: res.transient };

  const jsonLd = extractImdbJsonLd(res.html);
  const ogTitle = extractMetaContent(res.html, "og:title");
  const titleTag = extractTitleTag(res.html);
  const parsedHtmlTitle = cleanImdbHtmlTitle(ogTitle || titleTag || "");

  const title = jsonLd?.title || parsedHtmlTitle.title;
  const year = jsonLd?.year ?? parsedHtmlTitle.year;
  if (!title || /^(?:IMDb|404 Error|Page not found|Just a moment\.{0,3})$/i.test(title)) {
    return { metadata: null, transient: false };
  }

  const ogImage = extractMetaContent(res.html, "og:image");
  const coverCandidateUrls = dedupeAllowedImages([
    ...buildImdbImageCandidates(jsonLd?.imageUrl),
    ...buildImdbImageCandidates(ogImage),
  ]);
  const itemKind: MovieItemKind = jsonLd?.isTv || parsedHtmlTitle.isTv ? "tv" : ref.itemKind;

  return {
    metadata: {
      provider: "imdb",
      itemKind,
      id: ref.id,
      title,
      ...(year ? { year } : {}),
      displayLabel: formatDisplayLabel(title, year),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls,
    },
    transient: false,
  };
}

async function resolveImdb(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const lang = locale === "en" ? "en-US" : "zh-CN";
  let anyTransient = false;

  // 1. Primary: TMDB /find API when credentials are configured (provides localized Chinese/English titles & TMDB posters)
  const tmdbRes = await fetchTmdbApi<TmdbFindResponse>(
    `/find/${encodeURIComponent(ref.id)}?external_source=imdb_id&language=${lang}`,
  );
  if (tmdbRes?.ok) {
    const movie = tmdbRes.data.movie_results?.[0];
    if (movie) {
      const title = decodeHtmlEntities(movie.title ?? movie.original_title ?? "");
      const year = extractYear(movie.release_date);
      if (title) {
        return {
          metadata: {
            provider: "imdb",
            itemKind: "movie",
            id: ref.id,
            title,
            ...(year ? { year } : {}),
            displayLabel: formatDisplayLabel(title, year),
            canonicalUrl: ref.canonicalUrl,
            coverCandidateUrls: buildTmdbPosterCandidates(movie.poster_path),
          },
          transient: false,
        };
      }
    }

    const tv = tmdbRes.data.tv_results?.[0];
    if (tv) {
      const title = decodeHtmlEntities(tv.name ?? tv.original_name ?? "");
      const year = extractYear(tv.first_air_date);
      if (title) {
        return {
          metadata: {
            provider: "imdb",
            itemKind: "tv",
            id: ref.id,
            title,
            ...(year ? { year } : {}),
            displayLabel: formatDisplayLabel(title, year),
            canonicalUrl: ref.canonicalUrl,
            coverCandidateUrls: buildTmdbPosterCandidates(tv.poster_path),
          },
          transient: false,
        };
      }
    }
  } else if (tmdbRes && (tmdbRes.transient || tmdbRes.status === 401)) {
    anyTransient = true;
  }

  // 2. Secondary fallback: IMDb public suggestion JSON (no credentials needed)
  const prefix = ref.id[0]?.toLowerCase() ?? "t";
  const sugUrl = `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(prefix)}/${encodeURIComponent(ref.id)}.json`;
  const sugRes = await fetchJson<ImdbSuggestionResponse>(sugUrl, IMDB_TIMEOUT_MS);
  if (sugRes.ok) {
    const entry = sugRes.data.d?.find((item) => item.id?.toLowerCase() === ref.id.toLowerCase());
    const title = decodeHtmlEntities(entry?.l ?? "");
    if (title) {
      const year = extractYear(entry?.y);
      const itemKind: MovieItemKind =
        entry?.qid === "tvSeries" || entry?.qid === "tvMiniSeries" ? "tv" : ref.itemKind;
      return {
        metadata: {
          provider: "imdb",
          itemKind,
          id: ref.id,
          title,
          ...(year ? { year } : {}),
          displayLabel: formatDisplayLabel(title, year),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls: buildImdbImageCandidates(entry?.i?.imageUrl),
        },
        transient: false,
      };
    }
  } else if (sugRes.transient) {
    anyTransient = true;
  }

  // 3. Tertiary fallback: IMDb HTML page metadata / JSON-LD
  const htmlRes = await resolveImdbHtml(ref, locale);
  if (htmlRes.metadata) return htmlRes;

  return {
    metadata: null,
    transient: anyTransient || htmlRes.transient,
  };
}

interface BangumiSubjectResponse {
  name?: string;
  name_cn?: string;
  date?: string;
  images?: {
    small?: string;
    grid?: string;
    common?: string;
    medium?: string;
    large?: string;
  };
}

async function resolveBangumiHtml(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(
    `https://bgm.tv/subject/${encodeURIComponent(ref.id)}`,
    HTML_TIMEOUT_MS,
    { "Accept-Language": acceptLang },
  );
  if (!res.ok) return { metadata: null, transient: res.transient };

  const rawTitle = extractMetaContent(res.html, "og:title") ?? extractTitleTag(res.html) ?? "";
  const cleaned = decodeHtmlEntities(rawTitle)
    .replace(/\s*\|\s*Bangumi\s*番组计划$/i, "")
    .replace(/\s*[-–—|]\s*Bangumi(?:\s*番组计划)?$/i, "")
    .trim();

  const { title, year: titleYear } = splitTrailingYear(cleaned);
  if (!title || /^(?:Bangumi\s*番组计划|Bangumi|出错了|404)$/i.test(title)) {
    return { metadata: null, transient: false };
  }

  const infoDateMatch = res.html.match(
    /(?:放送开始|上映年度|发售日|首播|开播)[^<]*<\/span>\s*([^<\n]{4,32})/i,
  );
  const year = titleYear ?? extractYear(infoDateMatch?.[1]);

  const ogImage = extractMetaContent(res.html, "og:image");
  return {
    metadata: {
      provider: "bangumi",
      itemKind: "subject",
      id: ref.id,
      title,
      ...(year ? { year } : {}),
      displayLabel: formatDisplayLabel(title, year),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls: dedupeAllowedImages([ogImage]),
    },
    transient: false,
  };
}

async function resolveBangumi(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const apiUrl = `https://api.bgm.tv/v0/subjects/${encodeURIComponent(ref.id)}`;
  const res = await fetchJson<BangumiSubjectResponse>(apiUrl, BANGUMI_TIMEOUT_MS, {
    "User-Agent": APP_UA,
  });

  if (res.ok) {
    const rawTitle =
      locale === "en"
        ? res.data.name?.trim() || res.data.name_cn?.trim() || ""
        : res.data.name_cn?.trim() || res.data.name?.trim() || "";
    const title = decodeHtmlEntities(rawTitle);
    if (title) {
      const year = extractYear(res.data.date);
      const coverCandidateUrls = dedupeAllowedImages([
        res.data.images?.small,
        res.data.images?.grid,
        res.data.images?.common,
        res.data.images?.medium,
      ]);
      return {
        metadata: {
          provider: "bangumi",
          itemKind: "subject",
          id: ref.id,
          title,
          ...(year ? { year } : {}),
          displayLabel: formatDisplayLabel(title, year),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  const fallback = await resolveBangumiHtml(ref, locale);
  if (fallback.metadata) return fallback;
  return {
    metadata: null,
    transient: (!res.ok && res.transient) || fallback.transient,
  };
}

interface NeoDbLocalizedText {
  lang?: string;
  text?: string;
}

interface NeoDbItemResponse {
  title?: string;
  display_title?: string;
  orig_title?: string;
  localized_title?: NeoDbLocalizedText[];
  year?: number | string | null;
  cover_image_url?: string | null;
}

function pickNeoDbTitle(data: NeoDbItemResponse, locale: string): string {
  const localized = Array.isArray(data.localized_title) ? data.localized_title : [];

  const findLocalized = (predicate: (lang: string) => boolean): string => {
    for (const entry of localized) {
      const lang = entry?.lang?.trim().toLowerCase() ?? "";
      const text = entry?.text?.trim() ?? "";
      if (lang && text && predicate(lang)) {
        return text;
      }
    }
    return "";
  };

  if (locale !== "en") {
    const zhPrimary = findLocalized((lang) => /^zh(?:[-_](?:cn|hans|sg))?$/.test(lang));
    const zhAny = zhPrimary || findLocalized((lang) => lang.startsWith("zh"));
    return decodeHtmlEntities(zhAny || data.display_title || data.title || data.orig_title || "");
  }

  const enTitle = findLocalized((lang) => lang.startsWith("en"));
  return decodeHtmlEntities(enTitle || data.display_title || data.title || data.orig_title || "");
}

async function resolveNeoDbHtml(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(ref.canonicalUrl, HTML_TIMEOUT_MS, {
    "Accept-Language": acceptLang,
  });
  if (!res.ok) return { metadata: null, transient: res.transient };

  const rawTitle = extractMetaContent(res.html, "og:title") ?? extractTitleTag(res.html) ?? "";
  const cleaned = decodeHtmlEntities(rawTitle)
    .replace(/^NeoDB(?:\s+(?:Movie|TV))?\s*[|:\-–—]\s*/i, "")
    .replace(/\s*[-–—|]\s*NeoDB$/i, "")
    .trim();
  const { title, year } = splitTrailingYear(cleaned);
  if (!title || /^(?:NeoDB|Page Not Found|404)$/i.test(title)) {
    return { metadata: null, transient: false };
  }

  const ogImage = extractMetaContent(res.html, "og:image");
  return {
    metadata: {
      provider: "neodb",
      itemKind: ref.itemKind,
      id: ref.id,
      title,
      ...(year ? { year } : {}),
      displayLabel: formatDisplayLabel(title, year),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls: dedupeAllowedImages([ogImage], "https://neodb.social"),
    },
    transient: false,
  };
}

async function resolveNeoDb(ref: ParsedMovieRef, locale: string): Promise<ResolveOutcome> {
  const apiKind = ref.itemKind === "tv" ? "tv" : "movie";
  const encodedPath = ref.id
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const apiUrl = `https://neodb.social/api/${apiKind}/${encodedPath}`;

  const res = await fetchJson<NeoDbItemResponse>(apiUrl, NEODB_TIMEOUT_MS, {
    "User-Agent": APP_UA,
  });

  if (res.ok) {
    const title = pickNeoDbTitle(res.data, locale);
    if (title) {
      const year = extractYear(res.data.year);
      const coverCandidateUrls = dedupeAllowedImages(
        [res.data.cover_image_url],
        "https://neodb.social",
      );
      return {
        metadata: {
          provider: "neodb",
          itemKind: ref.itemKind,
          id: ref.id,
          title,
          ...(year ? { year } : {}),
          displayLabel: formatDisplayLabel(title, year),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  const fallback = await resolveNeoDbHtml(ref, locale);
  if (fallback.metadata) {
    return {
      ...fallback,
      partial: !fallback.metadata.year || (!res.ok && res.transient),
    };
  }
  return {
    metadata: null,
    transient: (!res.ok && res.transient) || fallback.transient,
  };
}

export async function resolveMovieLink(
  rawUrl: string,
  locale = "zh",
): Promise<MovieMetadata | null> {
  const ref = parseMovieInput(rawUrl);
  if (!ref) return null;

  const langKey = locale === "en" ? "en" : "zh";
  const cacheKey = `${ref.canonicalUrl}:${langKey}`;
  const cached = readCached(cacheKey);
  if (cached.hit) return cached.value;

  const pending = movieInFlight.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<MovieMetadata | null> => {
    let confirmedNotFound = false;

    const resolved = await readDurableBadgeCache<MovieMetadata>("movie", cacheKey, async () => {
      let result: ResolveOutcome;
      switch (ref.provider) {
        case "tmdb":
          result = await resolveTmdb(ref, langKey);
          break;
        case "imdb":
          result = await resolveImdb(ref, langKey);
          break;
        case "bangumi":
          result = await resolveBangumi(ref, langKey);
          break;
        case "neodb":
          result = await resolveNeoDb(ref, langKey);
          break;
      }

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
    movieInFlight.delete(cacheKey);
  });

  movieInFlight.set(cacheKey, task);
  return task;
}
