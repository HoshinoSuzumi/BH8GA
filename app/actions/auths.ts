"use server";

import type { Session } from "next-auth";
import { getToken, type JWT } from "next-auth/jwt";
import { cookies, headers } from "next/headers";
import { auth, signIn, signOut } from "@/auth";
import { buildIdentraEndSessionUrl } from "@/lib/identra";

const SECURE_SESSION_COOKIE = "__Secure-authjs.session-token";
const INSECURE_SESSION_COOKIE = "authjs.session-token";

function hasSessionCookie(cookieNames: readonly string[], baseName: string): boolean {
  return cookieNames.some((name) => name === baseName || name.startsWith(`${baseName}.`));
}

export async function handleSignIn(provider?: "uniiem" | "github"): Promise<void> {
  await (provider ? signIn(provider) : signIn());
}

export async function handleSignOut(): Promise<{ redirectUrl: string | null }> {
  let token: JWT | null = null;
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;

  if (secret) {
    try {
      const cookieNames = (await cookies()).getAll().map((cookie) => cookie.name);
      const requestHeaders = await headers();

      if (hasSessionCookie(cookieNames, SECURE_SESSION_COOKIE)) {
        token = await getToken({
          req: { headers: requestHeaders },
          secret,
          secureCookie: true,
        });
      }

      if (!token && hasSessionCookie(cookieNames, INSECURE_SESSION_COOKIE)) {
        token = await getToken({
          req: { headers: requestHeaders },
          secret,
          secureCookie: false,
        });
      }
    } catch (error) {
      const reason = error instanceof Error ? error.name : "UNKNOWN_ERROR";
      console.warn(`[auth] Failed to read session token before sign-out: ${reason}`);
    }
  }

  await signOut({ redirect: false });

  if (token?.provider === "uniiem") {
    const redirectUrl = await buildIdentraEndSessionUrl({
      idTokenHint: typeof token.idToken === "string" ? token.idToken : undefined,
    });
    return { redirectUrl };
  }

  return { redirectUrl: null };
}

export async function fetchAuth(): Promise<Session | null> {
  return await auth();
}
