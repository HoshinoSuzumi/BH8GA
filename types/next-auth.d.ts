import type { OidcAcr } from "@uniiem/identra/constants";
import type { DefaultSession } from "next-auth";
import "next-auth/jwt";

export type AuthProviderId = "github" | "uniiem";

declare module "next-auth" {
  interface User {
    provider?: AuthProviderId;
  }

  interface Session {
    user: {
      id: string;
      provider?: AuthProviderId;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    provider?: AuthProviderId;
    idToken?: string;
    identraSid?: string;
    identraAcr?: OidcAcr;
    identraMfaVerified?: boolean;
  }
}
