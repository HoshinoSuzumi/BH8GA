import "server-only";

import { readDurableBadgeCache } from "@/lib/badge-cache";
import {
  parseBookInput,
  type BookItemKind,
  type BookProvider,
  type ParsedBookRef,
} from "@/lib/inline-badges";

export interface BookMetadata {
  provider: BookProvider;
  itemKind: BookItemKind;
  id: string;
  title: string;
  author: string;
  displayLabel: string;
  canonicalUrl: string;
  coverCandidateUrls: string[];
}

const NEODB_TIMEOUT_MS = 4500;
const NEODB_HTML_TIMEOUT_MS = 5000;
const OPENLIBRARY_TIMEOUT_MS = 5000;
const OPENLIBRARY_AUTHOR_TIMEOUT_MS = 3500;
const MEMORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MEMORY_PARTIAL_TTL_MS = 2 * 60 * 1000; // 2m for degraded fallback results
const MEMORY_NEGATIVE_TTL_MS = 30 * 1000; // 30s only for confirmed not-found
const MEMORY_CACHE_MAX_ENTRIES = 500;
const AUTHOR_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const AUTHOR_CACHE_MAX_ENTRIES = 500;
const MAX_HTML_BYTES = 256 * 1024;

const APP_UA = "BH8GA/1.0 (https://bh8.ga)";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ARCHIVE_SUBDOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+archive\.org$/;
const NEODB_SUBDOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+neodb\.social$/;
const OPENLIBRARY_AUTHOR_KEY_RE = /^\/authors\/(OL\d+A)$/i;
const OPENLIBRARY_WORK_KEY_RE = /^\/works\/(OL\d+W)$/i;
const CLEAN_ISBN_RE = /^(?:\d{13}|\d{9}[\dX])$/;

type CacheEntry = {
  value: BookMetadata | null;
  expiresAt: number;
};

type AuthorCacheEntry = {
  name: string;
  expiresAt: number;
};

const globalBook = globalThis as typeof globalThis & {
  __bh8gaBookMetaCache?: Map<string, CacheEntry>;
  __bh8gaOpenLibraryAuthorCache?: Map<string, AuthorCacheEntry>;
  __bh8gaBookInFlight?: Map<string, Promise<BookMetadata | null>>;
};
const bookCache = (globalBook.__bh8gaBookMetaCache ??= new Map<string, CacheEntry>());
const authorCache = (globalBook.__bh8gaOpenLibraryAuthorCache ??= new Map<
  string,
  AuthorCacheEntry
>());
const bookInFlight = (globalBook.__bh8gaBookInFlight ??= new Map<
  string,
  Promise<BookMetadata | null>
>());

export function isAllowedBookImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "covers.openlibrary.org" ||
      host === "archive.org" ||
      ARCHIVE_SUBDOMAIN_RE.test(host) ||
      host === "neodb.social" ||
      NEODB_SUBDOMAIN_RE.test(host)
    );
  } catch {
    return false;
  }
}

