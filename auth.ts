import NextAuth from "next-auth";
import {
  createUniiemProvider,
  isAuthorizedIdentraAdminClaims,
  verifyIdentraSignIn,
} from "@/lib/identra";
import { upsertIdentraUser } from "@/lib/user-store";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [createUniiemProvider()],
  callbacks: {
    signIn({ account, profile }) {
      if (account?.provider !== "uniiem" || !profile) {
        return false;
      }
      return verifyIdentraSignIn(profile).ok;
    },
    async jwt({ token, account, profile }) {
      if (account && profile) {
        if (account.provider !== "uniiem") {
          return null;
        }

        const verified = verifyIdentraSignIn(profile);
        if (!verified.ok) {
          return null;
        }

        const dbUser = await upsertIdentraUser(verified.identity, verified.isAdmin);

        token.id = dbUser.id;
        token.identraSub = verified.identity.subject;
        token.name = dbUser.name;
        token.email = dbUser.email ?? verified.identity.email ?? null;
        token.emailVerified = verified.identity.emailVerified === true;
        token.picture = dbUser.image ?? null;
        token.provider = "uniiem";
        token.role = verified.role;
        token.isAdmin = verified.isAdmin;
        token.idToken = typeof account.id_token === "string" ? account.id_token : undefined;
        token.identraSid = verified.identity.sessionId;
        token.identraAcr = verified.identity.acr;
        token.identraMfaVerified = verified.identity.mfaVerified;
        token.identraAuthTime = verified.identity.authTime;
        return token;
      }

      // Immediately invalidate legacy GitHub sessions or malformed tokens.
      if (
        token.provider !== "uniiem" ||
        typeof token.id !== "string" ||
        !token.id ||
        typeof token.identraSub !== "string" ||
        !token.identraSub
      ) {
        return null;
      }

      // Dynamically re-evaluate single-admin status on every request so env changes take effect immediately.
      const isAdmin = isAuthorizedIdentraAdminClaims({
        subject: token.identraSub,
        email: typeof token.email === "string" ? token.email : undefined,
        emailVerified: token.emailVerified === true,
        acr: token.identraAcr,
        mfaVerified: token.identraMfaVerified === true,
        authTime: typeof token.identraAuthTime === "number" ? token.identraAuthTime : undefined,
      });

      token.isAdmin = isAdmin;
      token.role = isAdmin ? "admin" : "user";
      return token;
    },
    session({ session, token }) {
      if (
        !session.user ||
        token.provider !== "uniiem" ||
        typeof token.id !== "string" ||
        !token.id
      ) {
        return { ...session, user: undefined as never };
      }

      const isAdmin = token.isAdmin === true && token.role === "admin";
      session.user.id = token.id;
      session.user.name = typeof token.name === "string" ? token.name : session.user.name;
      session.user.email = typeof token.email === "string" ? token.email : session.user.email;
      session.user.image = typeof token.picture === "string" ? token.picture : null;
      session.user.provider = "uniiem";
      session.user.role = isAdmin ? "admin" : "user";
      session.user.isAdmin = isAdmin;
      return session;
    },
  },
});
