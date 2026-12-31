"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Chip,
  Input,
  Label,
  ListBox,
  Select,
  Spinner,
  Table,
  TextField,
} from "@heroui/react";
import useSWR from "swr";
import { useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import { deletePost, getAllPosts, setPostStatus } from "@/app/actions/posts";
import { PostRecord } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { noto_sc, saira } from "@/app/[locale]/fonts";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";

type ColumnKey = "title" | "status" | "created_at" | "published_at" | "updated_at" | "actions";

export default function Main() {
  const t = useTranslations("dash.posts");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const {
    data,
    isLoading,
    mutate,
    error: loadError,
  } = useSWR<PostRecord[]>("posts", () => getAllPosts());

  const columns: { key: ColumnKey; title: string }[] = [
    { key: "title", title: t("title") },
    { key: "status", title: t("status") },
    { key: "created_at", title: t("created_at") },
    { key: "published_at", title: t("published_at") },
    { key: "updated_at", title: t("updated_at") },
    { key: "actions", title: t("actions") },
  ];

  const items = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return (data || []).filter((post) => {
      const matchesStatus = statusFilter.length === 0 || statusFilter.includes(post.status);
      const matchesQuery =
        !normalizedQuery ||
        `${post.title} ${post.slug} ${post.excerpt}`.toLocaleLowerCase().includes(normalizedQuery);
      return matchesStatus && matchesQuery;
    });
  }, [data, query, statusFilter]);

  const toggleStatus = async (post: PostRecord) => {
    setError(null);
    try {
      await setPostStatus(post.id, post.status === "published" ? "draft" : "published");
      await mutate();
    } catch {
      setError(t("request_failed"));
    }
  };

  const remove = async (post: PostRecord) => {
    if (!window.confirm(t("delete_confirm"))) {
      return;
    }
    setError(null);
    try {
      await deletePost(post.id);
      await mutate();
    } catch {
      setError(t("request_failed"));
    }
  };

  const renderCell = (post: PostRecord, key: ColumnKey) => {
    switch (key) {
      case "title":
        return (
          <div className="flex flex-col">
            <span className="font-medium">{post.title}</span>
            <span className="text-xs text-muted">{post.slug}</span>
          </div>
        );
      case "status":
        return (
          <Chip
            color={post.status === "published" ? "success" : "default"}
            size="sm"
            variant="soft"
          >
            {post.status === "published" ? t("published") : t("draft")}
          </Chip>
        );
      case "created_at":
        return dayjs(post.create_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm");
      case "published_at":
        return post.published_at
          ? dayjs(post.published_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")
          : "-";
      case "updated_at":
        return dayjs(post.update_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm");
      case "actions":
        return (
          <div className="flex items-center justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onPress={() => router.push(`/dashboard/posts/${post.id}`)}
            >
              <TablerEdit className="text-lg" />
              {t("edit")}
            </Button>
            <Button size="sm" variant="ghost" onPress={() => toggleStatus(post)}>
              {post.status === "published" ? (
                <TablerPause className="text-lg" />
              ) : (
                <TablerPlay className="text-lg" />
              )}
              {post.status === "published" ? t("unpublish") : t("publish")}
            </Button>
            <Button className="text-danger" size="sm" variant="ghost" onPress={() => remove(post)}>
              <TablerTrash className="text-lg" />
              {t("delete")}
            </Button>
          </div>
        );
    }
  };

  return (
    <div className={noto_sc.className}>
      <h1 className={`mb-4 text-2xl font-semibold ${saira.className}`}>{t("page_title")}</h1>
      <div className="mb-4 flex items-end justify-between gap-3">
        <TextField
          className="w-full sm:max-w-[44%]"
          name="search"
          value={query}
          onChange={(value) => setQuery(value)}
        >
          <Label className="sr-only">{t("search_placeholder")}</Label>
          <span className="relative block">
            <Input className="pl-9" placeholder={t("search_placeholder")} />
            <TablerSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl text-muted" />
          </span>
        </TextField>
        <div className="flex gap-3">
          <Select
            className="hidden w-[168px] sm:inline-flex"
            placeholder={t("status_filter")}
            selectionMode="multiple"
            value={statusFilter}
            onChange={(value) => setStatusFilter((value as string[] | null) ?? [])}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox selectionMode="multiple">
                {["draft", "published"].map((status) => (
                  <ListBox.Item id={status} key={status} textValue={t(status)}>
                    {t(status)}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
          <Button onPress={() => router.push("/dashboard/posts/new")}>
            <TablerPlus className="text-xl" />
            {t("new_post")}
          </Button>
        </div>
      </div>
      {(error || loadError) && (
        <p aria-live="polite" className="mb-4 text-sm text-danger" role="alert">
          {error || loadError?.message}
        </p>
      )}
      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t("page_title")} className="min-w-[800px]">
            <Table.Header>
              {columns.map((column) => (
                <Table.Column id={column.key} isRowHeader={column.key === "title"} key={column.key}>
                  {column.title}
                </Table.Column>
              ))}
            </Table.Header>
            <Table.Body
              items={items}
              renderEmptyState={() => (
                <div className="flex h-32 items-center justify-center">
                  {isLoading ? (
                    <Spinner aria-label={t("loading")} />
                  ) : (
                    <span className="text-muted">{t("no_rows")}</span>
                  )}
                </div>
              )}
            >
              {(item) => (
                <Table.Row id={item.id} key={item.id}>
                  {columns.map((column) => (
                    <Table.Cell key={column.key} className="whitespace-nowrap">
                      {renderCell(item, column.key)}
                    </Table.Cell>
                  ))}
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
    </div>
  );
}
