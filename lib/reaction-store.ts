import "server-only";

import { createHmac, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { resolvePublishedPostBySlug } from "@/lib/comment-store";
import { getDb } from "@/lib/db";
import {
  REACTION_TYPES,
  type EngagementErrorCode,
  type PostReactionsResponse,
  type ReactionItemDTO,
  type ReactionType,
  type ToggleReactionResponse,
} from "@/lib/engagement-types";
import { getEngagementSecret, isUuid } from "@/lib/request-security";

export const VISITOR_COOKIE_NAME = "bh8ga_visitor";
export const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 31536000 seconds (1 year)

const REACTION_WINDOW_MS = 60_000;
const REACTION_ACTOR_LIMIT_PER_MIN = 30;
const REACTION_GUEST_IP_LIMIT_PER_MIN = 60;
const MAX_RATE_LIMIT_BUCKETS = 2000;

// In-memory sliding window catches rapid toggle-on/toggle-off storms within an instance;
// PostgreSQL count below provides cross-instance burst protection.
const actorToggleHistory = new Map<string, number[]>();
const guestIpToggleHistory = new Map<string, number[]>();

export interface ResolvedReactionActor {
  actorKey: string | null;
  userId: string | null;
  newGuestCookieId: string | null;
}

export type ToggleReactionStoreResult =
  | { ok: true; data: ToggleReactionResponse }
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 429;
      code: EngagementErrorCode;
      message: string;
      retryAfterSeconds?: number;
    };

function deriveGuestActorKey(visitorId: string): string {
  const digest = createHmac("sha256", getEngagementSecret())
    .update(`guest:${visitorId}`)
    .digest("base64url");
  return `guest:${digest}`;
}

export function resolveReactionActor(options: {
  sessionUserId: string | null;
  guestCookieId: string | null;
  createGuestIfMissing: boolean;
}): ResolvedReactionActor {
  if (options.sessionUserId && isUuid(options.sessionUserId)) {
    return {
      actorKey: `user:${options.sessionUserId}`,
      userId: options.sessionUserId,
      newGuestCookieId: null,
    };
  }

  if (options.guestCookieId && isUuid(options.guestCookieId)) {
    return {
      actorKey: deriveGuestActorKey(options.guestCookieId),
      userId: null,
      newGuestCookieId: null,
    };
  }

  if (options.createGuestIfMissing) {
    const freshId = randomUUID();
    return {
      actorKey: deriveGuestActorKey(freshId),
      userId: null,
      newGuestCookieId: freshId,
    };
  }

  return {
    actorKey: null,
    userId: null,
    newGuestCookieId: null,
  };
}

function checkSlidingWindow(
  store: Map<string, number[]>,
  key: string,
  limit: number,
  nowMs: number,
): number | null {
  const cutoff = nowMs - REACTION_WINDOW_MS;
  const existing = store.get(key);
  const recent = existing ? existing.filter((ts) => ts > cutoff) : [];

  if (recent.length >= limit) {
    store.set(key, recent);
    return Math.max(1, Math.ceil((recent[0] + REACTION_WINDOW_MS - nowMs) / 1000));
  }

  recent.push(nowMs);
  if (store.size >= MAX_RATE_LIMIT_BUCKETS && !store.has(key)) {
    // Prune stale buckets before inserting to keep memory strictly bounded.
    for (const [bucketKey, timestamps] of store) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        store.delete(bucketKey);
      }
      if (store.size < MAX_RATE_LIMIT_BUCKETS) break;
    }
    if (store.size >= MAX_RATE_LIMIT_BUCKETS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }
  }
  store.set(key, recent);
  return null;
}

async function readReactionSummary(
  postId: string,
  actorKey: string | null,
): Promise<{ reactions: ReactionItemDTO[]; totalCount: number }> {
  const db = getDb();

  const [countRows, viewerRows] = await Promise.all([
    db
      .selectFrom("ga_post_reactions")
      .select(["reaction_type", (eb) => eb.fn.countAll<string>().as("count")])
      .where("post_id", "=", postId)
      .groupBy("reaction_type")
      .execute(),
    actorKey
      ? db
          .selectFrom("ga_post_reactions")
          .select("reaction_type")
          .where("post_id", "=", postId)
          .where("actor_key", "=", actorKey)
          .execute()
      : Promise.resolve([]),
  ]);

  const counts = new Map<string, number>();
  for (const row of countRows) {
    counts.set(row.reaction_type, Number(row.count));
  }

  const viewerSet = new Set(viewerRows.map((row) => row.reaction_type));

  let totalCount = 0;
  const reactions: ReactionItemDTO[] = REACTION_TYPES.map((type) => {
    const count = counts.get(type) ?? 0;
    totalCount += count;
    return {
      type,
      count,
      reacted: viewerSet.has(type),
    };
  });

  return { reactions, totalCount };
}

