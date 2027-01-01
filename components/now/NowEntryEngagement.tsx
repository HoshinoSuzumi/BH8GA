"use client";

import {
  type ChangeEvent,
  createContext,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertDialog, Avatar, Button } from "@heroui/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import useSWR from "swr";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { getAvatarInitials, UniiemSignInButton } from "@/components/auth-components";
import TablerBroadcast from "@/components/Icons/TablerBroadcast";
import TablerCoffee from "@/components/Icons/TablerCoffee";
import TablerCornerDownRight from "@/components/Icons/TablerCornerDownRight";
import TablerHeart from "@/components/Icons/TablerHeart";
import TablerMessageCircle from "@/components/Icons/TablerMessageCircle";
import TablerSparkles from "@/components/Icons/TablerSparkles";
import TablerTrash from "@/components/Icons/TablerTrash";
import { Tooltip } from "@/components/Tooltip";
import {
  COMMENT_MAX_LENGTH,
  nowEngagementKeys,
  REACTION_TYPES,
  type CommentItemDTO,
  type CreateCommentRequest,
  type CreateCommentResponse,
  type DeleteCommentResponse,
  type EngagementErrorResponse,
  type NowEntriesEngagementBatchResponse,
  type NowEntryCommentsResponse,
  type NowEntryEngagementSummaryDTO,
  type NowEntryReactionsResponse,
  type ReactionItemDTO,
  type ReactionType,
  type ToggleNowReactionResponse,
  type ToggleReactionRequest,
} from "@/lib/engagement-types";
import { formatPostDate } from "@/lib/formatDate";
import { useAuthSession, type ClientAuthUser } from "@/lib/use-auth-session";
import { usePathname } from "@/navigation";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const ENGAGEMENT_BATCH_CHUNK_SIZE = 100;

type NowEngagementContextValue = {
  entries: Record<string, NowEntryEngagementSummaryDTO>;
  authRevision: number;
  hasProvider: boolean;
};

const DEFAULT_ENGAGEMENT_CONTEXT: NowEngagementContextValue = {
  entries: {},
  authRevision: 0,
  hasProvider: false,
};

const NowEngagementContext = createContext<NowEngagementContextValue>(DEFAULT_ENGAGEMENT_CONTEXT);

function createEmptyEngagementSummary(entryId: string): NowEntryEngagementSummaryDTO {
  return {
    entryId,
    reactions: REACTION_TYPES.map((type) => ({ type, count: 0, reacted: false })),
    totalReactions: 0,
    commentCount: 0,
  };
}

async function fetchEngagementBatch(
  idsKey: string,
): Promise<Record<string, NowEntryEngagementSummaryDTO>> {
  const ids = idsKey ? idsKey.split(",").filter(Boolean) : [];
  if (ids.length === 0) return {};

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ENGAGEMENT_BATCH_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + ENGAGEMENT_BATCH_CHUNK_SIZE));
  }

  const responses = await Promise.all(
    chunks.map((chunk) =>
      fetchJson<NowEntriesEngagementBatchResponse>(nowEngagementKeys.batch(chunk)),
    ),
  );

  const merged: Record<string, NowEntryEngagementSummaryDTO> = {};
  for (const res of responses) {
    Object.assign(merged, res.entries);
  }
  return merged;
}

/**
 * Hydrates /now engagement counts and viewer reaction states in a single batched client request
 * so the /now route stays ISR-cached at the edge without per-request cookies/session reads.
 */
export function NowEngagementProvider({
  entryIds,
  children,
}: {
  entryIds: string[];
  children: ReactNode;
}) {
  const { user, isLoading: authLoading } = useAuthSession();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const [authRevision, setAuthRevision] = useState(0);

  const idsKey = useMemo(() => {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const id of entryIds) {
      if (id && !seen.has(id)) {
        seen.add(id);
        unique.push(id);
      }
    }
    return unique.join(",");
  }, [entryIds]);

  const { data, mutate } = useSWR<Record<string, NowEntryEngagementSummaryDTO>>(
    idsKey ? ["now-engagement-batch", idsKey] : null,
    ([, key]: readonly [string, string]) => fetchEngagementBatch(key),
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  );

  // Revalidate the single batch once when auth identity switches in-place.
  useEffect(() => {
    if (authLoading) return;
    const currentId = user?.id ?? null;
    if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== currentId) {
      setAuthRevision((rev) => rev + 1);
      void mutate();
    }
    prevUserIdRef.current = currentId;
  }, [authLoading, mutate, user?.id]);

  const contextValue = useMemo<NowEngagementContextValue>(
    () => ({
      entries: data ?? {},
      authRevision,
      hasProvider: true,
    }),
    [authRevision, data],
  );

  return (
    <NowEngagementContext.Provider value={contextValue}>{children}</NowEngagementContext.Provider>
  );
}

type ReplyTarget = {
  rootId: string;
  targetId: string;
  targetName: string;
};

function MoodPlusIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.985 12.528a9 9 0 1 0 -8.45 8.456" />
      <path d="M16 19h6" />
      <path d="M19 16v6" />
      <path d="M9 10h.01" />
      <path d="M15 10h.01" />
      <path d="M9.5 15c.658 .64 1.56 1 2.5 1s1.842 -.36 2.5 -1" />
    </svg>
  );
}

