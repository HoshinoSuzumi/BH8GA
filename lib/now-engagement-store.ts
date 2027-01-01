import "server-only";

import { sql } from "kysely";
import {
  validateAndNormalizeCommentContent,
  type CommentViewer,
  type CreateCommentStoreResult,
  type DeleteCommentStoreResult,
} from "@/lib/comment-store";
import { getDb, hasDatabaseConfig } from "@/lib/db";
import {
  COMMENT_MAX_LENGTH,
  REACTION_TYPES,
  type CommentItemDTO,
  type CommentReplyTargetDTO,
  type EngagementErrorCode,
  type NowEntryCommentsResponse,
  type NowEntryEngagementSummaryDTO,
  type NowEntryReactionsResponse,
  type ReactionItemDTO,
  type ReactionType,
  type ToggleNowReactionResponse,
} from "@/lib/engagement-types";
import { isAuthorizedIdentraAdminClaims } from "@/lib/identra";
import { isUuid, sanitizeAvatarUrl } from "@/lib/request-security";

const COMMENT_COOLDOWN_SECONDS = 10;
const COMMENT_BURST_WINDOW_SECONDS = 10 * 60;
const COMMENT_BURST_LIMIT = 10;
const COMMENT_DUPLICATE_WINDOW_SECONDS = 60;
const DEFAULT_AUTHOR_NAME = "Uniiem User";

const REACTION_WINDOW_MS = 60_000;
const REACTION_ACTOR_LIMIT_PER_MIN = 30;
const REACTION_GUEST_IP_LIMIT_PER_MIN = 60;
const MAX_RATE_LIMIT_BUCKETS = 2000;

// In-memory sliding window catches rapid toggle-on/toggle-off storms within an instance;
// PostgreSQL count below provides cross-instance burst protection.
const nowActorToggleHistory = new Map<string, number[]>();
const nowGuestIpToggleHistory = new Map<string, number[]>();

let ensureTablesPromise: Promise<void> | null = null;

export type ToggleNowReactionStoreResult =
  | { ok: true; data: ToggleNowReactionResponse }
  | {
      ok: false;
      status: 400 | 401 | 404 | 429;
      code: EngagementErrorCode;
      message: string;
      retryAfterSeconds?: number;
    };

function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toEpochMs(value: Date | string): number {
  return value instanceof Date ? value.getTime() : Date.parse(String(value));
}

function normalizeAuthorName(raw: string | null | undefined): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  return trimmed || DEFAULT_AUTHOR_NAME;
}

function resolveAuthorIsAdmin(author: {
  identraSub: string;
  email: string | null;
  emailVerified: boolean;
}): boolean {
  return isAuthorizedIdentraAdminClaims(
    {
      subject: author.identraSub,
      email: author.email ?? undefined,
      emailVerified: author.emailVerified,
    },
    { enforceAssurance: false },
  );
}

