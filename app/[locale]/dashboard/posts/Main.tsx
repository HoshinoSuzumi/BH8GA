"use client";

import { useMemo, useState } from "react";
import { AlertDialog, Button, Input, Label, Spinner, Table, TextField } from "@heroui/react";
import useSWR from "swr";
import { useTranslations } from "next-intl";
import { Link } from "@/navigation";
import { deletePost, getAllPosts, setPostEngagement, setPostStatus } from "@/app/actions/posts";
import { PostRecord } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import { Tooltip } from "@/components/Tooltip";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerHeart from "@/components/Icons/TablerHeart";
import TablerHeartOff from "@/components/Icons/TablerHeartOff";
import TablerMessageCircle from "@/components/Icons/TablerMessageCircle";
import TablerMessageCircleOff from "@/components/Icons/TablerMessageCircleOff";
import TablerX from "@/components/Icons/TablerX";

type StatusFilter = "all" | "published" | "draft";
type ColumnKey = "title" | "status" | "engagement" | "created_at" | "updated_at" | "actions";

export default function Main() {
  const t = useTranslations("dash.posts");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [deleting, setDeleting] = useState<PostRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addBusyKey = (key: string) => {
    setBusyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const removeBusyKey = (key: string) => {
    setBusyKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const {
    data,
    isLoading,
    mutate,
    error: loadError,
  } = useSWR<PostRecord[]>("posts", () => getAllPosts());

  const counts = useMemo(() => {
    const all = data ?? [];
    const published = all.filter((post) => post.status === "published").length;
    return {
      all: all.length,
      published,
      draft: all.length - published,
    };
  }, [data]);

  const columns: { key: ColumnKey; title: string; className?: string }[] = [
    { key: "title", title: t("title") },
    { key: "status", title: t("status") },
    { key: "engagement", title: t("engagement"), className: "hidden md:table-cell" },
    { key: "created_at", title: t("created_at"), className: "hidden lg:table-cell" },
    { key: "updated_at", title: t("updated_at"), className: "hidden sm:table-cell" },
    { key: "actions", title: t("actions"), className: "text-right" },
  ];

  const items = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return (data || []).filter((post) => {
      const matchesStatus = statusFilter === "all" || post.status === statusFilter;
      const matchesQuery =
        !normalizedQuery ||
        `${post.title} ${post.slug} ${post.excerpt} ${(post.tags ?? []).join(" ")}`
          .toLocaleLowerCase()
          .includes(normalizedQuery);
      return matchesStatus && matchesQuery;
    });
  }, [data, query, statusFilter]);

  const toggleStatus = async (post: PostRecord) => {
    if (busyKeys.has(post.id)) return;
    setError(null);
    addBusyKey(post.id);
    try {
      await setPostStatus(post.id, post.status === "published" ? "draft" : "published");
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      removeBusyKey(post.id);
    }
  };

  const toggleEngagement = async (
    post: PostRecord,
    field: "comments_enabled" | "reactions_enabled",
  ) => {
    const key = `${post.id}:${field}`;
    if (busyKeys.has(key) || busyKeys.has(post.id)) return;
    const nextValue = !(post[field] ?? true);
    setError(null);
    addBusyKey(key);
    try {
      await mutate(
        async () => {
          await setPostEngagement(post.id, { [field]: nextValue });
          return getAllPosts();
        },
        {
          optimisticData: (current) =>
            (current ?? []).map((item) =>
              item.id === post.id ? { ...item, [field]: nextValue } : item,
            ),
          rollbackOnError: true,
          revalidate: false,
        },
      );
    } catch {
      setError(t("request_failed"));
    } finally {
      removeBusyKey(key);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || busyKeys.has(deleting.id)) return;
    const targetId = deleting.id;
    setError(null);
    addBusyKey(targetId);
    try {
      await deletePost(targetId);
      setDeleting(null);
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      removeBusyKey(targetId);
    }
  };

  const renderCell = (post: PostRecord, key: ColumnKey) => {
    const isPublished = post.status === "published";
    const isRowBusy = busyKeys.has(post.id);

    switch (key) {
      case "title":
        return (
          <div className="flex min-w-0 flex-col gap-0.5 py-0.5">
            <Link
              href={`/dashboard/posts/${post.id}`}
              prefetch
              className="truncate text-[14px] font-medium text-[var(--bh-ink)] transition-colors hover:text-[var(--bh-item-hover)] hover:underline underline-offset-4"
            >
              {post.title}
            </Link>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="truncate font-mono text-[11.5px] text-[var(--bh-muted)]">
                /{post.slug}
              </span>
              {post.tags && post.tags.length > 0 && (
                <span className="hidden items-center gap-1 md:inline-flex">
                  {post.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0 text-[10.5px] text-[var(--bh-muted)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>
        );
      case "status":
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bh-ink-2)]">
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                isPublished ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
              }`}
            />
            {isPublished ? t("published") : t("draft")}
          </span>
        );
      case "engagement": {
        const commentsOn = post.comments_enabled ?? true;
        const reactionsOn = post.reactions_enabled ?? true;
        const commentsLabel = commentsOn ? t("comments_on") : t("comments_off");
        const reactionsLabel = reactionsOn ? t("reactions_on") : t("reactions_off");
        const commentsBusy = isRowBusy || busyKeys.has(`${post.id}:comments_enabled`);
        const reactionsBusy = isRowBusy || busyKeys.has(`${post.id}:reactions_enabled`);
        return (
          <div className="flex items-center gap-1.5">
            <Tooltip content={commentsLabel}>
              <button
                type="button"
                aria-pressed={commentsOn}
                aria-label={`${post.title}: ${commentsLabel}`}
                disabled={commentsBusy}
                onClick={() => void toggleEngagement(post, "comments_enabled")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  commentsOn
                    ? "border-[var(--bh-line-strong)] bg-[var(--bh-subtle)] text-[var(--bh-ink-2)] hover:border-[var(--bh-ink)]/50 hover:text-[var(--bh-ink)]"
                    : "border-dashed border-[var(--bh-line)] bg-transparent text-[var(--bh-muted)]/75 hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-ink-2)]"
                }`}
              >
                {commentsOn ? (
                  <TablerMessageCircle aria-hidden="true" className="size-[13px] shrink-0" />
                ) : (
                  <TablerMessageCircleOff aria-hidden="true" className="size-[13px] shrink-0" />
                )}
                <span>{t("comments_short")}</span>
              </button>
            </Tooltip>
            <Tooltip content={reactionsLabel}>
              <button
                type="button"
                aria-pressed={reactionsOn}
                aria-label={`${post.title}: ${reactionsLabel}`}
                disabled={reactionsBusy}
                onClick={() => void toggleEngagement(post, "reactions_enabled")}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  reactionsOn
                    ? "border-[var(--bh-line-strong)] bg-[var(--bh-subtle)] text-[var(--bh-ink-2)] hover:border-[var(--bh-ink)]/50 hover:text-[var(--bh-ink)]"
                    : "border-dashed border-[var(--bh-line)] bg-transparent text-[var(--bh-muted)]/75 hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-ink-2)]"
                }`}
              >
                {reactionsOn ? (
                  <TablerHeart aria-hidden="true" className="size-[13px] shrink-0" />
                ) : (
                  <TablerHeartOff aria-hidden="true" className="size-[13px] shrink-0" />
                )}
                <span>{t("reactions_short")}</span>
              </button>
            </Tooltip>
          </div>
        );
      }
      case "created_at":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-muted)]">
            {dayjs(post.create_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
          </span>
        );
      case "updated_at":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-muted)]">
            {dayjs(post.update_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
          </span>
        );
      case "actions":
        return (
          <div className="flex items-center justify-end gap-1">
            {isPublished && (
              <Tooltip content={t("view_live")}>
                <Link
                  href={`/posts/${post.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${t("view_live")}: ${post.title}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
                >
                  <TablerArrowUpRight aria-hidden="true" className="size-[16px]" />
                </Link>
              </Tooltip>
            )}
            <Link
              href={`/dashboard/posts/${post.id}`}
              prefetch
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--bh-item)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
            >
              <TablerEdit aria-hidden="true" className="size-[15px]" />
              <span>{t("edit")}</span>
            </Link>
            <Button
              size="sm"
              variant="ghost"
              isDisabled={isRowBusy}
              isPending={isRowBusy}
              className="h-8 text-xs text-[var(--bh-item)] hover:text-[var(--bh-item-hover)]"
              onPress={() => void toggleStatus(post)}
            >
              {isPublished ? (
                <TablerPause className="size-[15px]" />
              ) : (
                <TablerPlay className="size-[15px]" />
              )}
              <span className="hidden md:inline">
                {isPublished ? t("unpublish") : t("publish")}
              </span>
            </Button>
            <Button
              aria-label={`${t("delete")}: ${post.title}`}
              className="h-8 min-w-8 px-2 text-xs text-danger"
              isIconOnly
              size="sm"
              variant="ghost"
              isDisabled={isRowBusy}
              onPress={() => {
                setError(null);
                setDeleting(post);
              }}
            >
              <TablerTrash className="size-[15px]" />
            </Button>
          </div>
        );
    }
  };

  return (
    <div className="font-sans">
      <DashboardPageHeader
        title={t("page_title")}
        description={t("subtitle")}
        count={data ? data.length : undefined}
        actions={
          <Link
            href="/dashboard/posts/new"
            prefetch
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--bh-signal)] px-3.5 text-[13px] font-medium text-[var(--bh-bg)] transition-opacity hover:opacity-88 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
          >
            <TablerPlus aria-hidden="true" className="size-[15px]" />
            <span>{t("new_post")}</span>
          </Link>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TextField
          className="w-full sm:max-w-[320px]"
          name="search"
          value={query}
          onChange={(value) => setQuery(value)}
        >
          <Label className="sr-only">{t("search_placeholder")}</Label>
          <span className="relative block">
            <Input className="pr-8 pl-9" placeholder={t("search_placeholder")} />
            <TablerSearch className="pointer-events-none absolute top-1/2 left-3 size-[16px] -translate-y-1/2 text-[var(--bh-muted)]" />
            {query && (
              <button
                type="button"
                aria-label={t("close")}
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              >
                <TablerX aria-hidden="true" className="size-[13px]" />
              </button>
            )}
          </span>
        </TextField>

        <DashboardFilterTabs
          ariaLabel={t("status_filter")}
          layoutId="posts-status-filter"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { id: "all", label: t("all"), count: counts.all },
            { id: "published", label: t("published"), count: counts.published },
            { id: "draft", label: t("draft"), count: counts.draft },
          ]}
        />
      </div>

      {(error || loadError) && !deleting && (
        <p aria-live="polite" className="mb-4 text-sm text-danger" role="alert">
          {error || loadError?.message}
        </p>
      )}

      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t("page_title")} className="min-w-[600px]">
            <Table.Header>
              {columns.map((column) => (
                <Table.Column
                  id={column.key}
                  isRowHeader={column.key === "title"}
                  key={column.key}
                  className={column.className}
                >
                  {column.title}
                </Table.Column>
              ))}
            </Table.Header>
            <Table.Body
              renderEmptyState={() => (
                <div className="flex h-36 items-center justify-center">
                  {isLoading ? (
                    <Spinner aria-label={t("loading")} />
                  ) : (
                    <span className="text-sm text-[var(--bh-muted)]">{t("no_rows")}</span>
                  )}
                </div>
              )}
            >
              {items.map((item) => (
                <Table.Row id={item.id} key={item.id}>
                  {columns.map((column) => (
                    <Table.Cell
                      key={column.key}
                      className={`${column.key === "title" ? "max-w-[340px]" : "whitespace-nowrap"} ${column.className ?? ""}`}
                    >
                      {renderCell(item, column.key)}
                    </Table.Cell>
                  ))}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !busyKeys.has(deleting.id)) {
                setDeleting(null);
                setError(null);
              }
            }}
          >
            <AlertDialog.Container>
              <AlertDialog.Dialog>
                <AlertDialog.Header>
                  <AlertDialog.Heading>{t("delete_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-[var(--bh-ink-2)]">
                    {t("delete_confirm_named", { title: deleting.title })}
                  </p>
                  {error && (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {error}
                    </p>
                  )}
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="secondary" isDisabled={busyKeys.has(deleting.id)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    isPending={busyKeys.has(deleting.id)}
                    onPress={() => void confirmDelete()}
                  >
                    {t("delete")}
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