function ReactionGlyph({
  type,
  filled,
  className = "size-[13.5px] shrink-0",
}: {
  type: ReactionType;
  filled: boolean;
  className?: string;
}) {
  switch (type) {
    case "like":
      return <TablerHeart aria-hidden="true" filled={filled} className={className} />;
    case "insightful":
      return <TablerSparkles aria-hidden="true" filled={filled} className={className} />;
    case "cheer":
      return <TablerCoffee aria-hidden="true" filled={filled} className={className} />;
    case "qsl":
      return <TablerBroadcast aria-hidden="true" filled={filled} className={className} />;
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return response.json();
}

function applyOptimisticToggle(
  current: NowEntryReactionsResponse,
  type: ReactionType,
): NowEntryReactionsResponse {
  let delta = 0;
  const reactions: ReactionItemDTO[] = REACTION_TYPES.map((reactionType) => {
    const existing = current.reactions.find((item) => item.type === reactionType) ?? {
      type: reactionType,
      count: 0,
      reacted: false,
    };
    if (reactionType !== type) return existing;
    const nextReacted = !existing.reacted;
    delta = nextReacted ? 1 : -1;
    return {
      ...existing,
      reacted: nextReacted,
      count: Math.max(0, existing.count + delta),
    };
  });

  return {
    ...current,
    reactions,
    totalCount: Math.max(0, current.totalCount + delta),
  };
}

function formatCommentTimestamp(
  iso: string,
  locale: string,
  justNowLabel: string,
): { display: string; title: string } {
  const parsed = dayjs(iso).tz(DEFAULT_TIME_ZONE);
  if (!parsed.isValid()) {
    return { display: iso, title: iso };
  }

  const dayjsLocale = locale === "zh" ? "zh-cn" : "en";
  const localized = parsed.locale(dayjsLocale);
  const title = localized.format("YYYY-MM-DD HH:mm");
  const diffSec = Math.floor((Date.now() - parsed.valueOf()) / 1000);

  if (diffSec < 45) {
    return { display: justNowLabel, title };
  }
  if (diffSec < 7 * 86_400) {
    return { display: localized.fromNow(), title };
  }

  const currentYear = dayjs().tz(DEFAULT_TIME_ZONE).year();
  return {
    display: formatPostDate(parsed.format("YYYY-MM-DD"), currentYear),
    title,
  };
}

function AuthorBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex h-[17px] shrink-0 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 font-sans text-[10.5px] leading-none font-medium text-[var(--bh-ink-2)] select-none">
      {label}
    </span>
  );
}

function NowCommentsSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-4 pt-1">
      {[0, 1].map((idx) => (
        <div key={idx} className="flex gap-2.5">
          <div className="size-6 shrink-0 animate-pulse rounded-full bg-[var(--bh-subtle)]" />
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <div className="flex items-center gap-2">
              <div className="h-3 w-20 animate-pulse rounded bg-[var(--bh-subtle)]" />
              <div className="h-2.5 w-12 animate-pulse rounded bg-[var(--bh-subtle)]/70" />
            </div>
            <div className="h-3 w-4/5 animate-pulse rounded bg-[var(--bh-subtle)]/80" />
          </div>
        </div>
      ))}
    </div>
  );
}

type NowCommentComposerProps = {
  user: ClientAuthUser;
  isAdmin: boolean;
  maxLength: number;
  placeholder: string;
  submitLabel: string;
  submittingLabel: string;
  cancelLabel?: string;
  replyToLabel?: string;
  autoFocus?: boolean;
  isMac: boolean;
  onCancel?: () => void;
  onSubmit: (content: string) => Promise<string | null>;
};

