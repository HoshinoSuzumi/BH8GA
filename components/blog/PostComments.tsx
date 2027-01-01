"use client";

import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertDialog, Avatar, Button } from "@heroui/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import useSWR from "swr";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { getAvatarInitials, UniiemSignInButton } from "@/components/auth-components";
import TablerCornerDownRight from "@/components/Icons/TablerCornerDownRight";
import TablerTrash from "@/components/Icons/TablerTrash";
import { Tooltip } from "@/components/Tooltip";
import {
  COMMENT_MAX_LENGTH,
  engagementKeys,
  type CommentItemDTO,
  type CreateCommentRequest,
  type CreateCommentResponse,
  type DeleteCommentResponse,
  type EngagementErrorResponse,
  type PostCommentsResponse,
} from "@/lib/engagement-types";
import { formatPostDate } from "@/lib/formatDate";
import { useAuthSession, type ClientAuthUser } from "@/lib/use-auth-session";
import { usePathname } from "@/navigation";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

type ReplyTarget = {
  rootId: string;
  targetId: string;
  targetName: string;
};

async function fetchComments(url: string): Promise<PostCommentsResponse> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to load comments (${response.status})`);
  }
  return response.json();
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
    <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 font-sans text-[11px] leading-none font-medium text-[var(--bh-ink-2)] select-none">
      {label}
    </span>
  );
}

function CommentsSkeleton() {
  return (
    <div aria-hidden="true" className="mt-6 space-y-6">
      {[0, 1].map((idx) => (
        <div key={idx} className="flex gap-3">
          <div className="size-7 shrink-0 animate-pulse rounded-full bg-[var(--bh-subtle)]" />
          <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
            <div className="flex items-center gap-2">
              <div className="h-3.5 w-24 animate-pulse rounded bg-[var(--bh-subtle)]" />
              <div className="h-3 w-14 animate-pulse rounded bg-[var(--bh-subtle)]/70" />
            </div>
            <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bh-subtle)]/80" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-[var(--bh-subtle)]/65" />
          </div>
        </div>
      ))}
    </div>
  );
}

type CommentComposerProps = {
  user: ClientAuthUser;
  isAdmin: boolean;
  maxLength: number;
  placeholder: string;
  submitLabel: string;
  submittingLabel: string;
  cancelLabel?: string;
  replyToLabel?: string;
  autoFocus?: boolean;
  compact?: boolean;
  isMac: boolean;
  onCancel?: () => void;
  onSubmit: (content: string) => Promise<string | null>;
};

function CommentComposer({
  user,
  isAdmin,
  maxLength,
  placeholder,
  submitLabel,
  submittingLabel,
  cancelLabel,
  replyToLabel,
  autoFocus = false,
  compact = false,
  isMac,
  onCancel,
  onSubmit,
}: CommentComposerProps) {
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
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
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
    <form onSubmit={handleFormSubmit} className="space-y-2">
      <div className="rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] transition-colors focus-within:border-[var(--bh-line-strong)]">
        {replyToLabel && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--bh-line)]/70 px-3.5 py-1.5 text-xs text-[var(--bh-muted)]">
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
          rows={compact ? 2 : 3}
          maxLength={maxLength + 100}
          disabled={submitting}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-[14px] leading-relaxed text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:outline-none disabled:opacity-60 ${
            compact ? "min-h-[68px]" : "min-h-[88px]"
          }`}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bh-line)]/70 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Avatar
              className="mr-0.5 size-5 shrink-0 rounded-full border border-[var(--bh-line)]"
              size="sm"
            >
              <Avatar.Image alt={displayName} src={user.image || undefined} />
              <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[9.5px] font-medium text-[var(--bh-ink)]">
                {initials}
              </Avatar.Fallback>
            </Avatar>
            <span className="truncate text-xs leading-none text-[var(--bh-muted)]">
              {displayName}
            </span>
            {isAdmin && <AuthorBadge label={t("author_badge")} />}
            {showCounter && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isOverLimit ? "text-danger" : "text-[var(--bh-muted)]"
                }`}
              >
                {charCount}/{maxLength}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="hidden font-mono text-[10.5px] text-[var(--bh-muted)]/70 sm:inline"
            >
              {isMac ? "⌘↵" : "Ctrl↵"}
            </span>
            {onCancel && !replyToLabel && cancelLabel && (
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="cursor-pointer rounded-md px-2 py-1 text-xs text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                {cancelLabel}
              </button>
            )}
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md bg-[var(--bh-signal)] px-3 text-xs font-medium text-[var(--bh-bg)] transition-opacity hover:opacity-88 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] disabled:cursor-not-allowed disabled:opacity-40"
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

type CommentItemViewProps = {
  comment: CommentItemDTO;
  rootId: string;
  isReply?: boolean;
  canReply: boolean;
  isReplyingToThis: boolean;
  locale: string;
  onToggleReply: (target: ReplyTarget) => void;
  onRequestDelete: (comment: CommentItemDTO) => void;
};

function CommentItemView({
  comment,
  rootId,
  isReply = false,
  canReply,
  isReplyingToThis,
  locale,
  onToggleReply,
  onRequestDelete,
}: CommentItemViewProps) {
  const t = useTranslations("home.blog.comments");

  if (comment.isDeleted) {
    return (
      <p className="py-1 text-[13px] italic text-[var(--bh-muted)]">{t("deleted_placeholder")}</p>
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
    <article className="flex gap-3">
      <Avatar
        className={`mt-0.5 shrink-0 rounded-full border border-[var(--bh-line)] ${
          isReply ? "size-6" : "size-7"
        }`}
        size="sm"
      >
        <Avatar.Image alt={authorName} src={comment.author?.image || undefined} />
        <Avatar.Fallback
          className={`bg-[var(--bh-subtle)] font-medium text-[var(--bh-ink)] ${
            isReply ? "text-[10px]" : "text-[11px]"
          }`}
        >
          {initials}
        </Avatar.Fallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="truncate text-[13.5px] leading-snug font-medium text-[var(--bh-ink)]">
            {authorName}
          </span>
          {comment.author?.isAdmin && <AuthorBadge label={t("author_badge")} />}
          <span aria-hidden="true" className="text-xs text-[var(--bh-muted)]/60">
            ·
          </span>
          <Tooltip content={timeTitle}>
            <time
              dateTime={comment.createdAt}
              className="text-xs tabular-nums text-[var(--bh-muted)]"
            >
              {timeDisplay}
            </time>
          </Tooltip>
        </header>

        <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-[1.75] text-[var(--bh-ink-2)]">
          {comment.replyTo && (
            <span className="mr-1.5 font-medium text-[var(--bh-muted)]">
              @{comment.replyTo.authorName}
            </span>
          )}
          {comment.content}
        </p>

        {(canReply || comment.canDelete) && (
          <div className="mt-1.5 flex items-center gap-3.5 text-xs text-[var(--bh-muted)]">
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
                <TablerCornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
                <span>{t("reply")}</span>
              </button>
            )}

            {comment.canDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(comment)}
                className="inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-danger focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                <TablerTrash aria-hidden="true" className="size-3.5 shrink-0" />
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
  current: PostCommentsResponse,
  created: CreateCommentResponse,
): PostCommentsResponse {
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
  current: PostCommentsResponse,
  result: DeleteCommentResponse,
): PostCommentsResponse {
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

export function PostComments({
  slug,
  withTopDivider = false,
}: {
  slug: string;
  withTopDivider?: boolean;
}) {
  const t = useTranslations("home.blog.comments");
  const locale = useLocale();
  const pathname = usePathname();
  const { user, isAdmin, isLoading: authLoading, mutate: mutateSession } = useAuthSession();

  const key = engagementKeys.comments(slug);
  const { data, error, isLoading, mutate } = useSWR<PostCommentsResponse>(key, fetchComments, {
    revalidateOnFocus: false,
  });

  const [isMac, setIsMac] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommentItemDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  }, []);

  useEffect(() => {
    if (!user) {
      setReplyTarget(null);
    }
  }, [user]);

  const maxLength = data?.maxLength ?? COMMENT_MAX_LENGTH;
  const comments = data?.comments ?? [];

  const mapSubmitError = useCallback(
    (status: number, body?: Partial<EngagementErrorResponse>): string => {
      const code = body?.error?.code;
      if (status === 401 || code === "UNAUTHORIZED") {
        void mutateSession();
        return t("error_unauthorized");
      }
      if (status === 429 || code === "RATE_LIMITED") {
        const seconds = body?.error?.retryAfterSeconds ?? 10;
        return t("error_rate_limited", { seconds });
      }
      if (status === 409 || code === "DUPLICATE_COMMENT") {
        return t("error_duplicate");
      }
      if (code === "CONTENT_TOO_LONG") {
        return t("too_long", { max: maxLength });
      }
      return t("error_submit");
    },
    [maxLength, mutateSession, t],
  );

  const submitComment = useCallback(
    async (content: string, parentId?: string | null): Promise<string | null> => {
      try {
        const payload: CreateCommentRequest = parentId ? { content, parentId } : { content };
        const response = await fetch(key, {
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
            // Ignore non-JSON error bodies
          }
          return mapSubmitError(response.status, body);
        }

        const created = (await response.json()) as CreateCommentResponse;
        await mutate(
          (current) =>
            current
              ? insertCommentIntoTree(current, created)
              : {
                  postSlug: slug,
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
        return t("error_submit");
      }
    },
    [key, mapSubmitError, maxLength, mutate, slug, t],
  );

  const handleToggleReply = useCallback((target: ReplyTarget) => {
    setReplyTarget((prev) => (prev?.targetId === target.targetId ? null : target));
  }, []);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(engagementKeys.comment(slug, deleteTarget.id), {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        if (response.status === 401) {
          void mutateSession();
          setDeleteError(t("error_unauthorized"));
        } else {
          setDeleteError(t("error_delete"));
        }
        return;
      }

      const result = (await response.json()) as DeleteCommentResponse;
      if (replyTarget?.targetId === deleteTarget.id || replyTarget?.rootId === deleteTarget.id) {
        setReplyTarget(null);
      }
      await mutate((current) => (current ? applyDeleteToTree(current, result) : current), {
        revalidate: true,
      });
      setDeleteTarget(null);
    } catch {
      setDeleteError(t("error_delete"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="comments"
        aria-labelledby="comments-heading"
        className={withTopDivider ? "mt-12 border-t border-[var(--bh-line)] pt-7" : "mt-9"}
      >
        <div className="mb-4">
          <h2
            id="comments-heading"
            className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--bh-ink)]"
          >
            {t("title")}
          </h2>
        </div>

        {/* Composer or Uniiem ID Sign-in CTA */}
        {authLoading ? (
          <div
            aria-hidden="true"
            className="h-[72px] animate-pulse rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/40"
          />
        ) : user ? (
          <CommentComposer
            user={user}
            isAdmin={isAdmin}
            maxLength={maxLength}
            placeholder={t("placeholder")}
            submitLabel={t("submit")}
            submittingLabel={t("submitting")}
            isMac={isMac}
            onSubmit={(text) => submitComment(text)}
          />
        ) : (
          <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/45 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <p className="text-[13.5px] leading-relaxed text-[var(--bh-ink-2)]">
              {t("sign_in_prompt")}
            </p>
            <UniiemSignInButton
              size="sm"
              redirectTo={`${pathname}#comments`}
              className="shrink-0"
            />
          </div>
        )}

        {/* Comment list states */}
        {isLoading && !data ? (
          <CommentsSkeleton />
        ) : error ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--bh-line)] px-4 py-3 text-xs text-[var(--bh-muted)]">
            <span>{t("error_load")}</span>
            <button
              type="button"
              onClick={() => void mutate()}
              className="cursor-pointer font-medium text-[var(--bh-ink)] underline decoration-[var(--bh-line-strong)] underline-offset-4 transition-colors hover:decoration-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
            >
              {t("retry")}
            </button>
          </div>
        ) : comments.length === 0 ? (
          <p className="py-7 text-[13px] text-[var(--bh-muted)]">{t("empty")}</p>
        ) : (
          <ol className="mt-6 divide-y divide-[var(--bh-line)]/70">
            {comments.map((root) => {
              const isThreadReplyOpen = Boolean(user && replyTarget?.rootId === root.id);
              const showReplyRail = root.replies.length > 0 || isThreadReplyOpen;

              return (
                <li key={root.id} className="py-5 first:pt-2 last:pb-1">
                  <CommentItemView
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
                    <div className="mt-3.5 ml-3.5 border-l border-[var(--bh-line)] pl-4 sm:ml-4 sm:pl-5">
                      {root.replies.length > 0 && (
                        <ol className="space-y-4">
                          {root.replies.map((reply) => (
                            <li key={reply.id}>
                              <CommentItemView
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
                            transition={{ duration: 0.18, ease: EASE_OUT }}
                            className={root.replies.length > 0 ? "mt-4" : ""}
                          >
                            <CommentComposer
                              user={user}
                              isAdmin={isAdmin}
                              maxLength={maxLength}
                              placeholder={t("reply_placeholder", {
                                name: replyTarget.targetName,
                              })}
                              submitLabel={t("reply")}
                              submittingLabel={t("submitting")}
                              cancelLabel={t("cancel")}
                              replyToLabel={t("reply_to", { name: replyTarget.targetName })}
                              autoFocus
                              compact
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
                    {t("delete_title")}
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="space-y-2">
                  <p className="text-sm leading-relaxed text-[var(--bh-ink-2)]">
                    {t("delete_confirm")}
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
                    {t("delete_cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    isPending={deleting}
                    onPress={() => void handleConfirmDelete()}
                  >
                    {t("delete_action")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      </section>
    </MotionConfig>
  );
}