function createEmptyReactions(): ReactionItemDTO[] {
  return REACTION_TYPES.map((type) => ({ type, count: 0, reacted: false }));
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

/**
 * Ensures /now engagement tables exist without using Kysely transactions
 * (unsupported by @vercel/postgres-kysely). Only invoked lazily when a query
 * hits PostgreSQL `42P01` (undefined_table), keeping cold-start hot paths at 0 DDL RTTs.
 */
async function ensureNowEngagementTables(): Promise<void> {
  if (!hasDatabaseConfig()) return;
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      const db = getDb();
      await Promise.all([
        sql`
          CREATE TABLE IF NOT EXISTS public.ga_now_comments (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            entry_id uuid NOT NULL REFERENCES public.ga_now_entries(id) ON DELETE CASCADE,
            user_id uuid NOT NULL REFERENCES public.ga_users(id) ON DELETE CASCADE,
            parent_id uuid REFERENCES public.ga_now_comments(id) ON DELETE CASCADE,
            reply_to_id uuid REFERENCES public.ga_now_comments(id) ON DELETE SET NULL,
            content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000),
            hidden_at timestamptz,
            hidden_by uuid REFERENCES public.ga_users(id) ON DELETE SET NULL,
            deleted_at timestamptz,
            deleted_by uuid REFERENCES public.ga_users(id) ON DELETE SET NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ga_now_comments_no_self_parent CHECK (parent_id IS DISTINCT FROM id),
            CONSTRAINT ga_now_comments_no_self_reply_to CHECK (reply_to_id IS DISTINCT FROM id)
          )
        `.execute(db),
        sql`
          CREATE TABLE IF NOT EXISTS public.ga_now_reactions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            entry_id uuid NOT NULL REFERENCES public.ga_now_entries(id) ON DELETE CASCADE,
            reaction_type text NOT NULL CHECK (reaction_type IN ('like', 'insightful', 'cheer', 'qsl')),
            actor_key text NOT NULL CHECK (actor_key ~ '^(user|guest):[a-zA-Z0-9_-]{8,128}$'),
            user_id uuid REFERENCES public.ga_users(id) ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT ga_now_reactions_actor_user_consistency CHECK (
              (user_id IS NOT NULL AND actor_key = 'user:' || user_id::text)
              OR (user_id IS NULL AND actor_key LIKE 'guest:%')
            ),
            CONSTRAINT ga_now_reactions_entry_actor_type_uniq UNIQUE (entry_id, actor_key, reaction_type)
          )
        `.execute(db),
      ]);
      await Promise.all([
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_comments_entry_created_idx
            ON public.ga_now_comments (entry_id, created_at DESC)
        `.execute(db),
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_comments_created_idx
            ON public.ga_now_comments (created_at DESC)
        `.execute(db),
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_comments_parent_created_idx
            ON public.ga_now_comments (parent_id, created_at ASC)
            WHERE parent_id IS NOT NULL
        `.execute(db),
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_comments_user_created_idx
            ON public.ga_now_comments (user_id, created_at DESC)
        `.execute(db),
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_reactions_entry_type_idx
            ON public.ga_now_reactions (entry_id, reaction_type)
        `.execute(db),
        sql`
          CREATE INDEX IF NOT EXISTS ga_now_reactions_actor_created_idx
            ON public.ga_now_reactions (actor_key, created_at DESC)
        `.execute(db),
      ]);
    })().catch((error) => {
      ensureTablesPromise = null;
      throw error;
    });
  }
  await ensureTablesPromise;
}

function isUndefinedTableError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const record = current as { code?: unknown; cause?: unknown };
    if (record.code === "42P01") {
      return true;
    }
    current = record.cause;
  }
  return false;
}

async function withNowEngagementTables<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isUndefinedTableError(error)) {
      throw error;
    }
    await ensureNowEngagementTables();
    return operation();
  }
}

async function resolveVisibleNowEntryById(entryId: string): Promise<{ id: string } | null> {
  if (!hasDatabaseConfig() || !isUuid(entryId)) {
    return null;
  }
  const row = await getDb()
    .selectFrom("ga_now_entries")
    .select("id")
    .where("id", "=", entryId)
    .where("hidden", "=", false)
    .executeTakeFirst();
  return row ?? null;
}

async function countActiveNowComments(entryId: string): Promise<number> {
  const row = await getDb()
    .selectFrom("ga_now_comments")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("entry_id", "=", entryId)
    .where("deleted_at", "is", null)
    .where("hidden_at", "is", null)
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}

async function readNowReactionSummary(
  entryId: string,
  actorKey: string | null,
): Promise<{ reactions: ReactionItemDTO[]; totalCount: number }> {
  const db = getDb();

  const [countRows, viewerRows] = await Promise.all([
    db
      .selectFrom("ga_now_reactions")
      .select(["reaction_type", (eb) => eb.fn.countAll<string>().as("count")])
      .where("entry_id", "=", entryId)
      .groupBy("reaction_type")
      .execute(),
    actorKey
      ? db
          .selectFrom("ga_now_reactions")
          .select("reaction_type")
          .where("entry_id", "=", entryId)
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

/**
 * Batched SSR loader for /now timeline entries:
 * 1 query for reactions (counts + viewer reacted via bool_or)
 * + 1 query for non-hidden, non-deleted comment counts.
 */
export async function getNowEntriesEngagementMap(
  entryIds: string[],
  actorKey: string | null,
): Promise<Record<string, NowEntryEngagementSummaryDTO>> {
  const summaryMap: Record<string, NowEntryEngagementSummaryDTO> = {};
  for (const entryId of entryIds) {
    summaryMap[entryId] = {
      entryId,
      reactions: createEmptyReactions(),
      totalReactions: 0,
      commentCount: 0,
    };
  }

  const validIds = [...new Set(entryIds.filter((id) => isUuid(id)))];
  if (!hasDatabaseConfig() || validIds.length === 0) {
    return summaryMap;
  }

  try {
    const db = getDb();

    const [reactionRows, commentCountRows] = await withNowEngagementTables(() =>
      Promise.all([
        db
          .selectFrom("ga_now_reactions")
          .innerJoin("ga_now_entries", "ga_now_entries.id", "ga_now_reactions.entry_id")
          .select([
            "ga_now_reactions.entry_id as entry_id",
            "ga_now_reactions.reaction_type as reaction_type",
            (eb) => eb.fn.countAll<string>().as("count"),
            actorKey
              ? sql<boolean>`bool_or(ga_now_reactions.actor_key = ${actorKey})`.as("reacted")
              : sql<boolean>`false`.as("reacted"),
          ])
          .where("ga_now_reactions.entry_id", "in", validIds)
          .where("ga_now_entries.hidden", "=", false)
          .groupBy(["ga_now_reactions.entry_id", "ga_now_reactions.reaction_type"])
          .execute(),
        db
          .selectFrom("ga_now_comments")
          .innerJoin("ga_now_entries", "ga_now_entries.id", "ga_now_comments.entry_id")
          .select([
            "ga_now_comments.entry_id as entry_id",
            (eb) => eb.fn.countAll<string>().as("count"),
          ])
          .where("ga_now_comments.entry_id", "in", validIds)
          .where("ga_now_entries.hidden", "=", false)
          .where("ga_now_comments.deleted_at", "is", null)
          .where("ga_now_comments.hidden_at", "is", null)
          .groupBy("ga_now_comments.entry_id")
          .execute(),
      ]),
    );

    const reactionLookup = new Map<string, Map<string, { count: number; reacted: boolean }>>();
    for (const row of reactionRows) {
      let byType = reactionLookup.get(row.entry_id);
      if (!byType) {
        byType = new Map();
        reactionLookup.set(row.entry_id, byType);
      }
      byType.set(row.reaction_type, {
        count: Number(row.count ?? 0),
        reacted: Boolean(row.reacted),
      });
    }

    const commentCounts = new Map<string, number>();
    for (const row of commentCountRows) {
      commentCounts.set(row.entry_id, Number(row.count ?? 0));
    }

    for (const entryId of validIds) {
      const byType = reactionLookup.get(entryId);
      let totalReactions = 0;
      const reactions: ReactionItemDTO[] = REACTION_TYPES.map((type) => {
        const entry = byType?.get(type);
        const count = entry?.count ?? 0;
        totalReactions += count;
        return {
          type,
          count,
          reacted: entry?.reacted ?? false,
        };
      });

      summaryMap[entryId] = {
        entryId,
        reactions,
        totalReactions,
        commentCount: commentCounts.get(entryId) ?? 0,
      };
    }

    return summaryMap;
  } catch {
    // Graceful empty fallback if tables are not yet provisioned or DB is temporarily unreachable.
    return summaryMap;
  }
}

export async function getNowEntryReactions(
  entryId: string,
  actorKey: string | null,
): Promise<NowEntryReactionsResponse | null> {
  const entry = await resolveVisibleNowEntryById(entryId);
  if (!entry) {
    return null;
  }

  const { reactions, totalCount } = await withNowEngagementTables(() =>
    readNowReactionSummary(entry.id, actorKey),
  );

  return {
    entryId: entry.id,
    reactions,
    totalCount,
    requiresAuth: false,
  };
}

export async function toggleNowEntryReaction(params: {
  entryId: string;
  type: ReactionType;
  actorKey: string;
  userId: string | null;
  isAdmin: boolean;
  ipHash: string | null;
}): Promise<ToggleNowReactionStoreResult> {
  if (!isUuid(params.entryId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid entry identifier.",
    };
  }

  const entry = await resolveVisibleNowEntryById(params.entryId);
  if (!entry) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Entry not found.",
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
      nowActorToggleHistory,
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
        nowGuestIpToggleHistory,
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
  }

  return withNowEngagementTables(async (): Promise<ToggleNowReactionStoreResult> => {
    if (!params.isAdmin) {
      const recentDbRow = await db
        .selectFrom("ga_now_reactions")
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
      .deleteFrom("ga_now_reactions")
      .where("entry_id", "=", entry.id)
      .where("actor_key", "=", params.actorKey)
      .where("reaction_type", "=", params.type)
      .returning("id")
      .execute();

    let reacted: boolean;
    if (deleted.length > 0) {
      reacted = false;
    } else {
      await db
        .insertInto("ga_now_reactions")
        .values({
          entry_id: entry.id,
          reaction_type: params.type,
          actor_key: params.actorKey,
          user_id: params.userId,
        })
        .onConflict((oc) => oc.columns(["entry_id", "actor_key", "reaction_type"]).doNothing())
        .execute();
      reacted = true;
    }

    const { reactions, totalCount } = await readNowReactionSummary(entry.id, params.actorKey);

    return {
      ok: true,
      data: {
        entryId: entry.id,
        toggled: { type: params.type, reacted },
        reactions,
        totalCount,
      },
    };
  });
}

export async function listNowEntryComments(
  entryId: string,
  viewer: CommentViewer,
): Promise<NowEntryCommentsResponse | null> {
  const entry = await resolveVisibleNowEntryById(entryId);
  if (!entry) {
    return null;
  }

  const rows = await withNowEngagementTables(() =>
    getDb()
      .selectFrom("ga_now_comments")
      .innerJoin("ga_users", "ga_users.id", "ga_now_comments.user_id")
      .select([
        "ga_now_comments.id as id",
        "ga_now_comments.parent_id as parent_id",
        "ga_now_comments.reply_to_id as reply_to_id",
        "ga_now_comments.user_id as user_id",
        "ga_now_comments.content as content",
        "ga_now_comments.hidden_at as hidden_at",
        "ga_now_comments.deleted_at as deleted_at",
        "ga_now_comments.created_at as created_at",
        "ga_users.name as author_name",
        "ga_users.image as author_image",
        // Selected strictly for internal single-admin evaluation; never exposed in public DTOs.
        "ga_users.email as author_email",
        "ga_users.email_verified as author_email_verified",
        "ga_users.identra_sub as author_identra_sub",
      ])
      .where("ga_now_comments.entry_id", "=", entry.id)
      .orderBy("ga_now_comments.created_at", "asc")
      .orderBy("ga_now_comments.id", "asc")
      .execute(),
  );

  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const repliesByParent = new Map<string, CommentItemDTO[]>();
  const rootRows: typeof rows = [];

  for (const row of rows) {
    if (row.parent_id === null) {
      rootRows.push(row);
      continue;
    }

    if (row.deleted_at !== null || row.hidden_at !== null) {
      continue;
    }

    let replyTo: CommentReplyTargetDTO | null = null;
    if (row.reply_to_id !== null) {
      const target = rowsById.get(row.reply_to_id);
      if (target && target.deleted_at === null && target.hidden_at === null) {
        replyTo = {
          commentId: target.id,
          authorName: normalizeAuthorName(target.author_name),
        };
      }
    }

    const replyDto: CommentItemDTO = {
      id: row.id,
      parentId: row.parent_id,
      replyTo,
      content: row.content,
      isDeleted: false,
      createdAt: toIsoTimestamp(row.created_at),
      author: {
        id: row.user_id,
        name: normalizeAuthorName(row.author_name),
        image: sanitizeAvatarUrl(row.author_image),
        isAdmin: resolveAuthorIsAdmin({
          identraSub: row.author_identra_sub,
          email: row.author_email,
          emailVerified: row.author_email_verified,
        }),
      },
      canDelete: Boolean(viewer.isAdmin || (viewer.userId && viewer.userId === row.user_id)),
      replies: [],
    };

    const list = repliesByParent.get(row.parent_id);
    if (list) {
      list.push(replyDto);
    } else {
      repliesByParent.set(row.parent_id, [replyDto]);
    }
  }

  // Root comments ordered newest-first; replies stay chronological oldest-first.
  rootRows.sort((a, b) => {
    const diff = toEpochMs(b.created_at) - toEpochMs(a.created_at);
    return diff !== 0 ? diff : b.id.localeCompare(a.id);
  });

  const comments: CommentItemDTO[] = [];
  let totalCount = 0;

  for (const row of rootRows) {
    const replies = repliesByParent.get(row.id) ?? [];
    totalCount += replies.length;

    if (row.deleted_at !== null || row.hidden_at !== null) {
      if (replies.length > 0) {
        comments.push({
          id: row.id,
          parentId: null,
          replyTo: null,
          content: "",
          isDeleted: true,
          createdAt: toIsoTimestamp(row.created_at),
          author: null,
          canDelete: false,
          replies,
        });
      }
      continue;
    }

    totalCount += 1;
    comments.push({
      id: row.id,
      parentId: null,
      replyTo: null,
      content: row.content,
      isDeleted: false,
      createdAt: toIsoTimestamp(row.created_at),
      author: {
        id: row.user_id,
        name: normalizeAuthorName(row.author_name),
        image: sanitizeAvatarUrl(row.author_image),
        isAdmin: resolveAuthorIsAdmin({
          identraSub: row.author_identra_sub,
          email: row.author_email,
          emailVerified: row.author_email_verified,
        }),
      },
      canDelete: Boolean(viewer.isAdmin || (viewer.userId && viewer.userId === row.user_id)),
      replies,
    });
  }

  return {
    entryId: entry.id,
    totalCount,
    comments,
    maxLength: COMMENT_MAX_LENGTH,
  };
}

export async function createNowEntryComment(params: {
  entryId: string;
  userId: string;
  isAdmin: boolean;
  content: unknown;
  parentId?: unknown;
}): Promise<CreateCommentStoreResult> {
  if (!isUuid(params.entryId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid entry identifier.",
    };
  }

  const validated = validateAndNormalizeCommentContent(params.content);
  if (!validated.ok) {
    return validated;
  }

  if (!isUuid(params.userId)) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Sign in with Uniiem ID to post a comment.",
    };
  }

  const entry = await resolveVisibleNowEntryById(params.entryId);
  if (!entry) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Entry not found.",
    };
  }

  const db = getDb();

  const authorRow = await db
    .selectFrom("ga_users")
    .select(["id", "name", "image"])
    .where("id", "=", params.userId)
    .executeTakeFirst();

  if (!authorRow) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Account record not found. Please sign in again.",
    };
  }

  return withNowEngagementTables(async (): Promise<CreateCommentStoreResult> => {
    let resolvedParentId: string | null = null;
    let resolvedReplyToId: string | null = null;
    let replyTo: CommentReplyTargetDTO | null = null;

    if (params.parentId !== undefined && params.parentId !== null && params.parentId !== "") {
      if (!isUuid(params.parentId)) {
        return {
          ok: false,
          status: 400,
          code: "INVALID_INPUT",
          message: "Invalid parent comment identifier.",
        };
      }

      const target = await db
        .selectFrom("ga_now_comments")
        .innerJoin("ga_users", "ga_users.id", "ga_now_comments.user_id")
        .select([
          "ga_now_comments.id as id",
          "ga_now_comments.parent_id as parent_id",
          "ga_users.name as author_name",
        ])
        .where("ga_now_comments.id", "=", params.parentId)
        .where("ga_now_comments.entry_id", "=", entry.id)
        .where("ga_now_comments.deleted_at", "is", null)
        .where("ga_now_comments.hidden_at", "is", null)
        .executeTakeFirst();

      if (!target) {
        return {
          ok: false,
          status: 404,
          code: "NOT_FOUND",
          message: "Parent comment not found.",
        };
      }

      if (target.parent_id === null) {
        resolvedParentId = target.id;
        resolvedReplyToId = null;
      } else {
        resolvedParentId = target.parent_id;
        resolvedReplyToId = target.id;
        replyTo = {
          commentId: target.id,
          authorName: normalizeAuthorName(target.author_name),
        };
      }
    }

    // PostgreSQL-backed rate limiting & duplicate guard (admin exempt).
    if (!params.isAdmin) {
      const nowMs = Date.now();
      const recentRows = await db
        .selectFrom("ga_now_comments")
        .select(["entry_id", "content", "hidden_at", "deleted_at", "created_at"])
        .where("user_id", "=", params.userId)
        .where(
          "created_at",
          ">=",
          sql<Date>`now() - make_interval(secs => ${COMMENT_BURST_WINDOW_SECONDS})`,
        )
        .orderBy("created_at", "desc")
        .limit(COMMENT_BURST_LIMIT + 1)
        .execute();

      if (recentRows.length > 0) {
        const newestAgeSec = (nowMs - toEpochMs(recentRows[0].created_at)) / 1000;
        if (newestAgeSec < COMMENT_COOLDOWN_SECONDS) {
          const retryAfterSeconds = Math.max(1, Math.ceil(COMMENT_COOLDOWN_SECONDS - newestAgeSec));
          return {
            ok: false,
            status: 429,
            code: "RATE_LIMITED",
            message: "You are commenting too quickly. Please wait a moment.",
            retryAfterSeconds,
          };
        }
      }

      if (recentRows.length >= COMMENT_BURST_LIMIT) {
        const oldestInWindow = recentRows[COMMENT_BURST_LIMIT - 1];
        const oldestAgeSec = (nowMs - toEpochMs(oldestInWindow.created_at)) / 1000;
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil(COMMENT_BURST_WINDOW_SECONDS - oldestAgeSec),
        );
        return {
          ok: false,
          status: 429,
          code: "RATE_LIMITED",
          message: "Too many comments posted recently. Please try again later.",
          retryAfterSeconds,
        };
      }

      const duplicate = recentRows.some((row) => {
        if (row.entry_id !== entry.id || row.deleted_at !== null || row.hidden_at !== null) {
          return false;
        }
        const ageSec = (nowMs - toEpochMs(row.created_at)) / 1000;
        return ageSec < COMMENT_DUPLICATE_WINDOW_SECONDS && row.content === validated.content;
      });

      if (duplicate) {
        return {
          ok: false,
          status: 409,
          code: "DUPLICATE_COMMENT",
          message: "You already posted this comment a moment ago.",
        };
      }
    }

    const inserted = await db
      .insertInto("ga_now_comments")
      .values({
        entry_id: entry.id,
        user_id: authorRow.id,
        parent_id: resolvedParentId,
        reply_to_id: resolvedReplyToId,
        content: validated.content,
      })
      .returning(["id", "parent_id", "content", "created_at"])
      .executeTakeFirstOrThrow();

    const totalCount = await countActiveNowComments(entry.id);

    const comment: CommentItemDTO = {
      id: inserted.id,
      parentId: inserted.parent_id,
      replyTo,
      content: inserted.content,
      isDeleted: false,
      createdAt: toIsoTimestamp(inserted.created_at),
      author: {
        id: authorRow.id,
        name: normalizeAuthorName(authorRow.name),
        image: sanitizeAvatarUrl(authorRow.image),
        isAdmin: params.isAdmin,
      },
      canDelete: true,
      replies: [],
    };

    return {
      ok: true,
      data: {
        comment,
        totalCount,
      },
    };
  });
}

export async function deleteNowEntryComment(params: {
  entryId: string;
  commentId: string;
  userId: string;
  isAdmin: boolean;
}): Promise<DeleteCommentStoreResult> {
  if (!isUuid(params.entryId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid entry identifier.",
    };
  }

  if (!isUuid(params.commentId)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid comment identifier.",
    };
  }

  if (!isUuid(params.userId)) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Sign in required.",
    };
  }

  const entry = await resolveVisibleNowEntryById(params.entryId);
  if (!entry) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Entry not found.",
    };
  }

  const db = getDb();

  return withNowEngagementTables(async (): Promise<DeleteCommentStoreResult> => {
    const target = await db
      .selectFrom("ga_now_comments")
      .select(["id", "user_id", "parent_id", "hidden_at", "deleted_at"])
      .where("id", "=", params.commentId)
      .where("entry_id", "=", entry.id)
      .executeTakeFirst();

    if (!target || target.deleted_at !== null || (!params.isAdmin && target.hidden_at !== null)) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Comment not found.",
      };
    }

    if (target.user_id !== params.userId && !params.isAdmin) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message: "You can only delete your own comments.",
      };
    }

    const actorExists = await db
      .selectFrom("ga_users")
      .select("id")
      .where("id", "=", params.userId)
      .executeTakeFirst();

    const updated = await db
      .updateTable("ga_now_comments")
      .set({
        deleted_at: new Date(),
        deleted_by: actorExists ? actorExists.id : null,
        updated_at: new Date(),
      })
      .where("id", "=", target.id)
      .where("entry_id", "=", entry.id)
      .where("deleted_at", "is", null)
      .returning("id")
      .executeTakeFirst();

    if (!updated) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "Comment not found.",
      };
    }

    let tombstoned = false;
    if (target.parent_id === null) {
      const childRow = await db
        .selectFrom("ga_now_comments")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .where("parent_id", "=", target.id)
        .where("deleted_at", "is", null)
        .where("hidden_at", "is", null)
        .executeTakeFirst();
      tombstoned = Number(childRow?.count ?? 0) > 0;
    }

    const totalCount = await countActiveNowComments(entry.id);

    return {
      ok: true,
      data: {
        deletedId: target.id,
        tombstoned,
        totalCount,
      },
    };
  });
}
