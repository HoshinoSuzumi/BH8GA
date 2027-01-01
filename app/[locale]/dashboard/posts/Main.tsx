"use client";

import { useMemo, useState } from "react";
import { AlertDialog, Button, Input, Label, Spinner, Table, TextField } from "@heroui/react";
import useSWR from "swr";
import { useTranslations } from "next-intl";
import { Link } from "@/navigation";
import { deletePost, getAllPosts, setPostStatus } from "@/app/actions/posts";
import { PostRecord } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerX from "@/components/Icons/TablerX";

type StatusFilter = "all" | "published" | "draft";
type ColumnKey = "title" | "status" | "created_at" | "updated_at" | "actions";

export default function Main() {
  const t = useTranslations("dash.posts");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PostRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    if (busyId) return;
    setError(null);
    setBusyId(post.id);
    try {
      await setPostStatus(post.id, post.status === "published" ? "draft" : "published");
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || busyId) return;
    setError(null);
    setBusyId(deleting.id);
    try {
      await deletePost(deleting.id);
      setDeleting(null);
      await mutate();
    } catch {
      setError(t("request_failed"));
    } finally {
      setBusyId(null);
    }
  };

  const renderCell = (post: PostRecord, key: ColumnKey) => {
    const isPublished = post.status === "published";
    const isRowBusy = busyId === post.id;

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
              <Link
                href={`/posts/${post.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t("view_live")}: ${post.title}`}
                title={t("view_live")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                <TablerArrowUpRight aria-hidden="true" className="size-[16px]" />
              </Link>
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
              isDisabled={Boolean(busyId)}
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
              isDisabled={Boolean(busyId)}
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
              items={items}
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
              {(item) => (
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
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !busyId) {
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
                  <Button slot="close" variant="secondary" isDisabled={Boolean(busyId)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    isPending={busyId === deleting.id}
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
