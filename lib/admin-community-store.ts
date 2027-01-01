import "server-only";

import { requireAdmin } from "@/lib/auth-guards";
import { getDb, hasDatabaseConfig } from "@/lib/db";
import { REACTION_TYPES, type ReactionType } from "@/lib/engagement-types";
import { isAuthorizedIdentraAdminClaims } from "@/lib/identra";
import { isUuid, sanitizeAvatarUrl } from "@/lib/request-security";

export type AdminCommentStatus = "visible" | "hidden" | "deleted";

export interface AdminCommentAuthor {
  id: string;
  name: string;
  email: string | null;
  image: string | null;
  isAdmin: boolean;
}

export interface AdminCommentItem {
  id: string;
  postId: string;
  postSlug: string;
  postTitle: string;
  postStatus: string;
  parentId: string | null;
  replyToId: string | null;
  replyToAuthorName: string | null;
  replyCount: number;
  content: string;
  status: AdminCommentStatus;
  hiddenAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  author: AdminCommentAuthor;
}

export interface AdminPostCommentFilterOption {
  id: string;
  slug: string;
  title: string;
  commentCount: number;
}

export interface AdminReactionBreakdown {
  total: number;
  byType: Record<ReactionType, number>;
}

export interface AdminCommentsOverview {
  comments: AdminCommentItem[];
  counts: {
    all: number;
    visible: number;
    hidden: number;
    deleted: number;
  };
  reactions: AdminReactionBreakdown;
  posts: AdminPostCommentFilterOption[];
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
  image: string | null;
  isAdmin: boolean;
  commentCount: number;
  reactionCount: number;
  createdAt: string;
  lastLoginAt: string;
}

export interface AdminCommunitySummary {
  visibleComments: number;
  hiddenComments: number;
  deletedComments: number;
  totalComments: number;
  totalUsers: number;
  totalReactions: number;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null): string | null {
  return value === null ? null : toIso(value);
}

function computeCommentStatus(row: {
  hidden_at: Date | null;
  deleted_at: Date | null;
}): AdminCommentStatus {
  if (row.deleted_at !== null) return "deleted";
  if (row.hidden_at !== null) return "hidden";
  return "visible";
}

function resolveUserIsAdmin(user: {
  identraSub: string;
  email: string | null;
  emailVerified: boolean;
}): boolean {
  return isAuthorizedIdentraAdminClaims(
    {
      subject: user.identraSub,
      email: user.email ?? undefined,
      emailVerified: user.emailVerified,
    },
    { enforceAssurance: false },
  );
}

export async function getAdminCommunitySummary(): Promise<AdminCommunitySummary> {
  await requireAdmin();
  if (!hasDatabaseConfig()) {
    return {
      visibleComments: 0,
      hiddenComments: 0,
      deletedComments: 0,
      totalComments: 0,
      totalUsers: 0,
      totalReactions: 0,
    };
  }

  const db = getDb();
  const [commentRows, userCountRow, reactionCountRow] = await Promise.all([
    db.selectFrom("ga_post_comments").select(["hidden_at", "deleted_at"]).execute(),
    db
      .selectFrom("ga_users")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirst(),
    db
      .selectFrom("ga_post_reactions")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirst(),
  ]);

  let visibleComments = 0;
  let hiddenComments = 0;
  let deletedComments = 0;
  for (const row of commentRows) {
    const status = computeCommentStatus(row);
    if (status === "visible") visibleComments += 1;
    else if (status === "hidden") hiddenComments += 1;
    else deletedComments += 1;
  }

  return {
    visibleComments,
    hiddenComments,
    deletedComments,
    totalComments: commentRows.length,
    totalUsers: Number(userCountRow?.count ?? 0),
    totalReactions: Number(reactionCountRow?.count ?? 0),
  };
}

