import "server-only";

import { STEAM_APP_ID_RE } from "@/lib/inline-badges";

export interface SteamAppMetadata {
  appId: string;
  name: string;
  iconSourceUrl: string | null;
  iconCandidateUrls: string[];
  storeUrl: string;
}

const STORE_BROWSE_TIMEOUT_MS = 4500;
const APP_DETAILS_TIMEOUT_MS = 5000;
const STEAMCMD_TIMEOUT_MS = 5000;
const MEMORY_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MEMORY_NEGATIVE_CACHE_TTL_MS = 30 * 1000; // 30s only for confirmed not-found
const MEMORY_CACHE_MAX_ENTRIES = 500;
const USER_AGENT = "Mozilla/5.0 (compatible; BH8GA-SteamBadge/1.0; +https://bh8.ga)";

const ALLOWED_STEAM_IMAGE_HOSTS = new Set([
  "shared.akamai.steamstatic.com",
  "shared.fastly.steamstatic.com",
  "shared.cloudflare.steamstatic.com",
  "cdn.cloudflare.steamstatic.com",
  "cdn.akamai.steamstatic.com",
  "cdn.fastly.steamstatic.com",
  "media.steampowered.com",
  "media.st.dl.eccdnx.com",
  "shared.st.dl.eccdnx.com",
  "steamcdn-a.akamaihd.net",
]);

type CacheEntry = {
  value: SteamAppMetadata | null;
  expiresAt: number;
};

const globalSteam = globalThis as typeof globalThis & {
  __bh8gaSteamAppCache?: Map<string, CacheEntry>;
};
const appCache = (globalSteam.__bh8gaSteamAppCache ??= new Map<string, CacheEntry>());

export function isValidSteamAppId(raw: string): boolean {
  return STEAM_APP_ID_RE.test(raw.trim());
}

export function isAllowedSteamImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_STEAM_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function readCached(key: string): { hit: true; value: SteamAppMetadata | null } | { hit: false } {
  const entry = appCache.get(key);
  if (!entry) return { hit: false };
  if (entry.expiresAt <= Date.now()) {
    appCache.delete(key);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function writeCached(key: string, value: SteamAppMetadata | null, ttlMs?: number) {
  if (appCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const oldestKey = appCache.keys().next().value;
    if (oldestKey !== undefined) {
      appCache.delete(oldestKey);
    }
  }
  appCache.set(key, {
    value,
    expiresAt: Date.now() + (ttlMs ?? (value ? MEMORY_CACHE_TTL_MS : MEMORY_NEGATIVE_CACHE_TTL_MS)),
  });
}

type JsonFetchResult<T> = { ok: true; data: T } | { ok: false; transient: boolean };

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs: number,
): Promise<JsonFetchResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      next: { revalidate: 86400 },
    });
    if (!response.ok) {
      return { ok: false, transient: response.status >= 500 || response.status === 429 };
    }
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, transient: true };
  } finally {
    clearTimeout(timer);
  }
}

interface StoreBrowseResponse {
  response?: {
    store_items?: Array<{
      appid?: number;
      name?: string;
      assets?: {
        asset_url_format?: string;
        community_icon?: string;
        small_capsule?: string;
        header?: string;
      };
    }>;
  };
}

interface AppDetailsResponse {
  [appId: string]: {
    success?: boolean;
    data?: {
      name?: string;
      capsule_imagev5?: string;
      capsule_image?: string;
      header_image?: string;
    };
  };
}

interface SteamCmdResponse {
  status?: string;
  data?: {
    [appId: string]: {
      common?: {
        name?: string;
        name_localized?: {
          schinese?: string;
          english?: string;
        };
        icon?: string;
      };
    };
  };
}

