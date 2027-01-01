import "server-only";

import { sql } from "kysely";
import { getDb, hasDatabaseConfig } from "@/lib/db";
import { isAuthorizedIdentraAdminClaims } from "@/lib/identra";
import {
  COMMENT_MAX_LENGTH,
  COMMENT_MIN_LENGTH,
  type CommentItemDTO,
  type CommentReplyTargetDTO,
  type CreateCommentResponse,
  type DeleteCommentResponse,
  type EngagementErrorCode,
  type PostCommentsResponse,
} from "@/lib/engagement-types";
import { isUuid, sanitizeAvatarUrl } from "@/lib/request-security";

const COMMENT_COOLDOWN_SECONDS = 10;
const COMMENT_BURST_WINDOW_SECONDS = 10 * 60;
const COMMENT_BURST_LIMIT = 10;
const COMMENT_DUPLICATE_WINDOW_SECONDS = 60;
const DEFAULT_AUTHOR_NAME = "Uniiem User";

export type CommentViewer = {
  userId: string | null;
  isAdmin: boolean;
};

export type CommentValidationResult =
  | { ok: true; content: string }
  | { ok: false; status: 400; code: "INVALID_INPUT" | "CONTENT_TOO_LONG"; message: string };

export type CreateCommentStoreResult =
  | { ok: true; data: CreateCommentResponse }
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 409 | 429;
      code: EngagementErrorCode;
      message: string;
      retryAfterSeconds?: number;
    };

export type DeleteCommentStoreResult =
  | { ok: true; data: DeleteCommentResponse }
  | {
      ok: false;
      status: 400 | 401 | 403 | 404;
      code: EngagementErrorCode;
      message: string;
    };

function isStrippedControlChar(code: number): boolean {
  // Keep \t (0x09) and \n (0x0A); strip other C0, DEL, C1, and Unicode bidi controls.
  if (code === 0x09 || code === 0x0a) return false;
  if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  if (code === 0x061c || code === 0x200e || code === 0x200f) return true;
  if (code >= 0x202a && code <= 0x202e) return true;
  if (code >= 0x2066 && code <= 0x2069) return true;
  return false;
}