export async function getAdminCommentsOverview(): Promise<AdminCommentsOverview> {
  await requireAdmin();

  const emptyReactions: AdminReactionBreakdown = {
    total: 0,
    byType: { like: 0, insightful: 0, cheer: 0, qsl: 0 },
  };

  if (!hasDatabaseConfig()) {
    return {
      comments: [],
      counts: { all: 0, visible: 0, hidden: 0, deleted: 0 },
      reactions: emptyReactions,
      posts: [],
    };
  }

  const db = getDb();
  const [commentRows, reactionRows] = await Promise.all([
    db
      .selectFrom("ga_post_comments")
      .innerJoin("ga_posts", "ga_posts.id", "ga_post_comments.post_id")
      .innerJoin("ga_users", "ga_users.id", "ga_post_comments.user_id")
      .select([
        "ga_post_comments.id as id",
        "ga_post_comments.post_id as post_id",
        "ga_post_comments.parent_id as parent_id",
        "ga_post_comments.reply_to_id as reply_to_id",
        "ga_post_comments.content as content",
        "ga_post_comments.hidden_at as hidden_at",
        "ga_post_comments.deleted_at as deleted_at",
        "ga_post_comments.created_at as created_at",
        "ga_posts.slug as post_slug",
        "ga_posts.title as post_title",
        "ga_posts.status as post_status",
        "ga_users.id as author_id",
        "ga_users.name as author_name",
        "ga_users.email as author_email",
        "ga_users.email_verified as author_email_verified",
        "ga_users.image as author_image",
        "ga_users.identra_sub as author_identra_sub",
      ])
      .orderBy("ga_post_comments.created_at", "desc")
      .orderBy("ga_post_comments.id", "desc")
      .execute(),
    db
      .selectFrom("ga_post_reactions")
      .select(["reaction_type", (eb) => eb.fn.countAll<string>().as("count")])
      .groupBy("reaction_type")
      .execute(),
  ]);

  const byId = new Map(commentRows.map((row) => [row.id, row]));
  const replyCounts = new Map<string, number>();
  const postMap = new Map<string, AdminPostCommentFilterOption>();

  for (const row of commentRows) {
    if (row.parent_id) {
      replyCounts.set(row.parent_id, (replyCounts.get(row.parent_id) ?? 0) + 1);
    }
    const existingPost = postMap.get(row.post_id);
    if (existingPost) {
      existingPost.commentCount += 1;
    } else {
      postMap.set(row.post_id, {
        id: row.post_id,
        slug: row.post_slug,
        title: row.post_title,
        commentCount: 1,
      });
    }
  }

  let visible = 0;
  let hidden = 0;
  let deleted = 0;

  const comments: AdminCommentItem[] = commentRows.map((row) => {
    const status = computeCommentStatus(row);
    if (status === "visible") visible += 1;
    else if (status === "hidden") hidden += 1;
    else deleted += 1;

    const replyTargetId = row.reply_to_id ?? row.parent_id;
    const replyTarget = replyTargetId ? byId.get(replyTargetId) : undefined;

    return {
      id: row.id,
      postId: row.post_id,
      postSlug: row.post_slug,
      postTitle: row.post_title,
      postStatus: row.post_status,
      parentId: row.parent_id,
      replyToId: row.reply_to_id,
      replyToAuthorName: replyTarget ? replyTarget.author_name.trim() || "Uniiem User" : null,
      replyCount: replyCounts.get(row.id) ?? 0,
      content: row.content,
      status,
      hiddenAt: toNullableIso(row.hidden_at),
      deletedAt: toNullableIso(row.deleted_at),
      createdAt: toIso(row.created_at),
      author: {
        id: row.author_id,
        name: row.author_name.trim() || "Uniiem User",
        email: row.author_email,
        image: sanitizeAvatarUrl(row.author_image),
        isAdmin: resolveUserIsAdmin({
          identraSub: row.author_identra_sub,
          email: row.author_email,
          emailVerified: row.author_email_verified,
        }),
      },
    };
  });

  const byType: Record<ReactionType, number> = { like: 0, insightful: 0, cheer: 0, qsl: 0 };
  let reactionTotal = 0;
  for (const row of reactionRows) {
    const count = Number(row.count ?? 0);
    if ((REACTION_TYPES as readonly string[]).includes(row.reaction_type)) {
      byType[row.reaction_type as ReactionType] = count;
      reactionTotal += count;
    }
  }

  const posts = [...postMap.values()].sort(
    (a, b) => b.commentCount - a.commentCount || a.title.localeCompare(b.title),
  );

  return {
    comments,
    counts: {
      all: comments.length,
      visible,
      hidden,
      deleted,
    },
    reactions: {
      total: reactionTotal,
      byType,
    },
    posts,
  };
}