function buildCommunityIconUrls(appId: string, hash: string): string[] {
  const cleanHash = hash.trim().replace(/^\/+/, "");
  if (!/^[a-fA-F0-9]{16,64}(?:\.(?:jpg|jpeg|png|webp))?$/.test(cleanHash)) {
    return [];
  }
  const filename = /\.(?:jpg|jpeg|png|webp)$/i.test(cleanHash) ? cleanHash : `${cleanHash}.jpg`;
  return [
    `https://shared.akamai.steamstatic.com/community_assets/images/apps/${appId}/${filename}`,
    `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appId}/${filename}`,
    `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${filename}`,
    `https://shared.fastly.steamstatic.com/community_assets/images/apps/${appId}/${filename}`,
  ].filter(isAllowedSteamImageUrl);
}

function buildAssetUrls(format: string | undefined, filename: string | undefined): string[] {
  if (!filename) return [];
  const cleanName = filename.trim().replace(/^\/+/, "");
  if (!cleanName || cleanName.includes("..")) return [];
  if (format && format.includes("${FILENAME}")) {
    const path = format.replace("${FILENAME}", cleanName).replace(/^\/+/, "");
    return [
      `https://shared.akamai.steamstatic.com/store_item_assets/${path}`,
      `https://shared.fastly.steamstatic.com/store_item_assets/${path}`,
    ].filter(isAllowedSteamImageUrl);
  }
  return [];
}

function dedupeUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const url of urls) {
    if (!seen.has(url) && isAllowedSteamImageUrl(url)) {
      seen.add(url);
      result.push(url);
    }
  }
  return result;
}

type ProviderResult = { metadata: SteamAppMetadata | null; transient: boolean };

async function fetchFromStoreBrowse(
  appId: string,
  language: "schinese" | "english",
): Promise<ProviderResult> {
  const inputJson = JSON.stringify({
    ids: [{ appid: Number(appId) }],
    context: {
      language,
      country_code: language === "schinese" ? "CN" : "US",
    },
    data_request: {
      include_basic_info: true,
      include_assets: true,
    },
  });

  const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(inputJson)}`;
  const res = await fetchJsonWithTimeout<StoreBrowseResponse>(url, STORE_BROWSE_TIMEOUT_MS);
  if (!res.ok) return { metadata: null, transient: res.transient };

  const item = res.data?.response?.store_items?.[0];
  const name = typeof item?.name === "string" ? item.name.trim() : "";
  if (!name) return { metadata: null, transient: false };

  const assets = item?.assets;
  const candidates: string[] = [];
  if (assets?.community_icon) {
    candidates.push(...buildCommunityIconUrls(appId, assets.community_icon));
  }
  if (assets?.small_capsule) {
    candidates.push(...buildAssetUrls(assets.asset_url_format, assets.small_capsule));
  }
  if (assets?.header) {
    candidates.push(...buildAssetUrls(assets.asset_url_format, assets.header));
  }
  const iconCandidateUrls = dedupeUrls(candidates);

  return {
    metadata: {
      appId,
      name,
      iconSourceUrl: iconCandidateUrls[0] ?? null,
      iconCandidateUrls,
      storeUrl: `https://store.steampowered.com/app/${appId}/`,
    },
    transient: false,
  };
}

function expandStoreImageHosts(url: string): string[] {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === "shared.fastly.steamstatic.com" || host === "shared.st.dl.eccdnx.com") {
      const akamai = new URL(url);
      akamai.hostname = "shared.akamai.steamstatic.com";
      return [akamai.toString(), url];
    }
    return [url];
  } catch {
    return [];
  }
}