export function validateAndNormalizeCommentContent(raw: unknown): CommentValidationResult {
  if (typeof raw !== "string") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Comment content must be a string.",
    };
  }

  if (raw.includes("\u0000")) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Comment contains invalid control characters.",
    };
  }

  const unifiedNewlines = raw.replace(/\r\n?/g, "\n");
  let cleaned = "";
  for (let i = 0; i < unifiedNewlines.length; i += 1) {
    const code = unifiedNewlines.charCodeAt(i);
    if (!isStrippedControlChar(code)) {
      cleaned += unifiedNewlines[i];
    }
  }

  const normalized = cleaned.replace(/\n{3,}/g, "\n\n").trim();

  if (normalized.length < COMMENT_MIN_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Comment cannot be empty.",
    };
  }

  if (normalized.length > COMMENT_MAX_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: "CONTENT_TOO_LONG",
      message: `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, content: normalized };
}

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

export async function resolvePublishedPostBySlug(slug: string): Promise<{
  id: string;
  slug: string;
  comments_enabled: boolean;
  reactions_enabled: boolean;
} | null> {
  if (!hasDatabaseConfig()) {
    return null;
  }
  const row = await getDb()
    .selectFrom("ga_posts")
    .select(["id", "slug", "comments_enabled", "reactions_enabled"])
    .where("slug", "=", slug)
    .where("status", "=", "published")
    .executeTakeFirst();
  return row ?? null;
}

async function countActiveComments(postId: string): Promise<number> {
  const row = await getDb()
    .selectFrom("ga_post_comments")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("post_id", "=", postId)
    .where("deleted_at", "is", null)
    .where("hidden_at", "is", null)
    .executeTakeFirst();
  return Number(row?.count ?? 0);
}

export async function listPostComments(
  slug: string,
  viewer: CommentViewer,
): Promise<PostCommentsResponse | null> {
  const post = await resolvePublishedPostBySlug(slug);
  if (!post) {
    return null;
  }
  if (!post.comments_enabled) {
    return {
      postSlug: post.slug,
      totalCount: 0,
      comments: [],
      maxLength: COMMENT_MAX_LENGTH,
    };
  }

  const rows = await getDb()
    .selectFrom("ga_post_comments")
    .innerJoin("ga_users", "ga_users.id", "ga_post_comments.user_id")
    .select([
      "ga_post_comments.id as id",
      "ga_post_comments.parent_id as parent_id",
      "ga_post_comments.reply_to_id as reply_to_id",
      "ga_post_comments.user_id as user_id",
      "ga_post_comments.content as content",
      "ga_post_comments.hidden_at as hidden_at",
      "ga_post_comments.deleted_at as deleted_at",
      "ga_post_comments.created_at as created_at",
      "ga_users.name as author_name",
      "ga_users.image as author_image",
      // Selected strictly for internal single-admin evaluation; never exposed in public DTOs.
      "ga_users.email as author_email",
      "ga_users.email_verified as author_email_verified",
      "ga_users.identra_sub as author_identra_sub",
    ])
    .where("ga_post_comments.post_id", "=", post.id)
    .orderBy("ga_post_comments.created_at", "asc")
    .orderBy("ga_post_comments.id", "asc")
    .execute();

  const rowsById = new Map(rows.map((row) => [row.id, row]));
  const repliesByParent = new Map<string, CommentItemDTO[]>();
  const rootRows: typeof rows = [];

  for (const row of rows) {
    if (row.parent_id === null) {
      rootRows.push(row);
      continue;
    }

    // Soft-deleted or hidden leaf replies are omitted completely.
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
      // Keep a sanitized tombstone only while active child replies remain.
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
    postSlug: post.slug,
    totalCount,
    comments,
    maxLength: COMMENT_MAX_LENGTH,
  };
}

export async function createPostComment(params: {
  slug: string;
  userId: string;
  isAdmin: boolean;
  content: unknown;
  parentId?: unknown;
}): Promise<CreateCommentStoreResult> {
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

  const post = await resolvePublishedPostBySlug(params.slug);
  if (!post) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Post not found.",
    };
  }
  if (!post.comments_enabled) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Comments are disabled for this post.",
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
      .selectFrom("ga_post_comments")
      .innerJoin("ga_users", "ga_users.id", "ga_post_comments.user_id")
      .select([
        "ga_post_comments.id as id",
        "ga_post_comments.parent_id as parent_id",
        "ga_users.name as author_name",
      ])
      .where("ga_post_comments.id", "=", params.parentId)
      .where("ga_post_comments.post_id", "=", post.id)
      .where("ga_post_comments.deleted_at", "is", null)
      .where("ga_post_comments.hidden_at", "is", null)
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
      // Direct reply to a root comment -> level 2 without redundant @mention pill.
      resolvedParentId = target.id;
      resolvedReplyToId = null;
    } else {
      // Reply to a level-2 reply -> flatten under the same root and tag the replied author.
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
      .selectFrom("ga_post_comments")
      .select(["post_id", "content", "hidden_at", "deleted_at", "created_at"])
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
      const retryAfterSeconds = Math.max(1, Math.ceil(COMMENT_BURST_WINDOW_SECONDS - oldestAgeSec));
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many comments posted recently. Please try again later.",
        retryAfterSeconds,
      };
    }

    const duplicate = recentRows.some((row) => {
      if (row.post_id !== post.id || row.deleted_at !== null || row.hidden_at !== null) {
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
    .insertInto("ga_post_comments")
    .values({
      post_id: post.id,
      user_id: authorRow.id,
      parent_id: resolvedParentId,
      reply_to_id: resolvedReplyToId,
      content: validated.content,
    })
    .returning(["id", "parent_id", "content", "created_at"])
    .executeTakeFirstOrThrow();

  const totalCount = await countActiveComments(post.id);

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
}

export async function deletePostComment(params: {
  slug: string;
  commentId: string;
  userId: string;
  isAdmin: boolean;
}): Promise<DeleteCommentStoreResult> {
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

  const post = await resolvePublishedPostBySlug(params.slug);
  if (!post) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Post not found.",
    };
  }
  if (!post.comments_enabled) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Comments are disabled for this post.",
    };
  }

  const db = getDb();

  const target = await db
    .selectFrom("ga_post_comments")
    .select(["id", "user_id", "parent_id", "hidden_at", "deleted_at"])
    .where("id", "=", params.commentId)
    .where("post_id", "=", post.id)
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
    .updateTable("ga_post_comments")
    .set({
      deleted_at: new Date(),
      deleted_by: actorExists ? actorExists.id : null,
      updated_at: new Date(),
    })
    .where("id", "=", target.id)
    .where("post_id", "=", post.id)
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
      .selectFrom("ga_post_comments")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("parent_id", "=", target.id)
      .where("deleted_at", "is", null)
      .where("hidden_at", "is", null)
      .executeTakeFirst();
    tombstoned = Number(childRow?.count ?? 0) > 0;
  }

  const totalCount = await countActiveComments(post.id);

  return {
    ok: true,
    data: {
      deletedId: target.id,
      tombstoned,
      totalCount,
    },
  };
}
