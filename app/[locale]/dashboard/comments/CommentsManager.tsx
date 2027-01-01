"use client";

import { useMemo, useState } from "react";
import { AlertDialog, Avatar, Button, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import useSWR from "swr";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { getAvatarInitials } from "@/components/auth-components";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerCornerDownRight from "@/components/Icons/TablerCornerDownRight";
import TablerEye from "@/components/Icons/TablerEye";
import TablerEyeOff from "@/components/Icons/TablerEyeOff";
import TablerHeart from "@/components/Icons/TablerHeart";
import TablerMessageCircle from "@/components/Icons/TablerMessageCircle";
import TablerReload from "@/components/Icons/TablerReload";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerX from "@/components/Icons/TablerX";
import type {
  AdminCommentItem,
  AdminCommentsOverview,
  AdminCommentStatus,
} from "@/lib/admin-community-store";
import { Link } from "@/navigation";
import {
  fetchAdminCommentsAction,
  hideCommentAction,
  permanentlyDeleteCommentAction,
  restoreCommentAction,
} from "./actions";

type StatusFilter = "all" | AdminCommentStatus;

function StatusBadge({ status, label }: { status: AdminCommentStatus; label: string }) {
  const dotClass =
    status === "visible"
      ? "bg-[var(--bh-rx)]"
      : status === "hidden"
        ? "bg-amber-500"
        : "bg-[var(--bh-line-strong)]";

  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[11px] leading-none font-medium text-[var(--bh-ink-2)]">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

export function CommentsManager({ initialData }: { initialData: AdminCommentsOverview }) {
  const t = useTranslations("dash.comments");
  const tReactions = useTranslations("home.blog.reactions");

  const { data, isValidating, mutate } = useSWR<AdminCommentsOverview>(
    "admin-comments-overview",
    () => fetchAdminCommentsAction(),
    {
      fallbackData: initialData,
      revalidateOnFocus: false,
    },
  );

  const overview = data ?? initialData;

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [postFilter, setPostFilter] = useState<string>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminCommentItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return overview.comments.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (postFilter !== "all" && `${item.source}:${item.postId}` !== postFilter) return false;
      if (!normalizedQuery) return true;
      const sourceText = item.source === "now" ? `${t("source_now")} now` : t("source_post");
      const haystack =
        `${item.content} ${item.author.name} ${item.author.email ?? ""} ${item.postTitle} ${item.postSlug} ${sourceText}`.toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [overview.comments, postFilter, query, statusFilter, t]);

  const handleToggleHidden = async (item: AdminCommentItem) => {
    if (busyKey) return;
    setError(null);
    setBusyKey(`${item.source}:${item.id}`);
    try {
      if (item.status === "visible") {
        await hideCommentAction(item.id, item.source);
      } else {
        await restoreCommentAction(item.id, item.source);
      }
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!deleting || busyKey) return;
    setError(null);
    setBusyKey(`${deleting.source}:${deleting.id}`);
    try {
      await permanentlyDeleteCommentAction(deleting.id, deleting.source);
      setDeleting(null);
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      setBusyKey(null);
    }
  };

  const { counts, reactions } = overview;

  return (
    <div className="space-y-6 font-sans">
      <DashboardPageHeader
        title={t("page_title")}
        description={t("subtitle")}
        count={counts.all}
        actions={
          <Button
            size="sm"
            variant="secondary"
            isPending={isValidating}
            onPress={() => void mutate()}
          >
            <TablerReload aria-hidden="true" className="size-[15px]" />
            <span>{t("refresh")}</span>
          </Button>
        }
      />

      {/* Compact Community Pulse Strip */}
      <section aria-label={t("summary_label")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">{t("stats.visible")}</span>
            <TablerMessageCircle
              aria-hidden="true"
              className="size-[15px] text-[var(--bh-muted)]"
            />
          </div>
          <p className="mt-2.5 text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
            {counts.visible}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">{t("stats.hidden")}</span>
            <TablerEyeOff aria-hidden="true" className="size-[15px] text-[var(--bh-muted)]" />
          </div>
          <p className="mt-2.5 text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
            {counts.hidden}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">{t("stats.deleted")}</span>
            <TablerTrash aria-hidden="true" className="size-[15px] text-[var(--bh-muted)]" />
          </div>
          <p className="mt-2.5 text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
            {counts.deleted}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">
              {t("stats.reactions")}
            </span>
            <TablerHeart aria-hidden="true" className="size-[15px] text-[var(--bh-muted)]" />
          </div>
          <p className="mt-2.5 text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
            {reactions.total}
          </p>
          <p className="mt-1.5 truncate text-[11px] tabular-nums text-[var(--bh-muted)]">
            {tReactions("like")} {reactions.byType.like} · {tReactions("insightful")}{" "}
            {reactions.byType.insightful} · {tReactions("cheer")} {reactions.byType.cheer} ·{" "}
            {tReactions("qsl")} {reactions.byType.qsl}
          </p>
        </div>
      </section>

      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <TextField
            className="w-full sm:w-[280px]"
            name="search-comments"
            value={query}
            onChange={setQuery}
          >
            <Label className="sr-only">{t("search_placeholder")}</Label>
            <span className="relative block">
              <Input className="pr-8 pl-9" placeholder={t("search_placeholder")} />
              <TablerSearch className="pointer-events-none absolute top-1/2 left-3 size-[16px] -translate-y-1/2 text-[var(--bh-muted)]" />
              {query && (
                <button
                  type="button"
                  aria-label={t("clear_search")}
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-2.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                >
                  <TablerX aria-hidden="true" className="size-[13px]" />
                </button>
              )}
            </span>
          </TextField>

          {overview.posts.length > 0 && (
            <select
              aria-label={t("post_filter")}
              value={postFilter}
              onChange={(event) => setPostFilter(event.target.value)}
              className="h-9 max-w-full cursor-pointer rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] px-3 text-xs text-[var(--bh-ink)] transition-colors hover:border-[var(--bh-line-strong)] focus:border-[var(--bh-ink)] focus:outline-none sm:max-w-[220px]"
            >
              <option value="all">{t("all_posts")}</option>
              {overview.posts.map((post) => {
                const optionKey = `${post.source}:${post.id}`;
                const optionLabel =
                  post.source === "now" ? `[${t("source_now")}] ${post.title}` : post.title;
                return (
                  <option key={optionKey} value={optionKey}>
                    {optionLabel} ({post.commentCount})
                  </option>
                );
              })}
            </select>
          )}
        </div>

        <DashboardFilterTabs
          ariaLabel={t("status_filter")}
          layoutId="comments-status-filter"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { id: "all", label: t("all"), count: counts.all },
            { id: "visible", label: t("status_visible"), count: counts.visible },
            { id: "hidden", label: t("status_hidden"), count: counts.hidden },
            { id: "deleted", label: t("status_deleted"), count: counts.deleted },
          ]}
        />
      </div>

      {error && !deleting && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {/* Moderation List */}
      {filtered.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] px-6 py-10 text-center">
          <TablerMessageCircle aria-hidden="true" className="size-6 text-[var(--bh-muted)]/60" />
          <p className="mt-2.5 text-sm text-[var(--bh-muted)]">
            {counts.all === 0 ? t("empty") : t("no_matches")}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--bh-line)] overflow-hidden rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)]">
          {filtered.map((item) => {
            const rowKey = `${item.source}:${item.id}`;
            const isRowBusy = busyKey === rowKey;
            const initials = getAvatarInitials(item.author.name);
            const statusLabel =
              item.status === "visible"
                ? t("status_visible")
                : item.status === "hidden"
                  ? t("status_hidden")
                  : t("status_deleted");
            const isNow = item.source === "now";
            const targetHref = isNow
              ? item.postStatus === "published"
                ? `/now#now-${item.postId}`
                : "/dashboard/now"
              : item.postStatus === "published"
                ? `/posts/${item.postSlug}#comments`
                : `/dashboard/posts/${item.postId}`;

            return (
              <li key={rowKey} className="px-4 py-4 sm:px-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  {/* Left: Author + Context + Content */}
                  <div className="flex min-w-0 flex-1 gap-3">
                    <Avatar
                      className="mt-0.5 size-8 shrink-0 rounded-full border border-[var(--bh-line)]"
                      size="sm"
                    >
                      <Avatar.Image alt={item.author.name} src={item.author.image || undefined} />
                      <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[11px] font-medium text-[var(--bh-ink)]">
                        {initials}
                      </Avatar.Fallback>
                    </Avatar>

                    <div className="min-w-0 flex-1 space-y-2">
                      {/* Author meta row */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-[13.5px] font-medium text-[var(--bh-ink)]">
                          {item.author.name}
                        </span>
                        {item.author.isAdmin && (
                          <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[10.5px] leading-none font-medium text-[var(--bh-ink-2)]">
                            {t("author_badge")}
                          </span>
                        )}
                        <StatusBadge status={item.status} label={statusLabel} />
                        {item.author.email && (
                          <span className="truncate text-xs text-[var(--bh-muted)]">
                            {item.author.email}
                          </span>
                        )}
                        <span aria-hidden="true" className="text-xs text-[var(--bh-muted)]/60">
                          ·
                        </span>
                        <time
                          dateTime={item.createdAt}
                          className="text-xs tabular-nums text-[var(--bh-muted)]"
                        >
                          {dayjs(item.createdAt).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
                        </time>
                      </div>

                      {/* Target post / now update & thread context */}
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--bh-muted)]">
                        {isNow && (
                          <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[10.5px] leading-none font-medium text-[var(--bh-ink-2)]">
                            {t("source_now")}
                          </span>
                        )}
                        <Link
                          href={targetHref}
                          target={item.postStatus === "published" ? "_blank" : undefined}
                          rel={item.postStatus === "published" ? "noopener noreferrer" : undefined}
                          className="group inline-flex max-w-full items-center gap-1 text-[var(--bh-ink-2)] transition-colors hover:text-[var(--bh-ink)]"
                        >
                          <span className="truncate font-medium underline-offset-4 group-hover:underline">
                            {item.postTitle}
                          </span>
                          <TablerArrowUpRight
                            aria-hidden="true"
                            className="size-3 shrink-0 text-[var(--bh-muted)]"
                          />
                        </Link>

                        {item.parentId && (
                          <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--bh-muted)]">
                            <TablerCornerDownRight aria-hidden="true" className="size-3 shrink-0" />
                            <span>
                              {item.replyToAuthorName
                                ? t("reply_to_user", { name: item.replyToAuthorName })
                                : t("reply_badge")}
                            </span>
                          </span>
                        )}

                        {!item.parentId && item.replyCount > 0 && (
                          <span className="text-[11.5px] tabular-nums text-[var(--bh-muted)]">
                            · {t("reply_count", { count: item.replyCount })}
                          </span>
                        )}
                      </div>

                      {/* Plain-text comment body (strictly XSS-safe) */}
                      <p
                        className={`whitespace-pre-wrap break-words text-[13.5px] leading-[1.7] ${
                          item.status === "visible"
                            ? "text-[var(--bh-ink-2)]"
                            : "text-[var(--bh-muted)]"
                        }`}
                      >
                        {item.content}
                      </p>
                    </div>
                  </div>

                  {/* Right: Moderation actions */}
                  <div className="flex shrink-0 items-center justify-end gap-1.5 pl-11 sm:pl-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      isDisabled={Boolean(busyKey)}
                      isPending={isRowBusy}
                      className="h-8 text-xs text-[var(--bh-item)] hover:text-[var(--bh-item-hover)]"
                      onPress={() => void handleToggleHidden(item)}
                    >
                      {item.status === "visible" ? (
                        <>
                          <TablerEyeOff aria-hidden="true" className="size-[15px]" />
                          <span>{t("hide")}</span>
                        </>
                      ) : (
                        <>
                          <TablerEye aria-hidden="true" className="size-[15px]" />
                          <span>{item.status === "hidden" ? t("unhide") : t("restore")}</span>
                        </>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      isDisabled={Boolean(busyKey)}
                      className="h-8 text-xs text-danger"
                      onPress={() => {
                        setError(null);
                        setDeleting(item);
                      }}
                    >
                      <TablerTrash aria-hidden="true" className="size-[15px]" />
                      <span>{t("delete_permanently")}</span>
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Permanent Delete Confirmation Dialog */}
      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !busyKey) {
                setDeleting(null);
                setError(null);
              }
            }}
          >
            <AlertDialog.Container>
              <AlertDialog.Dialog className="border border-[var(--bh-line)] bg-[var(--bh-surface)] font-sans sm:max-w-md">
                <AlertDialog.Header>
                  <AlertDialog.Heading>{t("permanent_delete_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="space-y-3">
                  <p className="text-sm leading-relaxed text-[var(--bh-ink-2)]">
                    {deleting.replyCount > 0
                      ? t("permanent_delete_confirm_with_replies", { count: deleting.replyCount })
                      : t("permanent_delete_confirm")}
                  </p>
                  <blockquote className="line-clamp-3 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/60 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words text-[var(--bh-muted)]">
                    {deleting.content}
                  </blockquote>
                  {error && (
                    <p role="alert" className="text-xs text-danger">
                      {error}
                    </p>
                  )}
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="secondary" isDisabled={Boolean(busyKey)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    isPending={busyKey === `${deleting.source}:${deleting.id}`}
                    onPress={() => void handleConfirmPermanentDelete()}
                  >
                    {t("delete_permanently")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      )}
    </div>
  );
}