function NowCommentComposer({
  user,
  isAdmin,
  maxLength,
  placeholder,
  submitLabel,
  submittingLabel,
  cancelLabel,
  replyToLabel,
  autoFocus = false,
  isMac,
  onCancel,
  onSubmit,
}: NowCommentComposerProps) {
  const t = useTranslations("home.blog.comments");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  const resizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setContent(event.target.value);
    if (error) setError(null);
    resizeTextarea(event.target);
  };

  const trimmed = content.trim();
  const charCount = trimmed.length;
  const isOverLimit = charCount > maxLength;
  const showCounter = content.length >= Math.floor(maxLength * 0.75) || isOverLimit;
  const canSubmit = charCount > 0 && !isOverLimit && !submitting;

  const submitCurrent = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const errorMessage = await onSubmit(trimmed);
      if (errorMessage) {
        setError(errorMessage);
      } else {
        setContent("");
        if (textareaRef.current) {
          textareaRef.current.style.height = "auto";
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitCurrent();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void submitCurrent();
      return;
    }
    if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      onCancel();
    }
  };

  const displayName = user.name || user.email || t("anonymous");
  const initials = getAvatarInitials(displayName);

  return (
    <form onSubmit={handleFormSubmit} className="space-y-1.5">
      <div className="rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] transition-colors focus-within:border-[var(--bh-line-strong)]">
        {replyToLabel && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--bh-line)]/70 px-3 py-1.5 text-[11.5px] text-[var(--bh-muted)]">
            <span className="truncate">{replyToLabel}</span>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="shrink-0 cursor-pointer text-[11.5px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                {cancelLabel}
              </button>
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          rows={2}
          maxLength={maxLength + 100}
          disabled={submitting}
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-h-[60px] w-full resize-none bg-transparent px-3 pt-2.5 pb-1.5 text-[13.5px] leading-relaxed text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:outline-none disabled:opacity-60"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bh-line)]/70 px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Avatar
              className="mr-0.5 size-[18px] shrink-0 rounded-full border border-[var(--bh-line)]"
              size="sm"
            >
              <Avatar.Image alt={displayName} src={user.image || undefined} />
              <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[9px] font-medium text-[var(--bh-ink)]">
                {initials}
              </Avatar.Fallback>
            </Avatar>
            <span className="truncate text-[11.5px] leading-none text-[var(--bh-muted)]">
              {displayName}
            </span>
            {isAdmin && <AuthorBadge label={t("author_badge")} />}
            {showCounter && (
              <span
                className={`font-mono text-[10.5px] tabular-nums ${
                  isOverLimit ? "text-danger" : "text-[var(--bh-muted)]"
                }`}
              >
                {charCount}/{maxLength}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="hidden font-mono text-[10px] text-[var(--bh-muted)]/70 sm:inline"
            >
              {isMac ? "⌘↵" : "Ctrl↵"}
            </span>
            {onCancel && !replyToLabel && cancelLabel && (
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                {cancelLabel}
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex h-[26px] cursor-pointer items-center justify-center rounded-md bg-[var(--bh-signal)] px-2.5 text-[11.5px] font-medium text-[var(--bh-bg)] transition-opacity hover:opacity-88 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? submittingLabel : submitLabel}
            </button>
          </div>
        </div>
      </div>

      {isOverLimit && !error && (
        <p role="alert" className="text-xs text-danger">
          {t("too_long", { max: maxLength })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

type NowCommentItemViewProps = {
  comment: CommentItemDTO;
  rootId: string;
  isReply?: boolean;
  canReply: boolean;
  isReplyingToThis: boolean;
  locale: string;
  onToggleReply: (target: ReplyTarget) => void;
  onRequestDelete: (comment: CommentItemDTO) => void;
};

function NowCommentItemView({
  comment,
  rootId,
  isReply = false,
  canReply,
  isReplyingToThis,
  locale,
  onToggleReply,
  onRequestDelete,
}: NowCommentItemViewProps) {
  const t = useTranslations("home.blog.comments");

  if (comment.isDeleted) {
    return (
      <p className="py-0.5 text-[12.5px] italic text-[var(--bh-muted)]">
        {t("deleted_placeholder")}
      </p>
    );
  }

  const authorName = comment.author?.name || t("anonymous");
  const initials = getAvatarInitials(authorName);
  const { display: timeDisplay, title: timeTitle } = formatCommentTimestamp(
    comment.createdAt,
    locale,
    t("just_now"),
  );

  return (
    <article className="flex gap-2.5">
      <Avatar
        className={`mt-0.5 shrink-0 rounded-full border border-[var(--bh-line)] ${
          isReply ? "size-5" : "size-6"
        }`}
        size="sm"
      >
        <Avatar.Image alt={authorName} src={comment.author?.image || undefined} />
        <Avatar.Fallback
          className={`bg-[var(--bh-subtle)] font-medium text-[var(--bh-ink)] ${
            isReply ? "text-[9px]" : "text-[10px]"
          }`}
        >
          {initials}
        </Avatar.Fallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="truncate text-[13px] leading-snug font-medium text-[var(--bh-ink)]">
            {authorName}
          </span>
          {comment.author?.isAdmin && <AuthorBadge label={t("author_badge")} />}
          <span aria-hidden="true" className="text-[11px] text-[var(--bh-muted)]/60">
            ·
          </span>
          <Tooltip content={timeTitle}>
            <time
              dateTime={comment.createdAt}
              className="text-[11.5px] tabular-nums text-[var(--bh-muted)]"
            >
              {timeDisplay}
            </time>
          </Tooltip>
        </header>

        <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-[1.7] text-[var(--bh-ink-2)]">
          {comment.replyTo && (
            <span className="mr-1.5 font-medium text-[var(--bh-muted)]">
              @{comment.replyTo.authorName}
            </span>
          )}
          {comment.content}
        </p>

        {(canReply || comment.canDelete) && (
          <div className="mt-1 flex items-center gap-3 text-[11.5px] text-[var(--bh-muted)]">
            {canReply && (
              <button
                type="button"
                aria-expanded={isReplyingToThis}
                onClick={() =>
                  onToggleReply({
                    rootId,
                    targetId: comment.id,
                    targetName: authorName,
                  })
                }
                className={`inline-flex cursor-pointer items-center gap-1 transition-colors focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                  isReplyingToThis
                    ? "font-medium text-[var(--bh-ink)]"
                    : "hover:text-[var(--bh-ink)]"
                }`}
              >
                <TablerCornerDownRight aria-hidden="true" className="size-3 shrink-0" />
                <span>{t("reply")}</span>
              </button>
            )}

            {comment.canDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(comment)}
                className="inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-danger focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                <TablerTrash aria-hidden="true" className="size-3 shrink-0" />
                <span>{t("delete")}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function insertCommentIntoTree(
  current: NowEntryCommentsResponse,
  created: CreateCommentResponse,
): NowEntryCommentsResponse {
  const newComment = created.comment;
  if (!newComment.parentId) {
    return {
      ...current,
      totalCount: created.totalCount,
      comments: [newComment, ...current.comments],
    };
  }

  return {
    ...current,
    totalCount: created.totalCount,
    comments: current.comments.map((root) =>
      root.id === newComment.parentId ? { ...root, replies: [...root.replies, newComment] } : root,
    ),
  };
}

function applyDeleteToTree(
  current: NowEntryCommentsResponse,
  result: DeleteCommentResponse,
): NowEntryCommentsResponse {
  const { deletedId, tombstoned, totalCount } = result;

  const nextComments = current.comments.flatMap((root) => {
    if (root.id === deletedId) {
      if (tombstoned) {
        return [
          {
            ...root,
            isDeleted: true,
            content: "",
            author: null,
            canDelete: false,
          },
        ];
      }
      return [];
    }

    if (root.replies.some((reply) => reply.id === deletedId)) {
      const nextReplies = root.replies.filter((reply) => reply.id !== deletedId);
      if (root.isDeleted && nextReplies.length === 0) {
        return [];
      }
      return [{ ...root, replies: nextReplies }];
    }

    return [root];
  });

  return {
    ...current,
    totalCount,
    comments: nextComments,
  };
}

export function NowEntryEngagement({
  entryId,
  initial,
}: {
  entryId: string;
  initial?: NowEntryEngagementSummaryDTO;
}) {
  const tNow = useTranslations("now.engagement");
  const tReactions = useTranslations("home.blog.reactions");
  const tComments = useTranslations("home.blog.comments");
  const locale = useLocale();
  const pathname = usePathname();
  const { user, isAdmin, isLoading: authLoading, mutate: mutateSession } = useAuthSession();
  const batchContext = useContext(NowEngagementContext);

  const resolvedSummary = useMemo<NowEntryEngagementSummaryDTO>(
    () => batchContext.entries[entryId] ?? initial ?? createEmptyEngagementSummary(entryId),
    [batchContext.entries, entryId, initial],
  );

  const panelId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inFlightReactionsRef = useRef<Set<ReactionType>>(new Set());
  const feedbackTimerRef = useRef<number | null>(null);
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const prevAuthRevisionRef = useRef<number>(batchContext.authRevision);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPlacement, setPickerPlacement] = useState<"top" | "bottom">("top");
  const [pulseState, setPulseState] = useState<{ type: ReactionType; seq: number } | null>(null);
  const [reactionFeedback, setReactionFeedback] = useState<string | null>(null);
  const [showReactionAuthNudge, setShowReactionAuthNudge] = useState(false);
  const [srAnnouncement, setSrAnnouncement] = useState("");

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentCountOverride, setCommentCountOverride] = useState<number | null>(null);
  const [isMac, setIsMac] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommentItemDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fallbackReactions = useMemo<NowEntryReactionsResponse>(
    () => ({
      entryId,
      reactions: REACTION_TYPES.map((type) => {
        const match = resolvedSummary.reactions.find((item) => item.type === type);
        return match ?? { type, count: 0, reacted: false };
      }),
      totalCount: resolvedSummary.totalReactions,
      requiresAuth: false,
    }),
    [entryId, resolvedSummary.reactions, resolvedSummary.totalReactions],
  );

  const reactionKey = nowEngagementKeys.reactions(entryId);
  const { data: reactionData, mutate: mutateReactions } = useSWR<NowEntryReactionsResponse>(
    reactionKey,
    fetchJson,
    {
      fallbackData: fallbackReactions,
      revalidateOnMount: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    },
  );

  // Lazy-fetch comments strictly after the user expands this entry's comment panel.
  const commentsKey = commentsOpen ? nowEngagementKeys.comments(entryId) : null;
  const {
    data: commentsData,
    error: commentsError,
    isLoading: commentsLoading,
    mutate: mutateComments,
  } = useSWR<NowEntryCommentsResponse>(commentsKey, fetchJson, {
    revalidateOnFocus: false,
  });

  useEffect(() => {
    if (commentsData && typeof commentsData.totalCount === "number") {
      setCommentCountOverride(commentsData.totalCount);
    }
  }, [commentsData]);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  }, []);

  // When rendered inside NowEngagementProvider, clear local per-entry reaction overrides on
  // auth changes so the single revalidated batch supplies fresh viewer state without N requests.
  useEffect(() => {
    if (!batchContext.hasProvider) return;
    if (prevAuthRevisionRef.current !== batchContext.authRevision) {
      prevAuthRevisionRef.current = batchContext.authRevision;
      void mutateReactions(undefined, { revalidate: false });
      if (!commentsOpen) {
        setCommentCountOverride(null);
      }
    }
  }, [batchContext.authRevision, batchContext.hasProvider, commentsOpen, mutateReactions]);

  // Revalidate viewer-specific capabilities (reacted / canDelete) when auth identity switches in-place.
  useEffect(() => {
    if (authLoading) return;
    const currentId = user?.id ?? null;
    if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== currentId) {
      if (!batchContext.hasProvider) {
        void mutateReactions();
      }
      if (commentsOpen) {
        void mutateComments();
      }
    }
    prevUserIdRef.current = currentId;
    if (user) {
      setShowReactionAuthNudge(false);
    } else {
      setReplyTarget(null);
    }
  }, [authLoading, batchContext.hasProvider, commentsOpen, mutateComments, mutateReactions, user]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // Lightweight non-modal picker dismissal on outside pointerdown or Escape (zero scroll lock).
  useEffect(() => {
    if (!pickerOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPickerOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pickerOpen]);

  const showTransientFeedback = useCallback((message: string) => {
    setReactionFeedback(message);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setReactionFeedback(null);
      feedbackTimerRef.current = null;
    }, 4000);
  }, []);

  const currentReactions = reactionData ?? fallbackReactions;
  const orderedReactions = useMemo<ReactionItemDTO[]>(
    () =>
      REACTION_TYPES.map((type) => {
        const match = currentReactions.reactions.find((item) => item.type === type);
        return match ?? { type, count: 0, reacted: false };
      }),
    [currentReactions.reactions],
  );
  const visibleReactions = useMemo(
    () => orderedReactions.filter((item) => item.count > 0),
    [orderedReactions],
  );

  const handleTogglePicker = () => {
    setPickerOpen((prev) => {
      if (!prev) {
        const rect = triggerRef.current?.getBoundingClientRect();
        setPickerPlacement(rect && rect.top < 110 ? "bottom" : "top");
      }
      return !prev;
    });
  };

  const handleToggleReaction = useCallback(
    async (type: ReactionType, fromPicker = false) => {
      if (fromPicker) {
        setPickerOpen(false);
      }
      if (inFlightReactionsRef.current.has(type)) return;

      if (currentReactions.requiresAuth && !user) {
        setShowReactionAuthNudge(true);
        return;
      }

      const existing = orderedReactions.find((item) => item.type === type);
      const willActivate = !(existing?.reacted ?? false);
      const label = tReactions(type);

      if (willActivate) {
        setPulseState((prev) => ({ type, seq: (prev?.seq ?? 0) + 1 }));
      }
      setReactionFeedback(null);
      setSrAnnouncement(
        willActivate ? tReactions("reacted_sr", { label }) : tReactions("unreacted_sr", { label }),
      );

      inFlightReactionsRef.current.add(type);
      try {
        await mutateReactions(
          async () => {
            const payload: ToggleReactionRequest = { type };
            const response = await fetch(reactionKey, {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify(payload),
            });

            if (!response.ok) {
              let errorCode: string | undefined;
              try {
                const body = (await response.json()) as Partial<EngagementErrorResponse>;
                errorCode = body.error?.code;
              } catch {
                // Ignore non-JSON error payloads
              }

              if (response.status === 401 || errorCode === "UNAUTHORIZED") {
                setShowReactionAuthNudge(true);
                throw new Error("UNAUTHORIZED");
              }
              if (response.status === 429 || errorCode === "RATE_LIMITED") {
                showTransientFeedback(tReactions("rate_limited"));
                throw new Error("RATE_LIMITED");
              }
              showTransientFeedback(tReactions("error"));
              throw new Error(errorCode ?? "REACTION_FAILED");
            }

            const result = (await response.json()) as ToggleNowReactionResponse;
            return {
              entryId: result.entryId,
              reactions: result.reactions,
              totalCount: result.totalCount,
              requiresAuth: currentReactions.requiresAuth,
            };
          },
          {
            optimisticData: (prev) => applyOptimisticToggle(prev ?? fallbackReactions, type),
            rollbackOnError: true,
            revalidate: false,
          },
        );
      } catch {
        // Optimistic state rolled back cleanly by SWR.
      } finally {
        inFlightReactionsRef.current.delete(type);
      }
    },
    [
      currentReactions.requiresAuth,
      fallbackReactions,
      mutateReactions,
      orderedReactions,
      reactionKey,
      showTransientFeedback,
      tReactions,
      user,
    ],
  );

  const maxLength = commentsData?.maxLength ?? COMMENT_MAX_LENGTH;
  const comments = commentsData?.comments ?? [];

  const mapSubmitError = useCallback(
    (status: number, body?: Partial<EngagementErrorResponse>): string => {
      const code = body?.error?.code;
      if (status === 401 || code === "UNAUTHORIZED") {
        void mutateSession();
        return tComments("error_unauthorized");
      }
      if (status === 429 || code === "RATE_LIMITED") {
        const seconds = body?.error?.retryAfterSeconds ?? 10;
        return tComments("error_rate_limited", { seconds });
      }
      if (status === 409 || code === "DUPLICATE_COMMENT") {
        return tComments("error_duplicate");
      }
      if (code === "CONTENT_TOO_LONG") {
        return tComments("too_long", { max: maxLength });
      }
      return tComments("error_submit");
    },
    [maxLength, mutateSession, tComments],
  );

  const submitComment = useCallback(
    async (content: string, parentId?: string | null): Promise<string | null> => {
      try {
        const payload: CreateCommentRequest = parentId ? { content, parentId } : { content };
        const response = await fetch(nowEngagementKeys.comments(entryId), {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          let body: Partial<EngagementErrorResponse> | undefined;
          try {
            body = (await response.json()) as Partial<EngagementErrorResponse>;
          } catch {
            // Ignore non-JSON error payloads
          }
          return mapSubmitError(response.status, body);
        }

        const created = (await response.json()) as CreateCommentResponse;
        setCommentCountOverride(created.totalCount);
        await mutateComments(
          (current) =>
            current
              ? insertCommentIntoTree(current, created)
              : {
                  entryId,
                  totalCount: created.totalCount,
                  comments: [created.comment],
                  maxLength,
                },
          { revalidate: true },
        );
        if (parentId) {
          setReplyTarget(null);
        }
        return null;
      } catch {
        return tComments("error_submit");
      }
    },
    [entryId, mapSubmitError, maxLength, mutateComments, tComments],
  );

  const handleToggleReply = useCallback((target: ReplyTarget) => {
    setReplyTarget((prev) => (prev?.targetId === target.targetId ? null : target));
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(nowEngagementKeys.comment(entryId, deleteTarget.id), {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        if (response.status === 401) {
          void mutateSession();
          setDeleteError(tComments("error_unauthorized"));
        } else {
          setDeleteError(tComments("error_delete"));
        }
        return;
      }

      const result = (await response.json()) as DeleteCommentResponse;
      setCommentCountOverride(result.totalCount);
      if (replyTarget?.targetId === deleteTarget.id || replyTarget?.rootId === deleteTarget.id) {
        setReplyTarget(null);
      }
      await mutateComments((current) => (current ? applyDeleteToTree(current, result) : current), {
        revalidate: true,
      });
      setDeleteTarget(null);
    } catch {
      setDeleteError(tComments("error_delete"));
    } finally {
      setDeleting(false);
    }
  };

  const commentCount = commentCountOverride ?? resolvedSummary.commentCount;
  const commentToggleLabel =
    commentCount > 0 ? tNow("comments_count", { count: commentCount }) : tNow("no_comments");

  return (
    <MotionConfig reducedMotion="user">
      <div className="mt-0.5" aria-label={tNow("bar_label")}>
        {/* Compact GitHub-style reactions + default-collapsed comments bar */}
        <div className="-ml-1.5 flex flex-wrap items-center gap-y-1">
          {/* Add-reaction trigger + lightweight anchored non-modal popover */}
          <div ref={pickerRef} className="relative shrink-0">
            <Tooltip content={tNow("add_reaction")} isDisabled={pickerOpen}>
              <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={pickerOpen}
                aria-label={tNow("add_reaction")}
                onClick={handleTogglePicker}
                className={`inline-flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors select-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                  pickerOpen
                    ? "bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                    : "bg-transparent text-[var(--bh-muted)] hover:bg-[var(--bh-subtle)]/80 hover:text-[var(--bh-ink)]"
                }`}
              >
                <MoodPlusIcon className="size-[14.5px]" />
              </button>
            </Tooltip>

            <AnimatePresence>
              {pickerOpen && (
                <motion.div
                  role="menu"
                  aria-label={tNow("picker_label")}
                  initial={{
                    opacity: 0,
                    scale: 0.96,
                    y: pickerPlacement === "top" ? 4 : -4,
                  }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{
                    opacity: 0,
                    scale: 0.96,
                    y: pickerPlacement === "top" ? 4 : -4,
                  }}
                  transition={{ duration: 0.14, ease: EASE_OUT }}
                  className={`absolute left-0 z-30 flex max-w-[calc(100vw-3rem)] items-center gap-0.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-surface)] p-1 shadow-md ${
                    pickerPlacement === "top" ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"
                  }`}
                >
                  {orderedReactions.map((item) => {
                    const label = tReactions(item.type);
                    const hint = item.type === "qsl" ? tReactions("qsl_hint") : label;

                    return (
                      <Tooltip key={item.type} content={hint} isDisabled={item.type !== "qsl"}>
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={item.reacted}
                          aria-label={
                            item.count > 0
                              ? tReactions("pill_aria_count", { label, count: item.count })
                              : label
                          }
                          onClick={() => void handleToggleReaction(item.type, true)}
                          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] whitespace-nowrap transition-colors select-none focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-[var(--bh-ink)] ${
                            item.reacted
                              ? "bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)] ring-1 ring-inset ring-[var(--bh-ink)]/25"
                              : "text-[var(--bh-item)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-item-hover)]"
                          }`}
                        >
                          <ReactionGlyph
                            type={item.type}
                            filled={item.reacted}
                            className="size-[14px] shrink-0"
                          />
                          <span>{label}</span>
                        </button>
                      </Tooltip>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Active (count > 0) reaction chips with smooth horizontal width enter/exit */}
          <div
            role="group"
            aria-label={tNow("reactions_label")}
            aria-hidden={visibleReactions.length === 0 || undefined}
            className="flex flex-wrap items-center gap-y-1"
          >
            <AnimatePresence initial={false}>
              {visibleReactions.map((item) => {
                const label = tReactions(item.type);
                const isPulsing = pulseState?.type === item.type;
                const ariaLabel = tReactions("pill_aria_count", {
                  label,
                  count: item.count,
                });
                const tooltip =
                  item.type === "qsl"
                    ? `${label} · ${tReactions("qsl_hint")}`
                    : `${label} · ${item.count}`;

                return (
                  <motion.span
                    key={item.type}
                    initial={{ width: 0, opacity: 0, scale: 0.88, overflow: "hidden" }}
                    animate={{
                      width: "auto",
                      opacity: 1,
                      scale: 1,
                      transitionEnd: { overflow: "visible" },
                    }}
                    exit={{ width: 0, opacity: 0, scale: 0.88, overflow: "hidden" }}
                    transition={{
                      width: { duration: 0.24, ease: EASE_OUT },
                      opacity: { duration: 0.18, ease: EASE_OUT },
                      scale: { duration: 0.22, ease: EASE_OUT },
                    }}
                    style={{ transformOrigin: "left center" }}
                    className="-my-1 inline-flex shrink-0 items-center py-1"
                  >
                    <span className="inline-flex shrink-0 items-center pl-1">
                      <Tooltip content={tooltip}>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={{ duration: 0.12 }}
                          aria-pressed={item.reacted}
                          aria-label={ariaLabel}
                          onClick={() => void handleToggleReaction(item.type)}
                          className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] whitespace-nowrap transition-colors select-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                            item.reacted
                              ? "bg-transparent font-medium text-[var(--bh-ink)] hover:bg-[var(--bh-subtle)]/80"
                              : "bg-transparent text-[var(--bh-muted)] hover:bg-[var(--bh-subtle)]/80 hover:text-[var(--bh-ink)]"
                          }`}
                        >
                          {isPulsing && pulseState && (
                            <motion.span
                              key={`pulse-${pulseState.seq}`}
                              aria-hidden="true"
                              initial={{ opacity: 0.55, scale: 0.98 }}
                              animate={{ opacity: 0, scale: 1.16 }}
                              transition={{ duration: 0.36, ease: EASE_OUT }}
                              className="pointer-events-none absolute -inset-px rounded-full border border-[var(--bh-ink)]/35"
                            />
                          )}
                          <motion.span
                            key={isPulsing ? `icon-${pulseState?.seq}` : "icon-idle"}
                            initial={false}
                            animate={isPulsing ? { scale: [1, 1.24, 1] } : { scale: 1 }}
                            transition={{ type: "spring", stiffness: 520, damping: 24 }}
                            className="inline-flex shrink-0"
                          >
                            <ReactionGlyph type={item.type} filled={item.reacted} />
                          </motion.span>
                          <span className="inline-flex h-[1.1em] items-center overflow-hidden font-mono text-[11px] leading-none tabular-nums">
                            <AnimatePresence mode="popLayout" initial={false}>
                              <motion.span
                                key={item.count}
                                initial={{ y: item.reacted ? 5 : -5, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                exit={{ y: item.reacted ? -5 : 5, opacity: 0 }}
                                transition={{ duration: 0.16, ease: EASE_OUT }}
                              >
                                {item.count}
                              </motion.span>
                            </AnimatePresence>
                          </span>
                        </motion.button>
                      </Tooltip>
                    </span>
                  </motion.span>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Subtle divider between reactions and comment toggle */}
          <span aria-hidden="true" className="mx-1.5 h-3 w-px shrink-0 bg-[var(--bh-line)]" />

          {/* Default-collapsed comment toggle button */}
          <Tooltip content={commentsOpen ? tNow("collapse_comments") : tNow("expand_comments")}>
            <button
              type="button"
              aria-expanded={commentsOpen}
              aria-controls={panelId}
              onClick={() => setCommentsOpen((prev) => !prev)}
              className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] whitespace-nowrap transition-colors select-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                commentsOpen
                  ? "bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                  : "text-[var(--bh-muted)] hover:bg-[var(--bh-subtle)]/80 hover:text-[var(--bh-ink)]"
              }`}
            >
              <TablerMessageCircle aria-hidden="true" className="size-[13.5px] shrink-0" />
              <span className="inline-flex h-[1.2em] items-center overflow-hidden tabular-nums">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={commentToggleLabel}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: EASE_OUT }}
                    className="inline-block whitespace-nowrap"
                  >
                    {commentToggleLabel}
                  </motion.span>
                </AnimatePresence>
              </span>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`size-3 shrink-0 opacity-65 transition-transform duration-150 ${
                  commentsOpen ? "rotate-180" : ""
                }`}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </Tooltip>
        </div>

        {/* Reaction sign-in nudge (only if backend ever enforces auth) */}
        {showReactionAuthNudge && !user && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/50 px-3.5 py-2">
            <p className="text-xs text-[var(--bh-ink-2)]">{tReactions("sign_in_prompt")}</p>
            <UniiemSignInButton size="sm" redirectTo={`${pathname}#now-${entryId}`} />
          </div>
        )}

        {reactionFeedback && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {reactionFeedback}
          </p>
        )}

        <span role="status" aria-live="polite" className="sr-only">
          {srAnnouncement}
        </span>

        {/* Collapsible 2-level comments panel (lazily fetched on expand) */}
        <AnimatePresence initial={false}>
          {commentsOpen && (
            <motion.div
              id={panelId}
              role="region"
              aria-label={tNow("comments_panel_label")}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <div className="mt-3 ml-[7.5px] space-y-4 border-l border-[var(--bh-line)] pl-3.5 sm:pl-4">
                {/* Composer or Uniiem ID Sign-in CTA */}
                {authLoading ? (
                  <div
                    aria-hidden="true"
                    className="h-[54px] animate-pulse rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/40"
                  />
                ) : user ? (
                  <NowCommentComposer
                    user={user}
                    isAdmin={isAdmin}
                    maxLength={maxLength}
                    placeholder={tComments("placeholder")}
                    submitLabel={tComments("submit")}
                    submittingLabel={tComments("submitting")}
                    isMac={isMac}
                    onSubmit={(text) => submitComment(text)}
                  />
                ) : (
                  <div className="flex flex-col items-start justify-between gap-2.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/45 px-3.5 py-2.5 sm:flex-row sm:items-center">
                    <p className="text-[12.5px] leading-relaxed text-[var(--bh-ink-2)]">
                      {tComments("sign_in_prompt")}
                    </p>
                    <UniiemSignInButton
                      size="sm"
                      redirectTo={`${pathname}#now-${entryId}`}
                      className="shrink-0"
                    />
                  </div>
                )}

                {/* Comment list states */}
                {commentsLoading && !commentsData ? (
                  <NowCommentsSkeleton />
                ) : commentsError ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--bh-line)] px-3.5 py-2.5 text-xs text-[var(--bh-muted)]">
                    <span>{tComments("error_load")}</span>
                    <button
                      type="button"
                      onClick={() => void mutateComments()}
                      className="cursor-pointer font-medium text-[var(--bh-ink)] underline decoration-[var(--bh-line-strong)] underline-offset-4 transition-colors hover:decoration-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
                    >
                      {tComments("retry")}
                    </button>
                  </div>
                ) : comments.length === 0 ? (
                  <p className="py-1 text-[12.5px] text-[var(--bh-muted)]">{tComments("empty")}</p>
                ) : (
                  <ol className="divide-y divide-[var(--bh-line)]/65">
                    {comments.map((root) => {
                      const isThreadReplyOpen = Boolean(user && replyTarget?.rootId === root.id);
                      const showReplyRail = root.replies.length > 0 || isThreadReplyOpen;

                      return (
                        <li key={root.id} className="py-3.5 first:pt-0.5 last:pb-0.5">
                          <NowCommentItemView
                            comment={root}
                            rootId={root.id}
                            canReply={Boolean(user)}
                            isReplyingToThis={replyTarget?.targetId === root.id}
                            locale={locale}
                            onToggleReply={handleToggleReply}
                            onRequestDelete={(item) => {
                              setDeleteError(null);
                              setDeleteTarget(item);
                            }}
                          />

                          {showReplyRail && (
                            <div className="mt-3 ml-3 border-l border-[var(--bh-line)] pl-3.5 sm:pl-4">
                              {root.replies.length > 0 && (
                                <ol className="space-y-3">
                                  {root.replies.map((reply) => (
                                    <li key={reply.id}>
                                      <NowCommentItemView
                                        comment={reply}
                                        rootId={root.id}
                                        isReply
                                        canReply={Boolean(user)}
                                        isReplyingToThis={replyTarget?.targetId === reply.id}
                                        locale={locale}
                                        onToggleReply={handleToggleReply}
                                        onRequestDelete={(item) => {
                                          setDeleteError(null);
                                          setDeleteTarget(item);
                                        }}
                                      />
                                    </li>
                                  ))}
                                </ol>
                              )}

                              <AnimatePresence initial={false}>
                                {isThreadReplyOpen && user && replyTarget && (
                                  <motion.div
                                    key={replyTarget.targetId}
                                    initial={{ opacity: 0, y: -4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -4 }}
                                    transition={{ duration: 0.16, ease: EASE_OUT }}
                                    className={root.replies.length > 0 ? "mt-3" : ""}
                                  >
                                    <NowCommentComposer
                                      user={user}
                                      isAdmin={isAdmin}
                                      maxLength={maxLength}
                                      placeholder={tComments("reply_placeholder", {
                                        name: replyTarget.targetName,
                                      })}
                                      submitLabel={tComments("reply")}
                                      submittingLabel={tComments("submitting")}
                                      cancelLabel={tComments("cancel")}
                                      replyToLabel={tComments("reply_to", {
                                        name: replyTarget.targetName,
                                      })}
                                      autoFocus
                                      isMac={isMac}
                                      onCancel={() => setReplyTarget(null)}
                                      onSubmit={(text) => submitComment(text, replyTarget.targetId)}
                                    />
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Delete Comment Confirmation AlertDialog */}
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen={Boolean(deleteTarget)}
            isDismissable={!deleting}
            onOpenChange={(open) => {
              if (!open && !deleting) {
                setDeleteTarget(null);
                setDeleteError(null);
              }
            }}
          >
            <AlertDialog.Container placement="center">
              <AlertDialog.Dialog className="border border-[var(--bh-line)] bg-[var(--bh-surface)] font-sans sm:max-w-sm">
                <AlertDialog.Header>
                  <AlertDialog.Heading className="text-[15px] font-semibold text-[var(--bh-ink)]">
                    {tComments("delete_title")}
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="space-y-2">
                  <p className="text-sm leading-relaxed text-[var(--bh-ink-2)]">
                    {tComments("delete_confirm")}
                  </p>
                  {deleteError && (
                    <p role="alert" className="text-xs text-danger">
                      {deleteError}
                    </p>
                  )}
                </AlertDialog.Body>
                <AlertDialog.Footer className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    isDisabled={deleting}
                    onPress={() => {
                      setDeleteTarget(null);
                      setDeleteError(null);
                    }}
                  >
                    {tComments("delete_cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    isPending={deleting}
                    onPress={() => void handleConfirmDelete()}
                  >
                    {tComments("delete_action")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      </div>
    </MotionConfig>
  );
}
