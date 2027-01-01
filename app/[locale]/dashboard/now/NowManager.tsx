"use client";

import { useMemo, useState } from "react";
import { AlertDialog, Button, Card, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import useSWR from "swr";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { InlineMarkdownInput } from "@/components/editor/InlineMarkdownInput";
import { NowStatusIcon } from "@/components/now/NowStatusIcon";
import { NowStatusIconPicker } from "@/components/now/NowStatusIconPicker";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerClock from "@/components/Icons/TablerClock";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerEye from "@/components/Icons/TablerEye";
import TablerEyeOff from "@/components/Icons/TablerEyeOff";
import TablerMapPin from "@/components/Icons/TablerMapPin";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerX from "@/components/Icons/TablerX";
import {
  NOW_META_FIELD_MAX_LENGTH,
  NOW_STATUS_PRESET_OPTIONS,
  type AdminNowData,
  type LocalizedNowText,
  type NowEntryDTO,
  type NowMetadataConfig,
  type NowStatusPresetOption,
} from "@/lib/now";
import { Link } from "@/navigation";
import {
  createNowEntryAction,
  deleteNowEntryAction,
  fetchAdminNowAction,
  saveNowMetadataAction,
  setNowEntryHiddenAction,
  updateNowEntryAction,
} from "./actions";
import { NowEntryEditor } from "./NowEntryEditor";

type MetaLocale = "zh" | "en";
type VisibilityFilter = "all" | "visible" | "hidden";
type LocalizedMetaKey = "statusText" | "location" | "focus" | "reading" | "playing" | "listening";

function serializeMetadata(meta: NowMetadataConfig): string {
  return JSON.stringify({
    statusPreset: meta.statusPreset,
    statusIcon: meta.statusIcon,
    statusText: meta.statusText,
    location: meta.location,
    focus: meta.focus,
    reading: meta.reading,
    playing: meta.playing,
    listening: meta.listening,
  });
}

const PRESET_LABELS_ZH = new Set(NOW_STATUS_PRESET_OPTIONS.map((item) => item.label.zh));
const PRESET_LABELS_EN = new Set(NOW_STATUS_PRESET_OPTIONS.map((item) => item.label.en));

export function NowManager({ initialData }: { initialData: AdminNowData }) {
  const t = useTranslations("dash.now");

  const { data, mutate } = useSWR<AdminNowData>("admin-now-data", () => fetchAdminNowAction(), {
    fallbackData: initialData,
    revalidateOnFocus: false,
  });

  const liveData = data ?? initialData;

  // Section 1: Metadata editor state
  const [metaLocale, setMetaLocale] = useState<MetaLocale>("zh");
  const [metadata, setMetadata] = useState<NowMetadataConfig>(initialData.metadata);
  const [savedMetaSnapshot, setSavedMetaSnapshot] = useState(() =>
    serializeMetadata(initialData.metadata),
  );
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaMessage, setMetaMessage] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);

  const isMetaDirty = useMemo(
    () => serializeMetadata(metadata) !== savedMetaSnapshot,
    [metadata, savedMetaSnapshot],
  );

  // Section 2: New timeline entry state
  const [publishing, setPublishing] = useState(false);
  const [createResetSignal, setCreateResetSignal] = useState(0);

  // Section 3: Timeline list state
  const [query, setQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<NowEntryDTO | null>(null);

  const updateLocalizedField = (field: LocalizedMetaKey, value: string) => {
    setMetaMessage(null);
    setMetaError(null);
    setMetadata((prev) => ({
      ...prev,
      [field]: {
        ...(prev[field] as LocalizedNowText),
        [metaLocale]: value,
      },
    }));
  };

  const applyStatusPreset = (preset: NowStatusPresetOption) => {
    setMetaMessage(null);
    setMetaError(null);
    setMetadata((prev) => {
      const otherLocale: MetaLocale = metaLocale === "zh" ? "en" : "zh";
      const otherText = prev.statusText[otherLocale].trim();
      const otherPresetSet = otherLocale === "zh" ? PRESET_LABELS_ZH : PRESET_LABELS_EN;
      const shouldSyncOther = !otherText || otherPresetSet.has(otherText);

      return {
        ...prev,
        statusPreset: preset.id,
        statusIcon: preset.icon,
        statusText: {
          ...prev.statusText,
          [metaLocale]: preset.label[metaLocale],
          ...(shouldSyncOther ? { [otherLocale]: preset.label[otherLocale] } : {}),
        },
      };
    });
  };

  const handleSaveMetadata = async () => {
    if (savingMeta) return;
    setSavingMeta(true);
    setMetaError(null);
    setMetaMessage(null);
    try {
      const saved = await saveNowMetadataAction(metadata);
      setMetadata(saved);
      setSavedMetaSnapshot(serializeMetadata(saved));
      setMetaMessage(t("meta_saved"));
      await mutate((current) => (current ? { ...current, metadata: saved } : current), {
        revalidate: false,
      });
    } catch {
      setMetaError(t("request_failed"));
    } finally {
      setSavingMeta(false);
    }
  };

  const handlePublishEntry = async (payload: {
    content: string;
    tag: string;
    location: string;
  }): Promise<boolean> => {
    if (publishing) return false;
    setPublishing(true);
    try {
      const created = await createNowEntryAction(payload);
      setCreateResetSignal((prev) => prev + 1);
      await mutate(
        (current) =>
          current
            ? { ...current, entries: [created, ...current.entries] }
            : { metadata, entries: [created] },
        { revalidate: false },
      );
      return true;
    } catch {
      return false;
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveEdit = async (
    id: string,
    payload: { content: string; tag: string; location: string },
  ): Promise<boolean> => {
    if (busyId) return false;
    setBusyId(id);
    setListError(null);
    try {
      const updated = await updateNowEntryAction(id, payload);
      setEditingId(null);
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                entries: current.entries.map((item) => (item.id === id ? updated : item)),
              }
            : current,
        { revalidate: false },
      );
      return true;
    } catch {
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleHidden = async (entry: NowEntryDTO) => {
    if (busyId) return;
    setBusyId(entry.id);
    setListError(null);
    try {
      const updated = await setNowEntryHiddenAction(entry.id, !entry.hidden);
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                entries: current.entries.map((item) => (item.id === entry.id ? updated : item)),
              }
            : current,
        { revalidate: false },
      );
    } catch {
      setListError(t("request_failed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting || busyId) return;
    const targetId = deleting.id;
    setBusyId(targetId);
    setListError(null);
    try {
      await deleteNowEntryAction(targetId);
      if (editingId === targetId) setEditingId(null);
      setDeleting(null);
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                entries: current.entries.filter((item) => item.id !== targetId),
              }
            : current,
        { revalidate: false },
      );
    } catch {
      setListError(t("request_failed"));
    } finally {
      setBusyId(null);
    }
  };

  const entries = liveData.entries;
  const counts = useMemo(() => {
    const hidden = entries.filter((entry) => entry.hidden).length;
    return {
      all: entries.length,
      visible: entries.length - hidden,
      hidden,
    };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      if (visibilityFilter === "visible" && entry.hidden) return false;
      if (visibilityFilter === "hidden" && !entry.hidden) return false;
      if (!normalized) return true;
      return `${entry.content} ${entry.tag} ${entry.location}`
        .toLocaleLowerCase()
        .includes(normalized);
    });
  }, [entries, query, visibilityFilter]);

  return (
    <div className="space-y-7 font-sans">
      <DashboardPageHeader
        title={t("page_title")}
        description={t("subtitle")}
        count={counts.all}
        actions={
          <Link
            href="/now"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] px-3 text-[13px] font-medium text-[var(--bh-item)] transition-colors hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)]"
          >
            <span>{t("view_live")}</span>
            <TablerArrowUpRight
              aria-hidden="true"
              className="size-[14px] text-[var(--bh-muted)] transition-transform duration-150 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] group-hover:text-[var(--bh-item-hover)]"
            />
          </Link>
        }
      />

      {/* Section 1: Configurable Status Metadata */}
      <Card className="overflow-visible border border-[var(--bh-line)] bg-[var(--bh-surface)] shadow-none">
        <Card.Header className="flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--bh-ink)]">{t("meta_title")}</h2>
            <p className="mt-0.5 text-[13px] text-[var(--bh-muted)]">{t("meta_subtitle")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={t("locale_switcher")}
              className="inline-flex rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/70 p-0.5 text-xs"
            >
              {(["zh", "en"] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  aria-pressed={metaLocale === loc}
                  onClick={() => setMetaLocale(loc)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                    metaLocale === loc
                      ? "bg-[var(--bh-surface)] text-[var(--bh-ink)] shadow-xs"
                      : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                  }`}
                >
                  {loc === "zh" ? "中文" : "English"}
                </button>
              ))}
            </div>

            <Button
              size="sm"
              isPending={savingMeta}
              isDisabled={!isMetaDirty || savingMeta}
              onPress={() => void handleSaveMetadata()}
            >
              <TablerDeviceFloppy aria-hidden="true" className="size-[15px]" />
              <span>{t("save_meta")}</span>
            </Button>
          </div>
        </Card.Header>

        <Card.Content className="space-y-5 border-t border-[var(--bh-line)] pt-5">
          {/* Top Row: Customizable Status (Icon + Inline Markdown Text) & Location */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InlineMarkdownInput
                label={t("fields.status_text")}
                value={metadata.statusText[metaLocale]}
                maxLength={NOW_META_FIELD_MAX_LENGTH}
                placeholder={t("placeholders.status_text")}
                defaultBadgeKind="badge"
                disabled={savingMeta}
                leading={
                  <NowStatusIconPicker
                    value={metadata.statusIcon}
                    disabled={savingMeta}
                    onChange={(nextIcon) => {
                      setMetaMessage(null);
                      setMetaError(null);
                      setMetadata((prev) => ({ ...prev, statusIcon: nextIcon }));
                    }}
                  />
                }
                onChange={(val) => updateLocalizedField("statusText", val)}
              />

              <InlineMarkdownInput
                label={t("fields.location")}
                value={metadata.location[metaLocale]}
                maxLength={NOW_META_FIELD_MAX_LENGTH}
                placeholder={t("placeholders.location")}
                defaultBadgeKind="badge"
                disabled={savingMeta}
                onChange={(val) => updateLocalizedField("location", val)}
              />
            </div>

            {/* Quick Status Presets (fill icon + text, freely editable afterwards) */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[11.5px] font-medium text-[var(--bh-muted)]">
                  {t("fields.preset")}
                </p>
                <span className="text-[11px] text-[var(--bh-muted)]">
                  {t("fields.preset_hint")}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {NOW_STATUS_PRESET_OPTIONS.map((preset) => {
                  const currentText = metadata.statusText[metaLocale].trim();
                  const presetLabel = preset.label[metaLocale];
                  const active =
                    (currentText === presetLabel && metadata.statusIcon === preset.icon) ||
                    (!currentText &&
                      metadata.statusPreset === preset.id &&
                      metadata.statusIcon === preset.icon);

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      disabled={savingMeta}
                      onClick={() => applyStatusPreset(preset)}
                      className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors disabled:opacity-50 ${
                        active
                          ? "border-[var(--bh-ink)]/55 bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                          : "border-[var(--bh-line)] bg-transparent text-[var(--bh-item)] hover:border-[var(--bh-line-strong)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)]"
                      }`}
                    >
                      <NowStatusIcon
                        icon={preset.icon}
                        aria-hidden="true"
                        className="size-3.5 shrink-0 opacity-75"
                      />
                      <span>{presetLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2×2 Unified Inline Markdown Metadata Inputs */}
          <div className="grid grid-cols-1 gap-4 border-t border-[var(--bh-line)] pt-5 sm:grid-cols-2">
            <InlineMarkdownInput
              label={t("fields.focus")}
              value={metadata.focus[metaLocale]}
              maxLength={NOW_META_FIELD_MAX_LENGTH}
              placeholder={t("placeholders.focus")}
              defaultBadgeKind="gh-repo"
              disabled={savingMeta}
              onChange={(val) => updateLocalizedField("focus", val)}
            />

            <InlineMarkdownInput
              label={t("fields.reading")}
              value={metadata.reading[metaLocale]}
              maxLength={NOW_META_FIELD_MAX_LENGTH}
              placeholder={t("placeholders.reading")}
              defaultBadgeKind="badge"
              disabled={savingMeta}
              onChange={(val) => updateLocalizedField("reading", val)}
            />

            <InlineMarkdownInput
              label={t("fields.playing")}
              value={metadata.playing[metaLocale]}
              maxLength={NOW_META_FIELD_MAX_LENGTH}
              placeholder={t("placeholders.playing")}
              defaultBadgeKind="steam"
              disabled={savingMeta}
              onChange={(val) => updateLocalizedField("playing", val)}
            />

            <InlineMarkdownInput
              label={t("fields.listening")}
              value={metadata.listening[metaLocale]}
              maxLength={NOW_META_FIELD_MAX_LENGTH}
              placeholder={t("placeholders.listening")}
              defaultBadgeKind="music"
              disabled={savingMeta}
              onChange={(val) => updateLocalizedField("listening", val)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--bh-muted)]">
            <span>{t("fallback_hint")}</span>
            <div className="flex items-center gap-3">
              {metaMessage && (
                <span role="status" className="text-[var(--bh-rx)]">
                  {metaMessage}
                </span>
              )}
              {metaError && (
                <span role="alert" className="text-danger">
                  {metaError}
                </span>
              )}
            </div>
          </div>
        </Card.Content>
      </Card>

      {/* Section 2: Unified Markdown Composer for New Timeline Entry */}
      <section aria-labelledby="now-composer-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="now-composer-heading" className="text-[15px] font-semibold text-[var(--bh-ink)]">
            {t("composer_title")}
          </h2>
          <span className="text-xs text-[var(--bh-muted)]">{t("markdown_hint")}</span>
        </div>

        <NowEntryEditor
          variant="create"
          layoutIdPrefix="now-create"
          resetSignal={createResetSignal}
          submitting={publishing}
          onSubmit={handlePublishEntry}
        />
      </section>

      {/* Section 3: Timeline Entries List */}
      <section aria-labelledby="now-timeline-heading" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <h2
              id="now-timeline-heading"
              className="text-[15px] font-semibold text-[var(--bh-ink)]"
            >
              {t("timeline_title")}
            </h2>
            <TextField
              className="w-full sm:w-[240px]"
              name="search-now-entries"
              value={query}
              onChange={setQuery}
            >
              <Label className="sr-only">{t("search_placeholder")}</Label>
              <span className="relative block">
                <Input className="pr-8 pl-9" placeholder={t("search_placeholder")} />
                <TablerSearch className="pointer-events-none absolute top-1/2 left-3 size-[15px] -translate-y-1/2 text-[var(--bh-muted)]" />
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
          </div>

          <DashboardFilterTabs
            ariaLabel={t("visibility_filter")}
            layoutId="now-visibility-filter"
            value={visibilityFilter}
            onChange={setVisibilityFilter}
            options={[
              { id: "all", label: t("all"), count: counts.all },
              { id: "visible", label: t("status_visible"), count: counts.visible },
              { id: "hidden", label: t("status_hidden"), count: counts.hidden },
            ]}
          />
        </div>

        {listError && !deleting && (
          <p role="alert" className="text-sm text-danger">
            {listError}
          </p>
        )}

        {filteredEntries.length === 0 ? (
          <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] px-6 py-10 text-center">
            <TablerClock aria-hidden="true" className="size-6 text-[var(--bh-muted)]/60" />
            <p className="mt-2.5 text-sm text-[var(--bh-muted)]">
              {counts.all === 0 ? t("empty") : t("no_matches")}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--bh-line)] overflow-hidden rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)]">
            {filteredEntries.map((entry) => {
              const isEditing = editingId === entry.id;
              const isRowBusy = busyId === entry.id;

              return (
                <li key={entry.id} className="px-4 py-4 sm:px-5">
                  {isEditing ? (
                    <NowEntryEditor
                      key={`edit-${entry.id}`}
                      variant="edit"
                      layoutIdPrefix={`now-edit-${entry.id}`}
                      initialContent={entry.content}
                      initialTag={entry.tag}
                      initialLocation={entry.location}
                      submitting={isRowBusy}
                      onCancel={() => setEditingId(null)}
                      onSubmit={(payload) => handleSaveEdit(entry.id, payload)}
                    />
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="inline-flex h-5 items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[11px] leading-none font-medium text-[var(--bh-ink-2)]">
                            <span
                              aria-hidden="true"
                              className={`size-1.5 rounded-full ${
                                entry.hidden ? "bg-amber-500" : "bg-[var(--bh-rx)]"
                              }`}
                            />
                            <span>{entry.hidden ? t("status_hidden") : t("status_visible")}</span>
                          </span>

                          <time
                            dateTime={entry.createdAt}
                            className="text-xs tabular-nums text-[var(--bh-muted)]"
                          >
                            {dayjs(entry.createdAt)
                              .tz(DEFAULT_TIME_ZONE)
                              .format("YYYY-MM-DD HH:mm")}
                          </time>

                          {entry.tag && (
                            <span className="inline-flex h-5 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[11px] leading-none text-[var(--bh-ink-2)]">
                              {entry.tag}
                            </span>
                          )}

                          {entry.location && (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--bh-muted)]">
                              <TablerMapPin aria-hidden="true" className="size-3 shrink-0" />
                              <span>{entry.location}</span>
                            </span>
                          )}
                        </div>

                        {entry.html ? (
                          <PostContentEnhancer revision={entry.updatedAt} externalLinksNewTab>
                            <div
                              className={`post-prose now-entry-prose ${
                                entry.hidden ? "opacity-60" : ""
                              }`}
                              dangerouslySetInnerHTML={{ __html: entry.html }}
                            />
                          </PostContentEnhancer>
                        ) : (
                          <p
                            className={`whitespace-pre-wrap break-words text-[13.5px] leading-[1.7] ${
                              entry.hidden ? "text-[var(--bh-muted)]" : "text-[var(--bh-ink-2)]"
                            }`}
                          >
                            {entry.content}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          isDisabled={Boolean(busyId)}
                          className="h-8 text-xs text-[var(--bh-item)] hover:text-[var(--bh-item-hover)]"
                          onPress={() => {
                            setListError(null);
                            setEditingId(entry.id);
                          }}
                        >
                          <TablerEdit aria-hidden="true" className="size-[15px]" />
                          <span>{t("edit")}</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          isDisabled={Boolean(busyId)}
                          isPending={isRowBusy}
                          className="h-8 text-xs text-[var(--bh-item)] hover:text-[var(--bh-item-hover)]"
                          onPress={() => void handleToggleHidden(entry)}
                        >
                          {entry.hidden ? (
                            <>
                              <TablerEye aria-hidden="true" className="size-[15px]" />
                              <span>{t("unhide")}</span>
                            </>
                          ) : (
                            <>
                              <TablerEyeOff aria-hidden="true" className="size-[15px]" />
                              <span>{t("hide")}</span>
                            </>
                          )}
                        </Button>

                        <Button
                          size="sm"
                          variant="ghost"
                          isDisabled={Boolean(busyId)}
                          className="h-8 text-xs text-danger"
                          onPress={() => {
                            setListError(null);
                            setDeleting(entry);
                          }}
                        >
                          <TablerTrash aria-hidden="true" className="size-[15px]" />
                          <span>{t("delete")}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Permanent Delete Confirmation Dialog */}
      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !busyId) {
                setDeleting(null);
                setListError(null);
              }
            }}
          >
            <AlertDialog.Container>
              <AlertDialog.Dialog className="border border-[var(--bh-line)] bg-[var(--bh-surface)] font-sans sm:max-w-md">
                <AlertDialog.Header>
                  <AlertDialog.Heading>{t("delete_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="space-y-3">
                  <p className="text-sm leading-relaxed text-[var(--bh-ink-2)]">
                    {t("delete_confirm")}
                  </p>
                  <blockquote className="line-clamp-3 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/60 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words text-[var(--bh-muted)]">
                    {deleting.content}
                  </blockquote>
                  {listError && (
                    <p role="alert" className="text-xs text-danger">
                      {listError}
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
                    onPress={() => void handleConfirmDelete()}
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