export async function getPostReactions(
  slug: string,
  actorKey: string | null,
): Promise<PostReactionsResponse | null> {
  const post = await resolvePublishedPostBySlug(slug);
  if (!post) {
    return null;
  }
  if (!post.reactions_enabled) {
    return {
      postSlug: post.slug,
      reactions: REACTION_TYPES.map((type) => ({ type, count: 0, reacted: false })),
      totalCount: 0,
      requiresAuth: false,
    };
  }

  const { reactions, totalCount } = await readReactionSummary(post.id, actorKey);

  return {
    postSlug: post.slug,
    reactions,
    totalCount,
    requiresAuth: false,
  };
}

export async function togglePostReaction(params: {
  slug: string;
  type: ReactionType;
  actorKey: string;
  userId: string | null;
  isAdmin: boolean;
  ipHash: string | null;
}): Promise<ToggleReactionStoreResult> {
  const post = await resolvePublishedPostBySlug(params.slug);
  if (!post) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Post not found.",
    };
  }
  if (!post.reactions_enabled) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Reactions are disabled for this post.",
    };
  }

  const db = getDb();

  if (params.userId !== null) {
    const userExists = await db
      .selectFrom("ga_users")
      .select("id")
      .where("id", "=", params.userId)
      .executeTakeFirst();

    if (!userExists) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHORIZED",
        message: "Account record not found. Please sign in again.",
      };
    }
  }

  if (!params.isAdmin) {
    const nowMs = Date.now();
    const actorRetry = checkSlidingWindow(
      actorToggleHistory,
      params.actorKey,
      REACTION_ACTOR_LIMIT_PER_MIN,
      nowMs,
    );
    if (actorRetry !== null) {
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many reactions in a short time. Please slow down.",
        retryAfterSeconds: actorRetry,
      };
    }

    if (params.userId === null && params.ipHash) {
      const ipRetry = checkSlidingWindow(
        guestIpToggleHistory,
        params.ipHash,
        REACTION_GUEST_IP_LIMIT_PER_MIN,
        nowMs,
      );
      if (ipRetry !== null) {
        return {
          ok: false,
          status: 429,
          code: "RATE_LIMITED",
          message: "Too many reactions in a short time. Please slow down.",
          retryAfterSeconds: ipRetry,
        };
      }
    }

    // Cross-instance Postgres burst check on (actor_key, created_at DESC).
    const recentDbRow = await db
      .selectFrom("ga_post_reactions")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("actor_key", "=", params.actorKey)
      .where("created_at", ">=", sql<Date>`now() - interval '60 seconds'`)
      .executeTakeFirst();

    if (Number(recentDbRow?.count ?? 0) >= REACTION_ACTOR_LIMIT_PER_MIN) {
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many reactions in a short time. Please slow down.",
        retryAfterSeconds: 60,
      };
    }
  }

  // Atomic toggle: DELETE first; if nothing was removed, INSERT with ON CONFLICT DO NOTHING.
  const deleted = await db
    .deleteFrom("ga_post_reactions")
    .where("post_id", "=", post.id)
    .where("actor_key", "=", params.actorKey)
    .where("reaction_type", "=", params.type)
    .returning("id")
    .execute();

  let reacted: boolean;
  if (deleted.length > 0) {
    reacted = false;
  } else {
    await db
      .insertInto("ga_post_reactions")
      .values({
        post_id: post.id,
        reaction_type: params.type,
        actor_key: params.actorKey,
        user_id: params.userId,
      })
      .onConflict((oc) => oc.columns(["post_id", "actor_key", "reaction_type"]).doNothing())
      .execute();
    reacted = true;
  }

  const { reactions, totalCount } = await readReactionSummary(post.id, params.actorKey);

  return {
    ok: true,
    data: {
      postSlug: post.slug,
      toggled: { type: params.type, reacted },
      reactions,
      totalCount,
    },
  };
}
