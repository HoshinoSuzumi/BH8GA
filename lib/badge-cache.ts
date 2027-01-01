import "server-only";

import { unstable_cache } from "next/cache";

const BADGE_CACHE_SKIP_SENTINEL = "__BH8GA_BADGE_CACHE_SKIP__";
const DEFAULT_BADGE_REVALIDATE_SECONDS = 86400; // 24 hours

export interface DurableBadgeLoaderResult<T> {
  value: T;
  /** Set to false for degraded/partial fallback payloads so they skip 24h durable caching. */
  persist?: boolean;
}

/**
 * Reads badge metadata through Next.js durable Data Cache while ensuring
 * `null`, transient failures, and degraded partial results (`persist: false`)
 * are never frozen into long-term durable cache.
 * Falls back cleanly when invoked outside an App Router cache context.
 */
export async function readDurableBadgeCache<T>(
  namespace: "steam" | "music" | "movie" | "book",
  key: string,
  loader: () => Promise<DurableBadgeLoaderResult<T> | null>,
  revalidateSeconds = DEFAULT_BADGE_REVALIDATE_SECONDS,
): Promise<{ value: T; persisted: boolean } | null> {
  let nonPersistedValue: T | null = null;
  let sawSkip = false;

  const cachedLoader = unstable_cache(
    async () => {
      const result = await loader();
      if (!result) {
        sawSkip = true;
        throw new Error(BADGE_CACHE_SKIP_SENTINEL);
      }
      if (result.persist === false) {
        nonPersistedValue = result.value;
        sawSkip = true;
        throw new Error(BADGE_CACHE_SKIP_SENTINEL);
      }
      return result.value;
    },
    ["bh8ga-badge-meta-v1", namespace, key],
    {
      tags: [`badge-meta:${namespace}`],
      revalidate: revalidateSeconds,
    },
  );

  try {
    const value = await cachedLoader();
    return { value, persisted: true };
  } catch (error) {
    if (error instanceof Error && error.message === BADGE_CACHE_SKIP_SENTINEL) {
      return nonPersistedValue !== null ? { value: nonPersistedValue, persisted: false } : null;
    }
    if (sawSkip) {
      return nonPersistedValue !== null ? { value: nonPersistedValue, persisted: false } : null;
    }
    // Outside App Router incrementalCache (e.g. standalone scripts/tests)
    const direct = await loader();
    return direct ? { value: direct.value, persisted: direct.persist !== false } : null;
  }
}