async function fetchFromAppDetails(
  appId: string,
  language: "schinese" | "english",
): Promise<ProviderResult> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&l=${language}&filters=basic`;
  const res = await fetchJsonWithTimeout<AppDetailsResponse>(url, APP_DETAILS_TIMEOUT_MS);
  if (!res.ok) return { metadata: null, transient: res.transient };

  const entry = res.data?.[appId];
  if (!entry?.success || !entry.data?.name) return { metadata: null, transient: false };

  const name = entry.data.name.trim();
  const rawCandidates = [
    entry.data.capsule_imagev5,
    entry.data.capsule_image,
    entry.data.header_image,
  ];
  const expanded: string[] = [];
  for (const candidate of rawCandidates) {
    if (typeof candidate === "string") {
      expanded.push(...expandStoreImageHosts(candidate));
    }
  }
  const iconCandidateUrls = dedupeUrls(expanded);

  return {
    metadata: {
      appId,
      name,
      iconSourceUrl: iconCandidateUrls[0] ?? null,
      iconCandidateUrls,
      storeUrl: `https://store.steampowered.com/app/${appId}/`,
    },
    transient: false,
  };
}

async function fetchFromSteamCmd(
  appId: string,
  language: "schinese" | "english",
): Promise<ProviderResult> {
  const url = `https://api.steamcmd.net/v1/info/${encodeURIComponent(appId)}`;
  const res = await fetchJsonWithTimeout<SteamCmdResponse>(url, STEAMCMD_TIMEOUT_MS);
  if (!res.ok) return { metadata: null, transient: res.transient };

  const common = res.data?.data?.[appId]?.common;
  const localized =
    language === "schinese"
      ? (common?.name_localized?.schinese ?? common?.name)
      : (common?.name_localized?.english ?? common?.name);
  const name = typeof localized === "string" ? localized.trim() : "";
  if (!name) return { metadata: null, transient: false };

  const iconCandidateUrls = common?.icon ? buildCommunityIconUrls(appId, common.icon) : [];
  return {
    metadata: {
      appId,
      name,
      iconSourceUrl: iconCandidateUrls[0] ?? null,
      iconCandidateUrls,
      storeUrl: `https://store.steampowered.com/app/${appId}/`,
    },
    transient: false,
  };
}

export async function resolveSteamApp(
  rawAppId: string,
  locale = "zh",
): Promise<SteamAppMetadata | null> {
  const appId = rawAppId.trim();
  if (!isValidSteamAppId(appId)) return null;

  const language: "schinese" | "english" = locale === "en" ? "english" : "schinese";
  const cacheKey = `${appId}:${language}`;
  const cached = readCached(cacheKey);
  if (cached.hit) return cached.value;

  // Query all three independent Steam metadata providers in parallel so any single stalled
  // upstream (e.g. api.steampowered.com or store.steampowered.com) never breaks icons or titles.
  const [fromBrowse, fromSteamCmd, fromDetails] = await Promise.all([
    fetchFromStoreBrowse(appId, language),
    fetchFromSteamCmd(appId, language),
    fetchFromAppDetails(appId, language),
  ]);

  // Prefer StoreBrowse / SteamCMD first (both provide crisp 32x32 square community_icon hashes),
  // merging all icon candidates with AppDetails capsule fallbacks.
  const primary = fromBrowse.metadata ?? fromSteamCmd.metadata ?? fromDetails.metadata;
  if (primary) {
    const mergedCandidates = dedupeUrls([
      ...(fromBrowse.metadata?.iconCandidateUrls ?? []),
      ...(fromSteamCmd.metadata?.iconCandidateUrls ?? []),
      ...(fromDetails.metadata?.iconCandidateUrls ?? []),
    ]);
    const preferredName =
      fromBrowse.metadata?.name || fromDetails.metadata?.name || fromSteamCmd.metadata?.name || "";
    const merged: SteamAppMetadata = {
      ...primary,
      name: preferredName || primary.name,
      iconSourceUrl: mergedCandidates[0] ?? primary.iconSourceUrl,
      iconCandidateUrls: mergedCandidates,
    };
    writeCached(cacheKey, merged);
    return merged;
  }

  // Never poison cache on transient network timeouts/5xx errors
  if (!fromBrowse.transient && !fromSteamCmd.transient && !fromDetails.transient) {
    writeCached(cacheKey, null, MEMORY_NEGATIVE_CACHE_TTL_MS);
  }
  return null;
}
