"use server";

import type { Session } from "next-auth";
import { getToken, type JWT } from "next-auth/jwt";
import { cookies, headers } from "next/headers";
import { signIn, signOut, unstable_update } from "@/auth";
import { getSession } from "@/lib/auth-guards";
import { buildIdentraEndSessionUrl, fetchIdentraUserInfo } from "@/lib/identra";
import { syncIdentraUserProfile } from "@/lib/user-store";

const SECURE_SESSION_COOKIE = "__Secure-authjs.session-token";
const INSECURE_SESSION_COOKIE = "authjs.session-token";

function hasSessionCookie(cookieNames: readonly string[], baseName: string): boolean {
  return cookieNames.some((name) => name === baseName || name.startsWith(`${baseName}.`));
}

async function readSessionToken(): Promise<JWT | null> {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) {
    return null;
  }

  try {
    const cookieNames = (await cookies()).getAll().map((cookie) => cookie.name);
    const requestHeaders = await headers();

    if (hasSessionCookie(cookieNames, SECURE_SESSION_COOKIE)) {
      const token = await getToken({
        req: { headers: requestHeaders },
        secret,
        secureCookie: true,
      });
      if (token) return token;
    }

    if (hasSessionCookie(cookieNames, INSECURE_SESSION_COOKIE)) {
      return await getToken({
        req: { headers: requestHeaders },
        secret,
        secureCookie: false,
      });
    }
  } catch (error) {
    const reason = error instanceof Error ? error.name : "UNKNOWN_ERROR";
    console.warn(`[auth] Failed to read session token: ${reason}`);
  }

  return null;
}

function sanitizeRedirectTo(raw?: string): string {
  if (typeof raw !== "string") {
    return "/";
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || /[\r\n\\]/.test(trimmed)) {
    return "/";
  }
  return trimmed;
}

export async function handleSignIn(redirectTo?: string): Promise<void> {
  await signIn("uniiem", { redirectTo: sanitizeRedirectTo(redirectTo) });
}

export async function handleSignOut(): Promise<{ redirectUrl: string | null }> {
  const token = await readSessionToken();

  await signOut({ redirect: false });

  if (token?.provider === "uniiem") {
    const redirectUrl = await buildIdentraEndSessionUrl({
      idTokenHint: typeof token.idToken === "string" ? token.idToken : undefined,
    });
    return { redirectUrl };
  }

  return { redirectUrl: null };
}

export type SyncAccountProfileResult =
  | {
      status: "synced";
      user: {
        name: string;
        email: string | null;
        image: string | null;
      };
    }
  | { status: "reauth_required" }
  | { status: "unauthenticated" };

/**
 * Pulls the latest profile (`name`, `email`, `picture`) from Uniiem ID's OIDC
 * UserInfo endpoint, persists it into `ga_users`, and refreshes the encrypted
 * NextAuth session cookie so changes appear immediately without signing out.
 *
 * Returns `reauth_required` if the session predates access-token storage or the
 * access token has expired/been revoked, allowing the client to fall back to a
 * seamless Uniiem ID OIDC refresh.
 */
export async function syncAccountProfile(): Promise<SyncAccountProfileResult> {
  const token = await readSessionToken();
  if (
    !token ||
    token.provider !== "uniiem" ||
    typeof token.id !== "string" ||
    !token.id ||
    typeof token.identraSub !== "string" ||
    !token.identraSub
  ) {
    return { status: "unauthenticated" };
  }

  const accessToken = typeof token.accessToken === "string" ? token.accessToken : "";
  const isExpired =
    typeof token.accessTokenExpiresAt === "number" &&
    token.accessTokenExpiresAt * 1000 <= Date.now() + 5_000;

  if (!accessToken || isExpired) {
    return { status: "reauth_required" };
  }

  const userInfoResult = await fetchIdentraUserInfo(accessToken, token.identraSub);
  if (!userInfoResult.ok) {
    return { status: "reauth_required" };
  }

  const dbUser = await syncIdentraUserProfile(token.identraSub, userInfoResult.userInfo);
  if (!dbUser) {
    return { status: "reauth_required" };
  }

  await unstable_update({});

  return {
    status: "synced",
    user: {
      name: dbUser.name,
      email: dbUser.email ?? null,
      image: dbUser.image ?? null,
    },
  };
}

export async function fetchAuth(): Promise<Session | null> {
  return await getSession();
}
