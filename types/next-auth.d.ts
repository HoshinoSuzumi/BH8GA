import type { OidcAcr } from "@uniiem/identra/constants";
import type { DefaultSession } from "next-auth";
import "next-auth/jwt";

export type AuthProviderId = "uniiem";
export type UserRole = "admin" | "user";

declare module "next-auth" {
  interface User {
    provider?: AuthProviderId;
    role?: UserRole;
    isAdmin?: boolean;
  }

  interface Session {
    accountUrl?: string;
    user: {
      id: string;
      provider: AuthProviderId;
      role: UserRole;
      isAdmin: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    identraSub?: string;
    emailVerified?: boolean;
    provider?: AuthProviderId;
    role?: UserRole;
    isAdmin?: boolean;
    accessToken?: string;
    accessTokenExpiresAt?: number;
    idToken?: string;
    identraSid?: string;
    identraAcr?: OidcAcr;
    identraMfaVerified?: boolean;
    identraAuthTime?: number;
    profileSyncedAt?: number;
  }
}
