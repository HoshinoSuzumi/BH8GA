import "server-only";

import type { IdentraIdentity, IdentraUserInfo } from "@uniiem/identra/oidc";
import type { Selectable } from "kysely";
import { getDb } from "@/lib/db";
import { deriveDisplayName, sanitizeAvatarUrl } from "@/lib/identra";
import type { GaUserRole, GaUsers } from "@/types/database";

export type LocalUserRecord = Selectable<GaUsers>;

export { deriveDisplayName, sanitizeAvatarUrl };

/**
 * Synchronizes a verified Uniiem ID identity into `public.ga_users`.
 * Note: `@vercel/postgres-kysely` does not support `.transaction()`, so we
 * demote any prior admin row directly before upserting the new unique admin
 * to satisfy `ga_users_single_admin_uidx`.
 */
export async function upsertIdentraUser(
  identity: IdentraIdentity,
  isAdmin: boolean,
): Promise<LocalUserRecord> {
  const db = getDb();
  const role: GaUserRole = isAdmin ? "admin" : "user";
  const name = deriveDisplayName(identity);
  const email = identity.email?.trim() || null;
  const emailVerified = identity.emailVerified === true;
  const image = sanitizeAvatarUrl(identity.picture);
  const now = new Date();

  if (isAdmin) {
    await db
      .updateTable("ga_users")
      .set({
        role: "user",
        updated_at: now,
      })
      .where("role", "=", "admin")
      .where("identra_sub", "!=", identity.subject)
      .execute();
  }

  return await db
    .insertInto("ga_users")
    .values({
      identra_sub: identity.subject,
      name,
      email,
      email_verified: emailVerified,
      image,
      role,
      updated_at: now,
      last_login_at: now,
    })
    .onConflict((oc) =>
      oc.column("identra_sub").doUpdateSet({
        name,
        email,
        email_verified: emailVerified,
        image,
        role,
        updated_at: now,
        last_login_at: now,
      }),
    )
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function syncIdentraUserProfile(
  identraSub: string,
  userInfo: IdentraUserInfo,
): Promise<LocalUserRecord | undefined> {
  const existing = await getUserByIdentraSub(identraSub);
  if (!existing) {
    return undefined;
  }

  const email =
    userInfo.email !== undefined ? userInfo.email.trim() || null : (existing.email ?? null);
  const emailVerified =
    userInfo.emailVerified !== undefined
      ? userInfo.emailVerified === true
      : existing.email_verified;
  const name = deriveDisplayName({
    name: userInfo.name ?? existing.name,
    email,
  });
  const image =
    "picture" in userInfo.raw
      ? sanitizeAvatarUrl(userInfo.picture)
      : sanitizeAvatarUrl(userInfo.picture ?? existing.image);
  const now = new Date();

  return await getDb()
    .updateTable("ga_users")
    .set({
      name,
      email,
      email_verified: emailVerified,
      image,
      updated_at: now,
    })
    .where("identra_sub", "=", identraSub)
    .returningAll()
    .executeTakeFirst();
}

export async function getUserById(id: string): Promise<LocalUserRecord | undefined> {
  return await getDb().selectFrom("ga_users").selectAll().where("id", "=", id).executeTakeFirst();
}

export async function getUserByIdentraSub(
  identraSub: string,
): Promise<LocalUserRecord | undefined> {
  return await getDb()
    .selectFrom("ga_users")
    .selectAll()
    .where("identra_sub", "=", identraSub)
    .executeTakeFirst();
}
