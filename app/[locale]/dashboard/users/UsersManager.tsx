"use client";

import { useMemo, useState } from "react";
import { Avatar, Button, Input, Label, Table, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import useSWR from "swr";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { getAvatarInitials } from "@/components/auth-components";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import TablerReload from "@/components/Icons/TablerReload";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerX from "@/components/Icons/TablerX";
import type { AdminUserItem } from "@/lib/admin-community-store";
import { fetchAdminUsersAction } from "./actions";

type RoleFilter = "all" | "admin" | "user";
type ColumnKey = "user" | "role" | "activity" | "created_at" | "last_login_at";

export function UsersManager({ initialUsers }: { initialUsers: AdminUserItem[] }) {
  const t = useTranslations("dash.users");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  const { data, isValidating, mutate } = useSWR<AdminUserItem[]>(
    "admin-users",
    () => fetchAdminUsersAction(),
    {
      fallbackData: initialUsers,
      revalidateOnFocus: false,
    },
  );

  const users = data ?? initialUsers;

  const counts = useMemo(() => {
    const admin = users.filter((user) => user.isAdmin).length;
    return {
      all: users.length,
      admin,
      user: users.length - admin,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return users.filter((user) => {
      if (roleFilter === "admin" && !user.isAdmin) return false;
      if (roleFilter === "user" && user.isAdmin) return false;
      if (!normalized) return true;
      return `${user.name} ${user.email ?? ""}`.toLocaleLowerCase().includes(normalized);
    });
  }, [query, roleFilter, users]);

  const columns: { key: ColumnKey; title: string; className?: string }[] = [
    { key: "user", title: t("columns.user") },
    { key: "role", title: t("columns.role") },
    { key: "activity", title: t("columns.activity") },
    { key: "created_at", title: t("columns.created_at"), className: "hidden lg:table-cell" },
    { key: "last_login_at", title: t("columns.last_login_at"), className: "hidden sm:table-cell" },
  ];

  const renderCell = (user: AdminUserItem, key: ColumnKey) => {
    const initials = getAvatarInitials(user.name);
    switch (key) {
      case "user":
        return (
          <div className="flex min-w-0 items-center gap-3 py-0.5">
            <Avatar
              className="size-8 shrink-0 rounded-full border border-[var(--bh-line)]"
              size="sm"
            >
              <Avatar.Image alt={user.name} src={user.image || undefined} />
              <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[11px] font-medium text-[var(--bh-ink)]">
                {initials}
              </Avatar.Fallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-medium text-[var(--bh-ink)]">{user.name}</p>
              <p className="truncate text-xs text-[var(--bh-muted)]">
                {user.email ?? t("no_email")}
              </p>
            </div>
          </div>
        );
      case "role":
        return (
          <span className="inline-flex h-5 items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2.5 text-[11px] leading-none font-medium text-[var(--bh-ink-2)]">
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                user.isAdmin ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
              }`}
            />
            <span>{user.isAdmin ? t("role_admin") : t("role_user")}</span>
          </span>
        );
      case "activity":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-ink-2)]">
            {t("activity_summary", {
              comments: user.commentCount,
              reactions: user.reactionCount,
            })}
          </span>
        );
      case "created_at":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-muted)]">
            {dayjs(user.createdAt).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
          </span>
        );
      case "last_login_at":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-muted)]">
            {dayjs(user.lastLoginAt).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
          </span>
        );
    }
  };

  return (
    <div className="font-sans">
      <DashboardPageHeader
        title={t("page_title")}
        description={t("subtitle")}
        count={users.length}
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

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TextField
          className="w-full sm:max-w-[320px]"
          name="search-users"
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

        <DashboardFilterTabs
          ariaLabel={t("role_filter")}
          layoutId="users-role-filter"
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { id: "all", label: t("all"), count: counts.all },
            { id: "admin", label: t("role_admin"), count: counts.admin },
            { id: "user", label: t("role_user"), count: counts.user },
          ]}
        />
      </div>

      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t("page_title")} className="min-w-[560px]">
            <Table.Header>
              {columns.map((column) => (
                <Table.Column
                  id={column.key}
                  isRowHeader={column.key === "user"}
                  key={column.key}
                  className={column.className}
                >
                  {column.title}
                </Table.Column>
              ))}
            </Table.Header>
            <Table.Body
              items={filtered}
              renderEmptyState={() => (
                <div className="flex h-36 items-center justify-center">
                  <span className="text-sm text-[var(--bh-muted)]">{t("empty")}</span>
                </div>
              )}
            >
              {(item) => (
                <Table.Row id={item.id} key={item.id}>
                  {columns.map((column) => (
                    <Table.Cell
                      key={column.key}
                      className={`${column.key === "user" ? "max-w-[320px]" : "whitespace-nowrap"} ${column.className ?? ""}`}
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
    </div>
  );
}
