import { extractIdentraIdentity } from "@uniiem/identra/oidc";
import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { createUniiemProvider, verifyIdentraSignIn } from "@/lib/identra";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    GitHub({
      profile(profile) {
        return {
          id: `${profile.id}`,
          name: profile.name,
          email: profile.email,
          image: profile.avatar_url,
          provider: "github",
        };
      },
    }),
    createUniiemProvider(),
  ],
  callbacks: {
    signIn({ account, profile }) {
      if (account?.provider === "github") {
        const adminGithubId = process.env.ADMIN_GITHUB_ID?.trim();
        const githubId = profile?.id != null ? String(profile.id) : undefined;
        return Boolean(adminGithubId && githubId && githubId === adminGithubId);
      }

      if (account?.provider === "uniiem") {
        if (!profile) {
          return false;
        }
        return verifyIdentraSignIn(profile).ok;
      }

      return false;
    },
    jwt({ token, account, profile }) {
      if (account && profile) {
        if (account.provider === "github") {
          token.id = profile.id != null ? String(profile.id) : undefined;
          token.provider = "github";
          delete token.idToken;
          delete token.identraSid;
          delete token.identraAcr;
          delete token.identraMfaVerified;
        } else if (account.provider === "uniiem") {
          const identity = extractIdentraIdentity(profile);
          token.id = identity.subject;
          token.provider = "uniiem";
          token.idToken = typeof account.id_token === "string" ? account.id_token : undefined;
          token.identraSid = identity.sessionId;
          token.identraAcr = identity.acr;
          token.identraMfaVerified = identity.mfaVerified;
        }
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.id === "string" ? token.id : "";
        session.user.provider =
          token.provider === "uniiem" || token.provider === "github" ? token.provider : undefined;
      }
      return session;
    },
  },
});
