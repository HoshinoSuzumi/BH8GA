"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "next-auth";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import {
  handleSignIn,
  handleSignOut,
  syncAccountProfile,
  type SyncAccountProfileResult,
} from "@/app/actions/auths";

export const AUTH_SESSION_KEY = "/api/auth/session";
export const DEFAULT_UNIIEM_ACCOUNT_URL = "https://id.uniiem.com/account";

const PENDING_PROFILE_SYNC_KEY = "bh8ga:pending-profile-sync";
const PENDING_PROFILE_SYNC_TTL_MS = 30 * 60 * 1000;

let inflightProfileSync: Promise<SyncAccountProfileResult> | null = null;
let autoSyncSubscribers = 0;
let latestAutoSyncHandler: (() => void) | null = null;

function dispatchAutoProfileSync() {
  if (typeof document === "undefined" || document.visibilityState === "hidden") return;
  if (!consumePendingProfileSync()) return;
  latestAutoSyncHandler?.();
}

export type ClientAuthUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  provider: "uniiem";
  role: "admin" | "user";
  isAdmin: boolean;
};

export type ClientAuthSession = Omit<Session, "user"> & {
  accountUrl: string;
  user: ClientAuthUser;
};

export function toSafeRelativeRedirect(target?: string | null): string {
  if (!target) return "/";
  const trimmed = target.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || /[\r\n\\]/.test(trimmed)) {
    return "/";
  }
  return trimmed;
}

function getCurrentRelativeUrl(): string {
  if (typeof window === "undefined") return "/";
  return toSafeRelativeRedirect(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );
}

function sanitizeAccountUrl(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_UNIIEM_ACCOUNT_URL;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_UNIIEM_ACCOUNT_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Fall back to default URL
  }
  return DEFAULT_UNIIEM_ACCOUNT_URL;
}

function normalizeSession(payload: unknown): ClientAuthSession | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const rawUser = record.user;
  if (!rawUser || typeof rawUser !== "object") return null;

  const user = rawUser as Record<string, unknown>;
  const id = typeof user.id === "string" ? user.id.trim() : "";
  if (!id || user.provider !== "uniiem") return null;

  const role = user.role === "admin" ? "admin" : "user";
  const isAdmin = user.isAdmin === true && role === "admin";

  return {
    expires: typeof record.expires === "string" ? record.expires : "",
    accountUrl: sanitizeAccountUrl(record.accountUrl),
    user: {
      id,
      name: typeof user.name === "string" ? user.name : null,
      email: typeof user.email === "string" ? user.email : null,
      image: typeof user.image === "string" ? user.image : null,
      provider: "uniiem",
      role,
      isAdmin,
    },
  };
}

async function fetchClientSession(url: string): Promise<ClientAuthSession | null> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) return null;
  const data: unknown = await response.json();
  return normalizeSession(data);
}

function markPendingProfileSync(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PENDING_PROFILE_SYNC_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function consumePendingProfileSync(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(PENDING_PROFILE_SYNC_KEY);
    if (!raw) return false;
    window.sessionStorage.removeItem(PENDING_PROFILE_SYNC_KEY);
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts <= PENDING_PROFILE_SYNC_TTL_MS;
  } catch {
    return false;
  }
}

export function useAuthSession() {
  const router = useRouter();
  const { mutate: globalMutate } = useSWRConfig();
  const [isSyncingProfile, setIsSyncingProfile] = useState(false);

  const { data, isLoading, mutate } = useSWR<ClientAuthSession | null>(
    AUTH_SESSION_KEY,
    fetchClientSession,
    {
      revalidateOnFocus: false,
      dedupingInterval: 10_000,
      shouldRetryOnError: false,
    },
  );

  const session = data ?? null;
  const user = session?.user ?? null;
  const isAdmin = Boolean(user?.isAdmin);
  const accountUrl = session?.accountUrl ?? DEFAULT_UNIIEM_ACCOUNT_URL;

  const signInWithUniiem = useCallback(async (redirectTo?: string) => {
    const safeRedirect = toSafeRelativeRedirect(redirectTo ?? getCurrentRelativeUrl());
    await handleSignIn(safeRedirect);
  }, []);

  const syncProfile = useCallback(
    async (options?: { allowReauth?: boolean }): Promise<SyncAccountProfileResult> => {
      const allowReauth = options?.allowReauth ?? true;

      if (!inflightProfileSync) {
        inflightProfileSync = syncAccountProfile().finally(() => {
          inflightProfileSync = null;
        });
      }

      setIsSyncingProfile(true);
      try {
        const result = await inflightProfileSync;

        if (result.status === "synced") {
          await mutate(
            (current) =>
              current
                ? {
                    ...current,
                    user: {
                      ...current.user,
                      name: result.user.name,
                      email: result.user.email,
                      image: result.user.image,
                    },
                  }
                : current,
            { revalidate: true },
          );
          void globalMutate(
            (key) =>
              typeof key === "string" &&
              (key.startsWith("/api/posts/") || key.startsWith("/api/now/entries/")),
          );
          router.refresh();
          return result;
        }

        if (result.status === "reauth_required" && allowReauth) {
          await signInWithUniiem(getCurrentRelativeUrl());
        }

        return result;
      } finally {
        setIsSyncingProfile(false);
      }
    },
    [globalMutate, mutate, router, signInWithUniiem],
  );

  const openAccountProfile = useCallback(() => {
    markPendingProfileSync();
    window.open(accountUrl, "_blank", "noopener,noreferrer");
  }, [accountUrl]);

  // Automatically sync profile when returning from the Uniiem ID account tab.
  useEffect(() => {
    if (!user) return;

    const triggerSync = () => {
      void syncProfile({ allowReauth: false });
    };
    latestAutoSyncHandler = triggerSync;

    if (autoSyncSubscribers === 0) {
      document.addEventListener("visibilitychange", dispatchAutoProfileSync);
      window.addEventListener("focus", dispatchAutoProfileSync);
    }
    autoSyncSubscribers += 1;

    return () => {
      autoSyncSubscribers = Math.max(0, autoSyncSubscribers - 1);
      if (latestAutoSyncHandler === triggerSync) {
        latestAutoSyncHandler = null;
      }
      if (autoSyncSubscribers === 0) {
        document.removeEventListener("visibilitychange", dispatchAutoProfileSync);
        window.removeEventListener("focus", dispatchAutoProfileSync);
      }
    };
  }, [syncProfile, user]);

  const signOut = useCallback(async () => {
    const result = await handleSignOut();
    await mutate(null, { revalidate: false });
    void globalMutate(
      (key) =>
        typeof key === "string" &&
        (key.startsWith("/api/posts/") || key.startsWith("/api/now/entries/")),
    );
    if (result?.redirectUrl) {
      window.location.assign(result.redirectUrl);
      return;
    }
    router.refresh();
  }, [globalMutate, mutate, router]);

  return {
    session,
    user,
    isAdmin,
    accountUrl,
    isLoading,
    isSyncingProfile,
    mutate,
    signInWithUniiem,
    openAccountProfile,
    syncProfile,
    signOut,
  };
}