function readCached(key: string): { hit: true; value: BookMetadata | null } | { hit: false } {
  const entry = bookCache.get(key);
  if (!entry) return { hit: false };
  if (entry.expiresAt <= Date.now()) {
    bookCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function writeCached(key: string, value: BookMetadata | null, ttlMs?: number) {
  if (bookCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = bookCache.keys().next().value;
    if (oldestKey !== undefined) {
      bookCache.delete(oldestKey);
    }
  }
  bookCache.set(key, {
    value,
    expiresAt: Date.now() + (ttlMs ?? (value ? MEMORY_CACHE_TTL_MS : MEMORY_NEGATIVE_TTL_MS)),
  });
}

function readCachedAuthor(key: string): string | null {
  const entry = authorCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    authorCache.delete(key);
    return null;
  }
  return entry.name;
}

function writeCachedAuthor(key: string, name: string) {
  if (authorCache.size >= AUTHOR_CACHE_MAX_ENTRIES) {
    const oldestKey = authorCache.keys().next().value;
    if (oldestKey !== undefined) {
      authorCache.delete(oldestKey);
    }
  }
  authorCache.set(key, {
    name,
    expiresAt: Date.now() + AUTHOR_CACHE_TTL_MS,
  });
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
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

function dedupeAllowedImages(
  urls: Array<string | null | undefined>,
  baseOrigin?: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let candidate = trimmed;
    if (baseOrigin && candidate.startsWith("/") && !candidate.startsWith("//")) {
      candidate = `${baseOrigin}${candidate}`;
    } else if (candidate.startsWith("//")) {
      candidate = `https:${candidate}`;
    } else {
      candidate = candidate.replace(/^http:\/\//i, "https://");
    }
    if (!seen.has(candidate) && isAllowedBookImageUrl(candidate)) {
      seen.add(candidate);
      out.push(candidate);
    }
  }
  return out;
}

const PLACEHOLDER_AUTHOR_RE = /^(?:none|null|undefined|n\/a|na|unknown|无|暂无|-+|—+)$/i;

function formatAuthors(names: Array<string | null | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const cleaned = cleanText(raw);
    if (!cleaned || PLACEHOLDER_AUTHOR_RE.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 2) break;
  }
  return out.join(" / ");
}

function formatDisplayLabel(title: string, author: string): string {
  const cleanTitle = title.trim();
  const cleanAuthor = author.trim();
  if (!cleanTitle) return "";
  if (!cleanAuthor) return cleanTitle;
  return `${cleanTitle} - ${cleanAuthor}`;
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
        "User-Agent": APP_UA,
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

interface NeoDbLocalizedText {
  lang?: string;
  text?: string;
}

interface NeoDbBookResponse {
  title?: string;
  display_title?: string;
  orig_title?: string;
  localized_title?: NeoDbLocalizedText[];
  author?: unknown[];
  cover_image_url?: string | null;
}

function pickNeoDbTitle(data: NeoDbBookResponse, locale: string): string {
  const localized = Array.isArray(data.localized_title) ? data.localized_title : [];

  if (locale !== "en") {
    const zhEntries = localized.filter(
      (item) =>
        typeof item?.lang === "string" &&
        /^zh(?:[-_]|$)/i.test(item.lang.trim()) &&
        Boolean(cleanText(item.text)),
    );
    const simplified = zhEntries.find((item) =>
      /^zh(?:$|[-_](?:cn|hans|sg))/i.test(item.lang!.trim()),
    );
    const zhTitle = cleanText(simplified?.text ?? zhEntries[0]?.text);
    if (zhTitle) return zhTitle;
    return cleanText(data.display_title) || cleanText(data.title) || cleanText(data.orig_title);
  }

  const enEntry = localized.find(
    (item) =>
      typeof item?.lang === "string" &&
      /^en(?:[-_]|$)/i.test(item.lang.trim()) &&
      Boolean(cleanText(item.text)),
  );
  return (
    cleanText(enEntry?.text) ||
    cleanText(data.display_title) ||
    cleanText(data.title) ||
    cleanText(data.orig_title)
  );
}

function extractNeoDbAuthors(rawAuthors: unknown): string {
  if (!Array.isArray(rawAuthors)) return "";
  const names = rawAuthors.map((entry) => {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object" && "name" in entry) {
      return cleanText((entry as { name?: unknown }).name);
    }
    return "";
  });
  return formatAuthors(names);
}

function cleanNeoDbHtmlTitle(raw: string): string {
  return raw
    .replace(/^NeoDB(?:\s+Book)?\s*[|:\-–—]\s*/i, "")
    .replace(/\s*[-–—|]\s*NeoDB$/i, "")
    .trim();
}

type BookResolveResult = {
  metadata: BookMetadata | null;
  transient: boolean;
  partial?: boolean;
};

async function resolveNeoDbHtmlFallback(
  ref: ParsedBookRef,
  locale: string,
): Promise<BookResolveResult> {
  const acceptLang = locale === "en" ? "en-US,en;q=0.9" : "zh-CN,zh;q=0.9,en;q=0.5";
  const res = await fetchHtmlHead(ref.canonicalUrl, NEODB_HTML_TIMEOUT_MS, {
    "Accept-Language": acceptLang,
  });
  if (!res.ok) return { metadata: null, transient: res.transient };

  const ogTitle = extractMetaContent(res.html, "og:title");
  const titleTag = res.html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const rawTitle = ogTitle || (titleTag ? decodeHtmlEntities(titleTag) : "");
  const title = cleanNeoDbHtmlTitle(rawTitle);
  if (!title || /^NeoDB$/i.test(title)) {
    return { metadata: null, transient: false };
  }

  const rawMetaAuthor =
    extractMetaContent(res.html, "og:book:author") ??
    extractMetaContent(res.html, "book:author") ??
    "";
  const authorParts = /^NeoDB$/i.test(rawMetaAuthor.trim())
    ? []
    : rawMetaAuthor.split(/[,，;；/]+/);
  const author = formatAuthors(authorParts);
  const ogImage = extractMetaContent(res.html, "og:image");
  const twitterImage = extractMetaContent(res.html, "twitter:image");
  const coverCandidateUrls = dedupeAllowedImages([ogImage, twitterImage], "https://neodb.social");

  return {
    metadata: {
      provider: "neodb",
      itemKind: ref.itemKind,
      id: ref.id,
      title,
      author,
      displayLabel: formatDisplayLabel(title, author),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls,
    },
    transient: false,
    partial: !author,
  };
}

async function resolveNeoDb(ref: ParsedBookRef, locale: string): Promise<BookResolveResult> {
  const apiUrl = `https://neodb.social/api/book/${encodeURIComponent(ref.id)}`;
  const res = await fetchJson<NeoDbBookResponse>(apiUrl, NEODB_TIMEOUT_MS);
  if (res.ok) {
    const title = pickNeoDbTitle(res.data, locale);
    if (title) {
      const author = extractNeoDbAuthors(res.data.author);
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
          author,
          displayLabel: formatDisplayLabel(title, author),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  const fallback = await resolveNeoDbHtmlFallback(ref, locale);
  if (fallback.metadata) {
    return {
      ...fallback,
      partial: fallback.partial || (!res.ok && res.transient),
    };
  }
  return {
    metadata: null,
    transient: (!res.ok && res.transient) || fallback.transient,
  };
}

interface OpenLibraryBibDataEntry {
  title?: string;
  authors?: Array<{ name?: string; url?: string }>;
  cover?: {
    small?: string;
    medium?: string;
    large?: string;
  };
  identifiers?: {
    isbn_13?: string[];
    isbn_10?: string[];
    openlibrary?: string[];
  };
}

interface OpenLibraryEditionResponse {
  title?: string;
  authors?: Array<{ key?: string; name?: string }>;
  works?: Array<{ key?: string }>;
  covers?: unknown[];
  isbn_13?: string[];
  isbn_10?: string[];
}

interface OpenLibraryWorkResponse {
  title?: string;
  authors?: Array<{
    author?: { key?: string } | string;
    key?: string;
  }>;
  covers?: unknown[];
}

interface OpenLibraryAuthorResponse {
  name?: string;
  personal_name?: string;
}

function normalizeOpenLibraryCoverUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const httpsUrl = trimmed.startsWith("//")
    ? `https:${trimmed}`
    : trimmed.replace(/^http:\/\//i, "https://");
  try {
    const parsed = new URL(httpsUrl);
    if (
      parsed.hostname.toLowerCase() === "covers.openlibrary.org" &&
      !parsed.searchParams.has("default")
    ) {
      parsed.searchParams.set("default", "false");
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractPositiveCoverIds(covers: unknown): number[] {
  if (!Array.isArray(covers)) return [];
  const ids: number[] = [];
  for (const item of covers) {
    if (typeof item === "number" && Number.isInteger(item) && item > 0) {
      ids.push(item);
    }
  }
  return ids;
}

function buildOpenLibraryCoverByIdUrls(coverIds: number[]): string[] {
  const out: string[] = [];
  for (const coverId of coverIds.slice(0, 2)) {
    out.push(`https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`);
    out.push(`https://covers.openlibrary.org/b/id/${coverId}-S.jpg?default=false`);
  }
  return out;
}

function buildOpenLibraryCoverByIsbnUrls(isbns: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of isbns) {
    if (typeof raw !== "string") continue;
    const cleaned = raw.replace(/[-\s]/g, "").toUpperCase();
    if (!CLEAN_ISBN_RE.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(
      `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(cleaned)}-M.jpg?default=false`,
    );
    out.push(
      `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(cleaned)}-S.jpg?default=false`,
    );
    if (seen.size >= 2) break;
  }
  return out;
}

function buildOpenLibraryCoverByOlidUrls(olid: string): string[] {
  const encoded = encodeURIComponent(olid);
  return [
    `https://covers.openlibrary.org/b/olid/${encoded}-M.jpg?default=false`,
    `https://covers.openlibrary.org/b/olid/${encoded}-S.jpg?default=false`,
  ];
}

function normalizeOpenLibraryAuthorKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(OPENLIBRARY_AUTHOR_KEY_RE);
  return match ? `/authors/${match[1].toUpperCase()}` : null;
}

function normalizeOpenLibraryWorkKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(OPENLIBRARY_WORK_KEY_RE);
  return match ? `/works/${match[1].toUpperCase()}` : null;
}

function extractWorkAuthorKeys(authors: OpenLibraryWorkResponse["authors"]): string[] {
  if (!Array.isArray(authors)) return [];
  const keys: string[] = [];
  for (const entry of authors) {
    if (!entry || typeof entry !== "object") continue;
    const candidate =
      typeof entry.author === "string"
        ? entry.author
        : entry.author && typeof entry.author === "object"
          ? entry.author.key
          : entry.key;
    const normalized = normalizeOpenLibraryAuthorKey(candidate);
    if (normalized) keys.push(normalized);
  }
  return keys;
}

async function fetchOpenLibraryAuthorName(authorKey: string): Promise<string | null> {
  const normalized = normalizeOpenLibraryAuthorKey(authorKey);
  if (!normalized) return null;

  const cached = readCachedAuthor(normalized);
  if (cached) return cached;

  const url = `https://openlibrary.org${normalized}.json`;
  const res = await fetchJson<OpenLibraryAuthorResponse>(url, OPENLIBRARY_AUTHOR_TIMEOUT_MS);
  if (!res.ok) return null;

  const name = cleanText(res.data.name) || cleanText(res.data.personal_name);
  if (!name) return null;

  writeCachedAuthor(normalized, name);
  return name;
}

async function resolveOpenLibraryAuthorKeys(keys: string[]): Promise<string> {
  const uniqueKeys: string[] = [];
  for (const raw of keys) {
    const normalized = normalizeOpenLibraryAuthorKey(raw);
    if (normalized && !uniqueKeys.includes(normalized)) {
      uniqueKeys.push(normalized);
      if (uniqueKeys.length >= 2) break;
    }
  }
  if (uniqueKeys.length === 0) return "";

  const resolved = await Promise.all(uniqueKeys.map((key) => fetchOpenLibraryAuthorName(key)));
  return formatAuthors(resolved);
}

async function resolveEditionAuthorsAndWorkCovers(edition: OpenLibraryEditionResponse): Promise<{
  author: string;
  workCoverIds: number[];
}> {
  const directNames: string[] = [];
  const authorKeys: string[] = [];

  if (Array.isArray(edition.authors)) {
    for (const entry of edition.authors) {
      if (!entry || typeof entry !== "object") continue;
      const direct = cleanText(entry.name);
      if (direct) {
        directNames.push(direct);
      } else {
        const key = normalizeOpenLibraryAuthorKey(entry.key);
        if (key) authorKeys.push(key);
      }
    }
  }

  let author = formatAuthors(directNames);
  if (!author && authorKeys.length > 0) {
    author = await resolveOpenLibraryAuthorKeys(authorKeys);
  }

  let workCoverIds: number[] = [];
  const editionCoverIds = extractPositiveCoverIds(edition.covers);
  const firstWorkKey = normalizeOpenLibraryWorkKey(edition.works?.[0]?.key);
  if ((!author || editionCoverIds.length === 0) && firstWorkKey) {
    const workRes = await fetchJson<OpenLibraryWorkResponse>(
      `https://openlibrary.org${firstWorkKey}.json`,
      OPENLIBRARY_TIMEOUT_MS,
    );
    if (workRes.ok) {
      if (!author) {
        author = await resolveOpenLibraryAuthorKeys(extractWorkAuthorKeys(workRes.data.authors));
      }
      workCoverIds = extractPositiveCoverIds(workRes.data.covers);
    }
  }

  return { author, workCoverIds };
}

async function resolveOpenLibraryIsbn(
  ref: ParsedBookRef,
): Promise<{ metadata: BookMetadata | null; transient: boolean }> {
  const bibKey = `ISBN:${ref.id}`;
  const bibUrl = `https://openlibrary.org/api/books?bibkeys=${encodeURIComponent(bibKey)}&format=json&jscmd=data`;
  const bibRes = await fetchJson<Record<string, OpenLibraryBibDataEntry>>(
    bibUrl,
    OPENLIBRARY_TIMEOUT_MS,
  );
  const bibEntry = bibRes.ok ? (bibRes.data[bibKey] ?? Object.values(bibRes.data)[0]) : undefined;

  const bibTitle = cleanText(bibEntry?.title);
  const bibAuthor = formatAuthors((bibEntry?.authors ?? []).map((a) => a?.name));
  const bibCovers = [
    normalizeOpenLibraryCoverUrl(bibEntry?.cover?.medium),
    normalizeOpenLibraryCoverUrl(bibEntry?.cover?.small),
  ];
  const bibIsbns = [
    ...(bibEntry?.identifiers?.isbn_13 ?? []),
    ...(bibEntry?.identifiers?.isbn_10 ?? []),
  ];

  if (bibTitle && bibAuthor) {
    return {
      metadata: {
        provider: "openlibrary",
        itemKind: "isbn",
        id: ref.id,
        title: bibTitle,
        author: bibAuthor,
        displayLabel: formatDisplayLabel(bibTitle, bibAuthor),
        canonicalUrl: ref.canonicalUrl,
        coverCandidateUrls: dedupeAllowedImages([
          ...bibCovers,
          ...buildOpenLibraryCoverByIsbnUrls([ref.id, ...bibIsbns]),
        ]),
      },
      transient: false,
    };
  }

  const editionUrl = `https://openlibrary.org/isbn/${encodeURIComponent(ref.id)}.json`;
  const editionRes = await fetchJson<OpenLibraryEditionResponse>(
    editionUrl,
    OPENLIBRARY_TIMEOUT_MS,
  );
  if (editionRes.ok) {
    const title = bibTitle || cleanText(editionRes.data.title);
    if (title) {
      const { author: editionAuthor, workCoverIds } = await resolveEditionAuthorsAndWorkCovers(
        editionRes.data,
      );
      const author = bibAuthor || editionAuthor;
      const coverIds = [...extractPositiveCoverIds(editionRes.data.covers), ...workCoverIds];
      const coverCandidateUrls = dedupeAllowedImages([
        ...bibCovers,
        ...buildOpenLibraryCoverByIdUrls(coverIds),
        ...buildOpenLibraryCoverByIsbnUrls([
          ref.id,
          ...(editionRes.data.isbn_13 ?? []),
          ...(editionRes.data.isbn_10 ?? []),
          ...bibIsbns,
        ]),
      ]);
      return {
        metadata: {
          provider: "openlibrary",
          itemKind: "isbn",
          id: ref.id,
          title,
          author,
          displayLabel: formatDisplayLabel(title, author),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  if (bibTitle) {
    return {
      metadata: {
        provider: "openlibrary",
        itemKind: "isbn",
        id: ref.id,
        title: bibTitle,
        author: bibAuthor,
        displayLabel: formatDisplayLabel(bibTitle, bibAuthor),
        canonicalUrl: ref.canonicalUrl,
        coverCandidateUrls: dedupeAllowedImages([
          ...bibCovers,
          ...buildOpenLibraryCoverByIsbnUrls([ref.id, ...bibIsbns]),
        ]),
      },
      transient: false,
    };
  }

  return {
    metadata: null,
    transient: (!bibRes.ok && bibRes.transient) || (!editionRes.ok && editionRes.transient),
  };
}

async function resolveOpenLibraryEdition(
  ref: ParsedBookRef,
): Promise<{ metadata: BookMetadata | null; transient: boolean }> {
  const bibKey = `OLID:${ref.id}`;
  const bibUrl = `https://openlibrary.org/api/books?bibkeys=${encodeURIComponent(bibKey)}&format=json&jscmd=data`;
  const bibRes = await fetchJson<Record<string, OpenLibraryBibDataEntry>>(
    bibUrl,
    OPENLIBRARY_TIMEOUT_MS,
  );
  const bibEntry = bibRes.ok ? (bibRes.data[bibKey] ?? Object.values(bibRes.data)[0]) : undefined;

  const bibTitle = cleanText(bibEntry?.title);
  const bibAuthor = formatAuthors((bibEntry?.authors ?? []).map((a) => a?.name));
  const bibCovers = [
    normalizeOpenLibraryCoverUrl(bibEntry?.cover?.medium),
    normalizeOpenLibraryCoverUrl(bibEntry?.cover?.small),
  ];
  const bibIsbns = [
    ...(bibEntry?.identifiers?.isbn_13 ?? []),
    ...(bibEntry?.identifiers?.isbn_10 ?? []),
  ];

  if (bibTitle && bibAuthor && bibCovers.some(Boolean)) {
    return {
      metadata: {
        provider: "openlibrary",
        itemKind: "book",
        id: ref.id,
        title: bibTitle,
        author: bibAuthor,
        displayLabel: formatDisplayLabel(bibTitle, bibAuthor),
        canonicalUrl: ref.canonicalUrl,
        coverCandidateUrls: dedupeAllowedImages([
          ...bibCovers,
          ...buildOpenLibraryCoverByIsbnUrls(bibIsbns),
          ...buildOpenLibraryCoverByOlidUrls(ref.id),
        ]),
      },
      transient: false,
    };
  }

  const editionUrl = `https://openlibrary.org/books/${encodeURIComponent(ref.id)}.json`;
  const editionRes = await fetchJson<OpenLibraryEditionResponse>(
    editionUrl,
    OPENLIBRARY_TIMEOUT_MS,
  );
  if (editionRes.ok) {
    const title = bibTitle || cleanText(editionRes.data.title);
    if (title) {
      const needsAuthorOrCovers =
        !bibAuthor || extractPositiveCoverIds(editionRes.data.covers).length === 0;
      const resolved = needsAuthorOrCovers
        ? await resolveEditionAuthorsAndWorkCovers(editionRes.data)
        : { author: "", workCoverIds: [] };
      const author = bibAuthor || resolved.author;
      const coverIds = [
        ...extractPositiveCoverIds(editionRes.data.covers),
        ...resolved.workCoverIds,
      ];
      const coverCandidateUrls = dedupeAllowedImages([
        ...bibCovers,
        ...buildOpenLibraryCoverByIdUrls(coverIds),
        ...buildOpenLibraryCoverByIsbnUrls([
          ...(editionRes.data.isbn_13 ?? []),
          ...(editionRes.data.isbn_10 ?? []),
          ...bibIsbns,
        ]),
        ...buildOpenLibraryCoverByOlidUrls(ref.id),
      ]);
      return {
        metadata: {
          provider: "openlibrary",
          itemKind: "book",
          id: ref.id,
          title,
          author,
          displayLabel: formatDisplayLabel(title, author),
          canonicalUrl: ref.canonicalUrl,
          coverCandidateUrls,
        },
        transient: false,
      };
    }
  }

  if (bibTitle) {
    return {
      metadata: {
        provider: "openlibrary",
        itemKind: "book",
        id: ref.id,
        title: bibTitle,
        author: bibAuthor,
        displayLabel: formatDisplayLabel(bibTitle, bibAuthor),
        canonicalUrl: ref.canonicalUrl,
        coverCandidateUrls: dedupeAllowedImages([
          ...bibCovers,
          ...buildOpenLibraryCoverByIsbnUrls(bibIsbns),
          ...buildOpenLibraryCoverByOlidUrls(ref.id),
        ]),
      },
      transient: false,
    };
  }

  return {
    metadata: null,
    transient: (!bibRes.ok && bibRes.transient) || (!editionRes.ok && editionRes.transient),
  };
}

async function resolveOpenLibraryWork(
  ref: ParsedBookRef,
): Promise<{ metadata: BookMetadata | null; transient: boolean }> {
  const workUrl = `https://openlibrary.org/works/${encodeURIComponent(ref.id)}.json`;
  const res = await fetchJson<OpenLibraryWorkResponse>(workUrl, OPENLIBRARY_TIMEOUT_MS);
  if (!res.ok) return { metadata: null, transient: res.transient };

  const title = cleanText(res.data.title);
  if (!title) return { metadata: null, transient: false };

  const author = await resolveOpenLibraryAuthorKeys(extractWorkAuthorKeys(res.data.authors));
  const coverIds = extractPositiveCoverIds(res.data.covers);
  const coverCandidateUrls = dedupeAllowedImages(buildOpenLibraryCoverByIdUrls(coverIds));

  return {
    metadata: {
      provider: "openlibrary",
      itemKind: "work",
      id: ref.id,
      title,
      author,
      displayLabel: formatDisplayLabel(title, author),
      canonicalUrl: ref.canonicalUrl,
      coverCandidateUrls,
    },
    transient: false,
  };
}

async function resolveOpenLibrary(ref: ParsedBookRef): Promise<BookResolveResult> {
  if (ref.itemKind === "isbn") {
    return resolveOpenLibraryIsbn(ref);
  }
  if (ref.itemKind === "book") {
    return resolveOpenLibraryEdition(ref);
  }
  return resolveOpenLibraryWork(ref);
}

export async function resolveBookLink(rawUrl: string, locale = "zh"): Promise<BookMetadata | null> {
  const ref = parseBookInput(rawUrl);
  if (!ref) return null;

  const langKey = locale === "en" ? "en" : "zh";
  const cacheKey = `${ref.canonicalUrl}:${langKey}`;
  const cached = readCached(cacheKey);
  if (cached.hit) return cached.value;

  const pending = bookInFlight.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<BookMetadata | null> => {
    let confirmedNotFound = false;

    const resolved = await readDurableBadgeCache<BookMetadata>("book", cacheKey, async () => {
      const result =
        ref.provider === "neodb" ? await resolveNeoDb(ref, langKey) : await resolveOpenLibrary(ref);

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
    bookInFlight.delete(cacheKey);
  });

  bookInFlight.set(cacheKey, task);
  return task;
}
