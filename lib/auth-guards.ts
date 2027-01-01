import "server-only";

import { cache } from "react";
import type { Session } from "next-auth";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "@/auth";

export type AuthErrorCode = "UNAUTHORIZED" | "FORBIDDEN";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly status: 401 | 403;

  constructor(code: AuthErrorCode, message?: string) {
    super(
      message ?? (code === "UNAUTHORIZED" ? "Authentication required" : "Admin access required"),
    );
    this.name = "AuthError";
    this.code = code;
    this.status = code === "UNAUTHORIZED" ? 401 : 403;
  }
}

export type AuthenticatedSession = Session & {
  user: Session["user"] & {
    id: string;
    provider: "uniiem";
    role: "admin" | "user";
    isAdmin: boolean;
  };
};

export type AdminSession = AuthenticatedSession & {
  user: AuthenticatedSession["user"] & {
    role: "admin";
    isAdmin: true;
  };
};

export function isAuthenticatedSession(
  session: Session | null | undefined,
): session is AuthenticatedSession {
  return Boolean(
    session?.user &&
    typeof session.user.id === "string" &&
    session.user.id.length > 0 &&
    session.user.provider === "uniiem",
  );
}

export function isAdminSession(session: Session | null | undefined): session is AdminSession {
  return Boolean(
    isAuthenticatedSession(session) &&
    session.user.isAdmin === true &&
    session.user.role === "admin",
  );
}

export const getSession = cache(async (): Promise<AuthenticatedSession | null> => {
  const session = await auth();
  return isAuthenticatedSession(session) ? session : null;
});

export const getCurrentUser = cache(async () => {
  const session = await getSession();
  return session ? session.user : null;
});

export async function requireAuth(): Promise<AuthenticatedSession> {
  const session = await getSession();
  if (!session) {
    throw new AuthError("UNAUTHORIZED");
  }
  return session;
}

export async function requireAdmin(): Promise<AdminSession> {
  const session = await getSession();
  if (!session) {
    throw new AuthError("UNAUTHORIZED");
  }
  if (!isAdminSession(session)) {
    throw new AuthError("FORBIDDEN");
  }
  return session;
}

export async function requireAdminPage(redirectTo = "/"): Promise<AdminSession> {
  const session = await getSession();
  if (!isAdminSession(session)) {
    redirect(redirectTo);
  }
  return session;
}

/**
 * Helper for admin Route Handlers.
 * Returns `401` when unauthenticated, `403` when signed in as a non-admin user,
 * or `null` when the caller is the verified unique administrator.
 */
export function assertApiAdmin(session: Session | null | undefined): NextResponse | null {
  if (!isAuthenticatedSession(session)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}
