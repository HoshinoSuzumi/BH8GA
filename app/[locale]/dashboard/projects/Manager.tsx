"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertDialog,
  Button,
  Chip,
  Dropdown,
  Input,
  Label,
  ListBox,
  Select,
  Table,
  TextField,
} from "@heroui/react";
import { noto_sc, saira } from "@/app/[locale]/fonts";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerDotsVertical from "@/components/Icons/TablerDotsVertical";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerTrash from "@/components/Icons/TablerTrash";
import { ProjectIcon } from "@/components/ProjectIcon";
import { projectCopy, type Project } from "@/lib/projects";
import type { changeProject } from "./actions";
import Editor from "./Editor";

type Props = { projects: Project[]; mutate: typeof changeProject };
export default function Manager({ projects, mutate }: Props) {
  const t = useTranslations("dash.projects");
  const common = useTranslations("dash.cards");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const [editing, setEditing] = useState<Project | null | undefined>();
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const items = projects.filter((p) => {
    const matches = !filters.length || filters.includes(p.hidden ? "hidden" : "visible");
    const text = [p.href, ...Object.values(p.translations).flatMap((c) => [c.name, c.desc])].join(
      " ",
    );
    return matches && text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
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
    <div className={noto_sc.className}>
      <h1 className={`mb-4 text-2xl font-semibold ${saira.className}`}>{t("title")}</h1>
      <div className="mb-4 flex items-end justify-between gap-3">
        <TextField
          className="w-full min-w-0 sm:max-w-[44%]"
          name="search"
          value={query}
          onChange={setQuery}
        >
          <Label className="sr-only">{t("search")}</Label>
          <span className="relative block">
            <Input className="pl-9" placeholder={t("search")} />
            <TablerSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl text-muted" />
          </span>
        </TextField>
        <div className="flex gap-3">
          <Select
            aria-label={common("status_filter")}
            className="hidden w-[168px] sm:inline-flex"
            placeholder={common("status_filter")}
            selectionMode="multiple"
            value={filters}
            onChange={(v) => setFilters((v as string[] | null) ?? [])}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox selectionMode="multiple">
                {(["visible", "hidden"] as const).map((key) => (
                  <ListBox.Item key={key} id={key} textValue={t(key)}>
                    {t(key)}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
          <Button isDisabled={busy} onPress={() => open(null)}>
            <TablerPlus className="text-xl" />
            {t("create")}
          </Button>
        </div>
      </div>
      {error && !deleting && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}
      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={t("title")}>
            <Table.Header>
              <Table.Column isRowHeader>{t("name")}</Table.Column>
              <Table.Column className="hidden md:table-cell">{t("href")}</Table.Column>
              <Table.Column>{common("status")}</Table.Column>
              <Table.Column className="text-right">{common("actions")}</Table.Column>
            </Table.Header>
            <Table.Body
              renderEmptyState={() => (
                <div className="flex h-32 items-center justify-center text-muted">
                  {t(projects.length ? "noResults" : "empty")}
                </div>
              )}
            >
              {items.map((project) => {
                const copy = projectCopy(project, locale);
                const toggle = project.hidden ? "show" : "hide";
                const ToggleIcon = project.hidden ? TablerPlay : TablerPause;
                const label = common("row_actions", { name: copy.name });
                return (
                  <Table.Row id={project.id} key={project.id} textValue={copy.name}>
                    <Table.Cell>
                      <div className="flex items-center gap-3">
                        <div className="size-10 shrink-0">
                          <ProjectIcon icon={project.icon} thumbhash={project.thumbhash} />
                        </div>
                        <div className="min-w-0 max-w-[38vw] whitespace-normal wrap-anywhere">
                          <div className="font-medium">{copy.name}</div>
                          <div className="hidden text-xs text-muted sm:line-clamp-2">
                            {copy.desc}
                          </div>
                        </div>
                      </div>
                    </Table.Cell>
                    <Table.Cell className="hidden md:table-cell">
                      <a
                        className="block max-w-[22vw] truncate text-sm text-muted hover:underline"
                        href={project.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {project.href} ↗
                      </a>
                    </Table.Cell>
                    <Table.Cell>
                      <Chip size="sm" variant="soft" color={project.hidden ? "default" : "success"}>
                        {t(project.hidden ? "hidden" : "visible")}
                      </Chip>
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
                            <TablerDotsVertical className="text-xl text-muted" />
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
      <p role="status" className="mt-3 text-sm text-muted">
        {busy ? t("working") : message}
      </p>
      {editing !== undefined && (
        <Editor
          project={editing}
          mutate={mutate}
          close={(saved) => {
            setEditing(undefined);
            if (saved) {
              setMessage(t("success"));
              setQuery("");
              setFilters([]);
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
                  {t("confirm", { name: projectCopy(deleting, locale).name })}
                  {error && (
                    <p role="alert" className="text-danger">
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
