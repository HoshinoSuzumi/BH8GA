export const COMMENT_MIN_LENGTH = 1;
export const COMMENT_MAX_LENGTH = 2000;

export const REACTION_TYPES = ["like", "insightful", "cheer", "qsl"] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

const REACTION_TYPE_SET: ReadonlySet<string> = new Set(REACTION_TYPES);

export function isReactionType(value: unknown): value is ReactionType {
  return typeof value === "string" && REACTION_TYPE_SET.has(value);
}

export const engagementKeys = {
  comments: (slug: string) => `/api/posts/${encodeURIComponent(slug)}/comments`,
  comment: (slug: string, id: string) =>
    `/api/posts/${encodeURIComponent(slug)}/comments/${encodeURIComponent(id)}`,
  reactions: (slug: string) => `/api/posts/${encodeURIComponent(slug)}/reactions`,
} as const;

export const nowEngagementKeys = {
  batch: (entryIds: readonly string[]) =>
    `/api/now/engagement?ids=${encodeURIComponent(entryIds.join(","))}`,
  comments: (entryId: string) => `/api/now/entries/${encodeURIComponent(entryId)}/comments`,
  comment: (entryId: string, id: string) =>
    `/api/now/entries/${encodeURIComponent(entryId)}/comments/${encodeURIComponent(id)}`,
  reactions: (entryId: string) => `/api/now/entries/${encodeURIComponent(entryId)}/reactions`,
} as const;

export type EngagementErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CONTENT_TOO_LONG"
  | "RATE_LIMITED"
  | "DUPLICATE_COMMENT"
  | "CSRF_REJECTED"
  | "INTERNAL_ERROR";

export interface EngagementErrorResponse {
  error: {
    code: EngagementErrorCode;
    message: string;
    retryAfterSeconds?: number;
  };
}

export interface CommentAuthorDTO {
  id: string;
  name: string;
  image: string | null;
  isAdmin: boolean;
}

export interface CommentReplyTargetDTO {
  commentId: string;
  authorName: string;
}

export interface CommentItemDTO {
  id: string;
  parentId: string | null;
  replyTo: CommentReplyTargetDTO | null;
  content: string;
  isDeleted: boolean;
  createdAt: string;
  author: CommentAuthorDTO | null;
  canDelete: boolean;
  replies: CommentItemDTO[];
}

export interface PostCommentsResponse {
  postSlug: string;
  totalCount: number;
  comments: CommentItemDTO[];
  maxLength: number;
}

export interface CreateCommentRequest {
  content: string;
  parentId?: string | null;
}

export interface CreateCommentResponse {
  comment: CommentItemDTO;
  totalCount: number;
}

export interface DeleteCommentResponse {
  deletedId: string;
  tombstoned: boolean;
  totalCount: number;
}

export interface ReactionItemDTO {
  type: ReactionType;
  count: number;
  reacted: boolean;
}

export interface PostReactionsResponse {
  postSlug: string;
  reactions: ReactionItemDTO[];
  totalCount: number;
  requiresAuth: boolean;
}

export interface ToggleReactionRequest {
  type: ReactionType;
}

export interface ToggleReactionResponse {
  postSlug: string;
  toggled: { type: ReactionType; reacted: boolean };
  reactions: ReactionItemDTO[];
  totalCount: number;
}

export interface NowEntryEngagementSummaryDTO {
  entryId: string;
  reactions: ReactionItemDTO[];
  totalReactions: number;
  commentCount: number;
}

export interface NowEntriesEngagementBatchResponse {
  entries: Record<string, NowEntryEngagementSummaryDTO>;
}

export interface NowEntryCommentsResponse {
  entryId: string;
  totalCount: number;
  comments: CommentItemDTO[];
  maxLength: number;
}

export interface NowEntryReactionsResponse {
  entryId: string;
  reactions: ReactionItemDTO[];
  totalCount: number;
  requiresAuth: boolean;
}

export interface ToggleNowReactionResponse {
  entryId: string;
  toggled: { type: ReactionType; reacted: boolean };
  reactions: ReactionItemDTO[];
  totalCount: number;
}
