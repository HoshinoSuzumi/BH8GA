"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DropIndicator, useDragAndDrop } from "react-aria-components";
import { AlertDialog, Button, Input, Label, Table, TextField } from "@heroui/react";
import { Dropdown } from "@/components/Dropdown";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerGripVertical from "@/components/Icons/TablerGripVertical";
import TablerDotsVertical from "@/components/Icons/TablerDotsVertical";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerX from "@/components/Icons/TablerX";
import { ProjectIcon } from "@/components/ProjectIcon";
import { projectCopy, type Project } from "@/lib/projects";
import type { changeProject } from "./actions";
import Editor from "./Editor";

type VisibilityFilter = "all" | "visible" | "hidden";

type OrderInputProps = {
  value: number;
  max: number;
  disabled: boolean;
  label: string;
  onCommit: (next: number) => void;
};

function OrderInput({ value, max, disabled, label, onCommit }: OrderInputProps) {
  const [text, setText] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const display = text ?? String(value);

  function commit() {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      setText(null);
      return;
    }
    const raw = (text ?? String(value)).trim();
    const digits = raw.replace(/\D/g, "");
    setText(null);
    if (!digits) return;
    const parsed = Math.min(Math.max(Number(digits), 1), max);
    if (Number.isSafeInteger(parsed) && parsed !== value) {
      onCommit(parsed);
    }
  }

  return (
    <Input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      aria-label={label}
      value={display}
      disabled={disabled}
      className="h-8 w-12 px-1.5 py-0 text-center font-mono text-xs tabular-nums"
      onChange={(e) => setText(e.currentTarget.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancelledRef.current = true;
          setText(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

type Props = { projects: Project[]; mutate: typeof changeProject };
export default function Manager({ projects, mutate }: Props) {
  const t = useTranslations("dash.projects");
  const common = useTranslations("dash.cards");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VisibilityFilter>("all");
  const [editing, setEditing] = useState<Project | null | undefined>();
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [draft, setDraft] = useState<{ base: Project[]; items: Project[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const ordered = draft && draft.base === projects ? draft.items : projects;
  const positionById = new Map(ordered.map((project, index) => [project.id, index + 1]));
  const visibleCount = ordered.filter((p) => !p.hidden).length;
  const hiddenCount = ordered.length - visibleCount;

  const isFiltered = Boolean(query.trim()) || filter !== "all";
  const canDrag = !busy && !isFiltered && ordered.length > 1;
  const items = ordered.filter((p) => {
    const matches = filter === "all" || (filter === "hidden" ? p.hidden : !p.hidden);
    const text = [p.href, ...Object.values(p.translations).flatMap((c) => [c.name, c.desc])].join(
      " ",
    );
    return matches && text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  });

  async function saveOrder(next: Project[]) {
    setDraft({ base: projects, items: next });
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData();
    data.set("action", "reorder");
    data.set("order", next.map((p) => p.id).join(","));
    try {
      const result = await mutate(data);
      if (result !== "ok") {
        setDraft(null);
        setError(t(result));
        return;
      }
      setMessage(t("success"));
    } catch {
      setDraft(null);
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  async function moveTo(project: Project, targetPos: number) {
    const clamped = Math.min(Math.max(targetPos, 1), ordered.length);
    const rest = ordered.filter((p) => p.id !== project.id);
    const next = [...rest.slice(0, clamped - 1), project, ...rest.slice(clamped - 1)].map(
      (p, index) => ({ ...p, sort_order: index + 1 }),
    );
    if (!next.some((p, index) => p.id !== ordered[index]?.id)) return;
    setDraft({ base: projects, items: next });
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData();
    data.set("action", "move");
    data.set("id", String(project.id));
    data.set("sortOrder", String(targetPos));
    try {
      const result = await mutate(data);
      if (result !== "ok") {
        setDraft(null);
        setError(t(result));
        return;
      }
      setMessage(t("success"));
    } catch {
      setDraft(null);
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  const { dragAndDropHooks } = useDragAndDrop({
    isDisabled: !canDrag,
    pointerDragSource: "handle",
    getItems(keys) {
      return Array.from(keys, (key) => {
        const project = ordered.find((p) => p.id === Number(key));
        const name = project ? projectCopy(project, locale).name : String(key);
        return { "text/plain": name };
      });
    },
    renderDropIndicator(target) {
      const isAfter = target.type === "item" && target.dropPosition === "after";
      return (
        <DropIndicator target={target} className="h-0 leading-none">
          {({ isDropTarget }) =>
            isDropTarget ? (
              <div className="relative h-0">
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[var(--bh-ink)] ${
                    isAfter ? "bottom-0 translate-y-1/2" : "top-0 -translate-y-1/2"
                  }`}
                />
              </div>
            ) : null
          }
        </DropIndicator>
      );
    },
    onReorder(e) {
      if (!canDrag) return;
      const { target, keys } = e;
      if (target.dropPosition !== "before" && target.dropPosition !== "after") return;
      const movedIds = new Set(Array.from(keys, (key) => Number(key)));
      const targetId = Number(target.key);
      if (movedIds.has(targetId)) return;
      const moving = ordered.filter((p) => movedIds.has(p.id));
      if (!moving.length) return;
      const rest = ordered.filter((p) => !movedIds.has(p.id));
      const targetIndex = rest.findIndex((p) => p.id === targetId);
      if (targetIndex === -1) return;
      const insertAt = target.dropPosition === "after" ? targetIndex + 1 : targetIndex;
      const next = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)].map(
        (p, index) => ({ ...p, sort_order: index + 1 }),
      );
      if (!next.some((p, index) => p.id !== ordered[index]?.id)) return;
      void saveOrder(next);
    },
  });

  function open(project: Project | null) {
    setError("");
    setMessage("");
    setEditing(project);
  }

  async function action(project: Project, operation: string) {
    if (operation === "edit") {
      open(project);
      return;
    }
    if (operation === "delete") {
      setError("");
      setDeleting(project);
      return;
    }
    const data = new FormData();
    data.set("id", String(project.id));
    data.set("action", operation === "confirm" ? "delete" : operation);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await mutate(data);
      if (result !== "ok") {
        setError(t(result));
        return;
      }
      setDeleting(null);
      setMessage(t("success"));
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="font-sans">
      <DashboardPageHeader
        title={t("title")}
        description={t("description")}
        count={ordered.length}
        actions={
          <Button isDisabled={busy} onPress={() => open(null)}>
            <TablerPlus className="size-[16px]" />
            {t("create")}
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TextField
          className="w-full min-w-0 sm:max-w-[320px]"
          name="search"
          value={query}
          onChange={setQuery}
        >
          <Label className="sr-only">{t("search")}</Label>
          <span className="relative block">
            <Input className="pr-8 pl-9" placeholder={t("search")} />
            <TablerSearch className="pointer-events-none absolute top-1/2 left-3 size-[16px] -translate-y-1/2 text-[var(--bh-muted)]" />
            {query && (
              <button
                type="button"
                aria-label={common("close")}
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              >
                <TablerX aria-hidden="true" className="size-[13px]" />
              </button>
            )}
          </span>
        </TextField>

        <DashboardFilterTabs
          ariaLabel={common("status_filter")}
          layoutId="projects-visibility-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: t("all"), count: ordered.length },
            { id: "visible", label: t("visible"), count: visibleCount },
            { id: "hidden", label: t("hidden"), count: hiddenCount },
          ]}
        />
      </div>

      {error && !deleting && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}

      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t("title")} dragAndDropHooks={dragAndDropHooks}>
            <Table.Header>
              <Table.Column className="w-24 sm:w-28">{t("order")}</Table.Column>
              <Table.Column isRowHeader>{t("name")}</Table.Column>
              <Table.Column className="hidden md:table-cell">{t("href")}</Table.Column>
              <Table.Column>{common("status")}</Table.Column>
              <Table.Column className="text-right">{common("actions")}</Table.Column>
            </Table.Header>
            <Table.Body
              renderEmptyState={() => (
                <div className="flex h-36 items-center justify-center text-sm text-[var(--bh-muted)]">
                  {t(projects.length ? "noResults" : "empty")}
                </div>
              )}
            >
              {items.map((project) => {
                const copy = projectCopy(project, locale);
                const position = positionById.get(project.id) ?? 1;
                const toggle = project.hidden ? "show" : "hide";
                const ToggleIcon = project.hidden ? TablerPlay : TablerPause;
                const label = common("row_actions", { name: copy.name });
                return (
                  <Table.Row id={project.id} key={project.id} textValue={copy.name}>
                    <Table.Cell>
                      <div className="flex items-center gap-1 sm:gap-1.5">
                        <Button
                          slot="drag"
                          aria-label={t("drag", { name: copy.name })}
                          isIconOnly
                          size="sm"
                          variant="ghost"
                          className={
                            canDrag
                              ? "size-7 min-w-0 cursor-grab text-[var(--bh-muted)] hover:text-[var(--bh-ink)] active:cursor-grabbing"
                              : "size-7 min-w-0 cursor-not-allowed text-[var(--bh-muted)]/40"
                          }
                        >
                          <TablerGripVertical className="text-lg" />
                        </Button>
                        <OrderInput
                          value={position}
                          max={ordered.length}
                          disabled={busy || ordered.length < 2}
                          label={t("orderOf", { name: copy.name })}
                          onCommit={(next) => void moveTo(project, next)}
                        />
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-1">
                          <ProjectIcon icon={project.icon} thumbhash={project.thumbhash} />
                        </div>
                        <div className="min-w-0 max-w-[38vw] whitespace-normal wrap-anywhere">
                          <div className="text-[14px] font-medium text-[var(--bh-ink)]">
                            {copy.name}
                          </div>
                          <div className="hidden text-xs text-[var(--bh-muted)] sm:line-clamp-2">
                            {copy.desc}
                          </div>
                        </div>
                      </div>
                    </Table.Cell>
                    <Table.Cell className="hidden md:table-cell">
                      <a
                        className="group inline-flex max-w-[22vw] items-center gap-1 text-xs text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-item-hover)]"
                        href={project.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span className="truncate font-mono">{project.href}</span>
                        <TablerArrowUpRight
                          aria-hidden="true"
                          className="size-[12.5px] shrink-0 transition-transform duration-150 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]"
                        />
                      </a>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bh-ink-2)]">
                        <span
                          aria-hidden="true"
                          className={`size-1.5 rounded-full ${
                            project.hidden ? "bg-[var(--bh-line-strong)]" : "bg-[var(--bh-rx)]"
                          }`}
                        />
                        {t(project.hidden ? "hidden" : "visible")}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex justify-end">
                        <Dropdown>
                          <Button
                            aria-label={label}
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            isDisabled={busy}
                          >
                            <TablerDotsVertical className="text-lg text-[var(--bh-muted)]" />
                          </Button>
                          <Dropdown.Popover className="min-w-[180px]">
                            <Dropdown.Menu
                              aria-label={label}
                              onAction={(key) =>
                                void action(project, key === "toggle" ? toggle : String(key))
                              }
                            >
                              <Dropdown.Item id="edit" textValue={t("edit")}>
                                <TablerEdit className="text-lg" />
                                <Label>{t("edit")}</Label>
                              </Dropdown.Item>
                              <Dropdown.Item id="toggle" textValue={t(toggle)}>
                                <ToggleIcon className="text-lg" />
                                <Label>{t(toggle)}</Label>
                              </Dropdown.Item>
                              <Dropdown.Item id="delete" variant="danger" textValue={t("delete")}>
                                <TablerTrash className="text-lg text-danger" />
                                <Label>{t("delete")}</Label>
                              </Dropdown.Item>
                            </Dropdown.Menu>
                          </Dropdown.Popover>
                        </Dropdown>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      <p role="status" className="mt-3 text-xs text-[var(--bh-muted)]">
        {busy ? t("working") : message || (isFiltered ? t("dragDisabled") : "")}
      </p>

      {editing !== undefined && (
        <Editor
          project={editing}
          order={editing ? (positionById.get(editing.id) ?? 1) : ordered.length + 1}
          maxOrder={editing ? ordered.length : ordered.length + 1}
          mutate={mutate}
          close={(saved) => {
            setEditing(undefined);
            if (saved) {
              setDraft(null);
              setMessage(t("success"));
              setQuery("");
              setFilter("all");
            }
          }}
        />
      )}

      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !busy) {
                setDeleting(null);
                setError("");
              }
            }}
          >
            <AlertDialog.Container>
              <AlertDialog.Dialog>
                <AlertDialog.Header>
                  <AlertDialog.Heading>{t("delete")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-[var(--bh-ink-2)]">
                    {t("confirm", { name: projectCopy(deleting, locale).name })}
                  </p>
                  {error && (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {error}
                    </p>
                  )}
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="secondary" isDisabled={busy}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    isPending={busy}
                    onPress={() => void action(deleting, "confirm")}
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