export async function setAdminCommentHidden(
  commentId: string,
  hidden: boolean,
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const admin = await requireAdmin();
  if (!isUuid(commentId)) {
    throw new Error("Invalid comment id");
  }

  const db = getDb();
  const actorExists = isUuid(admin.user.id)
    ? await db
        .selectFrom("ga_users")
        .select("id")
        .where("id", "=", admin.user.id)
        .executeTakeFirst()
    : undefined;

  const nowDate = new Date();
  const updated = hidden
    ? await db
        .updateTable("ga_post_comments")
        .set({
          hidden_at: nowDate,
          hidden_by: actorExists ? actorExists.id : null,
          updated_at: nowDate,
        })
        .where("id", "=", commentId)
        .returning(["hidden_at", "deleted_at"])
        .executeTakeFirst()
    : await db
        .updateTable("ga_post_comments")
        .set({
          hidden_at: null,
          hidden_by: null,
          deleted_at: null,
          deleted_by: null,
          updated_at: nowDate,
        })
        .where("id", "=", commentId)
        .returning(["hidden_at", "deleted_at"])
        .executeTakeFirst();

  if (!updated) {
    throw new Error("Comment not found");
  }

  return { ok: true, status: computeCommentStatus(updated) };
}

export async function permanentlyDeleteAdminComment(
  commentId: string,
): Promise<{ ok: true; deletedId: string }> {
  await requireAdmin();
  if (!isUuid(commentId)) {
    throw new Error("Invalid comment id");
  }

  const deleted = await getDb()
    .deleteFrom("ga_post_comments")
    .where("id", "=", commentId)
    .returning("id")
    .executeTakeFirst();

  if (!deleted) {
    throw new Error("Comment not found");
  }

  return { ok: true, deletedId: deleted.id };
}

export async function getAdminUsers(): Promise<AdminUserItem[]> {
  await requireAdmin();
  if (!hasDatabaseConfig()) {
    return [];
  }

  const db = getDb();
  const [userRows, commentCountRows, reactionCountRows] = await Promise.all([
    db
      .selectFrom("ga_users")
      .select([
        "id",
        "identra_sub",
        "name",
        "email",
        "email_verified",
        "image",
        "created_at",
        "last_login_at",
      ])
      .orderBy("last_login_at", "desc")
      .execute(),
    db
      .selectFrom("ga_post_comments")
      .select(["user_id", (eb) => eb.fn.countAll<string>().as("count")])
      .where("deleted_at", "is", null)
      .groupBy("user_id")
      .execute(),
    db
      .selectFrom("ga_post_reactions")
      .select(["user_id", (eb) => eb.fn.countAll<string>().as("count")])
      .where("user_id", "is not", null)
      .groupBy("user_id")
      .execute(),
  ]);

  const commentCounts = new Map<string, number>();
  for (const row of commentCountRows) {
    commentCounts.set(row.user_id, Number(row.count ?? 0));
  }

  const reactionCounts = new Map<string, number>();
  for (const row of reactionCountRows) {
    if (row.user_id) {
      reactionCounts.set(row.user_id, Number(row.count ?? 0));
    }
  }

  const users: AdminUserItem[] = userRows.map((row) => ({
    id: row.id,
    name: row.name.trim() || "Uniiem User",
    email: row.email,
    emailVerified: row.email_verified,
    image: sanitizeAvatarUrl(row.image),
    isAdmin: resolveUserIsAdmin({
      identraSub: row.identra_sub,
      email: row.email,
      emailVerified: row.email_verified,
    }),
    commentCount: commentCounts.get(row.id) ?? 0,
    reactionCount: reactionCounts.get(row.id) ?? 0,
    createdAt: toIso(row.created_at),
    lastLoginAt: toIso(row.last_login_at),
  }));

  users.sort((a, b) => {
    if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
    return Date.parse(b.lastLoginAt) - Date.parse(a.lastLoginAt);
  });

  return users;
}
