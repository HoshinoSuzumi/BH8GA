"use client";

import { useCallback } from "react";
import type { Session } from "next-auth";
import { useRouter } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { handleSignIn, handleSignOut } from "@/app/actions/auths";

export const AUTH_SESSION_KEY = "/api/auth/session";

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

export function useAuthSession() {
  const router = useRouter();
  const { mutate: globalMutate } = useSWRConfig();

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

  const signInWithUniiem = useCallback(async (redirectTo?: string) => {
    const safeRedirect = toSafeRelativeRedirect(redirectTo ?? getCurrentRelativeUrl());
    await handleSignIn(safeRedirect);
  }, []);

  const signOut = useCallback(async () => {
    const result = await handleSignOut();
    await mutate(null, { revalidate: false });
    void globalMutate((key) => typeof key === "string" && key.startsWith("/api/posts/"));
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
    isLoading,
    mutate,
    signInWithUniiem,
    signOut,
  };
}
