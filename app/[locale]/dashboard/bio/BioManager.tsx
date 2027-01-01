"use client";

import "@/components/blog/post-prose.scss";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertDialog, Button, Spinner } from "@heroui/react";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { renderPostPreview } from "@/app/actions/posts";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { Tooltip } from "@/components/Tooltip";
import { BadgePopover } from "@/components/editor/BadgePopover";
import {
  IconCheck,
  IconColumns,
  IconEye,
  IconMarkdown,
  IconSparkles,
} from "@/components/editor/EditorIcons";
import { ImagePopover } from "@/components/editor/ImagePopover";
import { SourceEditor } from "@/components/editor/SourceEditor";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";
import { PostImageUploadError, uploadPostImage } from "@/components/editor/uploadPostImage";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import TablerReload from "@/components/Icons/TablerReload";
import TablerX from "@/components/Icons/TablerX";
import {
  HOME_BIO_MAX_LENGTH,
  isDefaultHomeBio,
  normalizeBioMarkdown,
  type HomeBioConfig,
  type HomeBioLocale,
} from "@/lib/bio";
import { serializeInlineBadge } from "@/lib/inline-badges";
import { Link, useRouter } from "@/navigation";
import { resetHomeBioAction, saveHomeBioAction } from "./actions";

type EditorMode = "wysiwyg" | "split" | "preview" | "source";
type SplitLeftMode = "wysiwyg" | "source";

const MODE_STORAGE_KEY = "bh8ga:bio-editor-mode";
const PILL_SPRING = { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.8 };

function countWords(markdown: string): number {
  const plain = markdown.replace(/```[\s\S]*?```/g, " ").replace(/[#>*`[\]()_~|-]/g, " ");
  const latin = plain.match(/[a-zA-Z0-9]+/g)?.length ?? 0;
  const cjk = plain.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)?.length ?? 0;
  return latin + cjk;
}

type BioManagerProps = {
  initialBio: HomeBioConfig;
  initialLocale: HomeBioLocale;
  initialPreviewHtml: HomeBioConfig;
};

export default function BioManager({
  initialBio,
  initialLocale,
  initialPreviewHtml,
}: BioManagerProps) {
  const t = useTranslations("dash.bio");
  const tEditor = useTranslations("postEditor");
  const router = useRouter();

  const [saved, setSaved] = useState<HomeBioConfig>(initialBio);
  const [draft, setDraft] = useState<HomeBioConfig>(initialBio);
  const [activeLocale, setActiveLocale] = useState<HomeBioLocale>(initialLocale);
  const [mode, setMode] = useState<EditorMode>("wysiwyg");
  const [splitLeftMode, setSplitLeftMode] = useState<SplitLeftMode>("wysiwyg");
  const [editorRevision, setEditorRevision] = useState(0);

  const [previewHtmlByLocale, setPreviewHtmlByLocale] = useState<HomeBioConfig>(initialPreviewHtml);
  const [previewRevision, setPreviewRevision] = useState(1);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const previewSeqRef = useRef(0);
  const lastPreviewedMarkdownRef = useRef<HomeBioConfig>({
    zh: initialBio.zh,
    en: initialBio.en,
  });

  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const savingRef = useRef(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [isMac, setIsMac] = useState(false);

  // Source-mode image & badge picker callbacks
  const [sourceImageInsertFn, setSourceImageInsertFn] = useState<
    ((url: string, alt: string) => void) | null
  >(null);
  const [sourceBadgeInsertFn, setSourceBadgeInsertFn] = useState<
    ((directive: string) => void) | null
  >(null);

  const activeMarkdown = draft[activeLocale];
  const zhDirty = normalizeBioMarkdown(draft.zh) !== normalizeBioMarkdown(saved.zh);
  const enDirty = normalizeBioMarkdown(draft.en) !== normalizeBioMarkdown(saved.en);
  const isDirty = zhDirty || enDirty;
  const isDefaultState = isDefaultHomeBio(draft) && isDefaultHomeBio(saved);
  const isActiveEmpty = normalizeBioMarkdown(activeMarkdown).length === 0;
  const isActiveTooLong = normalizeBioMarkdown(activeMarkdown).length > HOME_BIO_MAX_LENGTH;
  const isAnyTooLong =
    normalizeBioMarkdown(draft.zh).length > HOME_BIO_MAX_LENGTH ||
    normalizeBioMarkdown(draft.en).length > HOME_BIO_MAX_LENGTH;
  const wordCount = useMemo(() => countWords(activeMarkdown), [activeMarkdown]);

  // Restore editor mode & platform shortcut hints on mount
  useEffect(() => {
    try {
      const storedMode = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (
        storedMode === "wysiwyg" ||
        storedMode === "split" ||
        storedMode === "preview" ||
        storedMode === "source"
      ) {
        setMode(storedMode);
      }
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
  }, []);

  // Warn before closing/reloading tab when there are unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Debounced server-side preview via exact blog renderer (renderPostPreview -> lib/md2html.ts)
  useEffect(() => {
    if (mode !== "preview" && mode !== "split") {
      setIsRenderingPreview(false);
      return;
    }

    if (lastPreviewedMarkdownRef.current[activeLocale] === activeMarkdown) {
      setIsRenderingPreview(false);
      return;
    }

    if (normalizeBioMarkdown(activeMarkdown).length === 0) {
      lastPreviewedMarkdownRef.current[activeLocale] = activeMarkdown;
      setPreviewHtmlByLocale((prev) => ({ ...prev, [activeLocale]: "" }));
      setPreviewRevision((prev) => prev + 1);
      setIsRenderingPreview(false);
      return;
    }

    const seq = ++previewSeqRef.current;
    setIsRenderingPreview(true);

    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderPostPreview(activeMarkdown);
        if (seq === previewSeqRef.current) {
          lastPreviewedMarkdownRef.current[activeLocale] = activeMarkdown;
          setPreviewHtmlByLocale((prev) => ({ ...prev, [activeLocale]: rendered.html }));
          setPreviewRevision((prev) => prev + 1);
        }
      } catch {
        // Keep previous preview visible on transient failure.
      } finally {
        if (seq === previewSeqRef.current) {
          setIsRenderingPreview(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      previewSeqRef.current += 1;
      setIsRenderingPreview(false);
    };
  }, [activeLocale, activeMarkdown, mode]);

  const handleModeChange = (next: EditorMode) => {
    if (next === mode) return;
    setMode(next);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

  const handleMarkdownChange = useCallback(
    (nextMarkdown: string) => {
      setNotice(null);
      setError(null);
      setDraft((prev) =>
        prev[activeLocale] === nextMarkdown ? prev : { ...prev, [activeLocale]: nextMarkdown },
      );
    },
    [activeLocale],
  );

  const handleUploadImage = useCallback(
    async (file: File): Promise<{ url: string; alt: string } | null> => {
      setError(null);
      try {
        const result = await uploadPostImage(file, (progress) => {
          setUploadStatus(tEditor("status.uploading_image", { progress }));
        });
        const completeText = tEditor("status.upload_complete");
        setUploadStatus(completeText);
        window.setTimeout(() => {
          setUploadStatus((prev) => (prev === completeText ? null : prev));
        }, 1800);
        return result;
      } catch (cause) {
        setUploadStatus(null);
        if (cause instanceof PostImageUploadError) {
          if (cause.code === "invalid_type") {
            setError(tEditor("status.upload_invalid_type"));
          } else if (cause.code === "too_large") {
            setError(tEditor("status.upload_too_large"));
          } else {
            setError(tEditor("status.upload_failed"));
          }
        } else {
          setError(tEditor("status.upload_failed"));
        }
        return null;
      }
    },
    [tEditor],
  );

  const handleSave = useCallback(async () => {
    if (savingRef.current || isSaving || isResetting || !isDirty) return;
    setNotice(null);
    setError(null);

    if (
      normalizeBioMarkdown(draft.zh).length > HOME_BIO_MAX_LENGTH ||
      normalizeBioMarkdown(draft.en).length > HOME_BIO_MAX_LENGTH
    ) {
      setError(t("too_long", { max: HOME_BIO_MAX_LENGTH.toLocaleString() }));
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      const result = await saveHomeBioAction(draft);
      if (result.ok) {
        const fallbackApplied =
          normalizeBioMarkdown(draft.zh) !== normalizeBioMarkdown(result.bio.zh) ||
          normalizeBioMarkdown(draft.en) !== normalizeBioMarkdown(result.bio.en);
        setSaved(result.bio);
        setDraft(result.bio);
        if (fallbackApplied) {
          setEditorRevision((prev) => prev + 1);
        }
        setLastSavedAt(dayjs().tz(DEFAULT_TIME_ZONE).format("HH:mm"));
        setNotice(t("saved"));
        router.refresh();
      } else if (result.error === "too_long") {
        setError(t("too_long", { max: HOME_BIO_MAX_LENGTH.toLocaleString() }));
      } else {
        setError(t(result.error));
      }
    } catch {
      setError(t("error"));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [draft, isDirty, isResetting, isSaving, router, t]);

  const handleResetConfirm = async () => {
    if (isSaving || isResetting) return;
    setNotice(null);
    setError(null);
    setIsResetting(true);
    try {
      const result = await resetHomeBioAction();
      if (result.ok) {
        setSaved(result.bio);
        setDraft(result.bio);
        setEditorRevision((prev) => prev + 1);
        setResetDialogOpen(false);
        setLastSavedAt(dayjs().tz(DEFAULT_TIME_ZONE).format("HH:mm"));
        setNotice(t("reset_done"));
        router.refresh();
      } else if (result.error === "too_long") {
        setError(t("too_long", { max: HOME_BIO_MAX_LENGTH.toLocaleString() }));
      } else {
        setError(t(result.error));
      }
    } catch {
      setError(t("error"));
    } finally {
      setIsResetting(false);
    }
  };

  // Global Mod+S shortcut to save from any mode
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (isDirty && !isSaving && !isResetting) {
          void handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, isDirty, isResetting, isSaving]);

  const localeTabs: { key: HomeBioLocale; label: string; dirty: boolean }[] = [
    { key: "zh", label: t("locale_zh"), dirty: zhDirty },
    { key: "en", label: t("locale_en"), dirty: enDirty },
  ];

  const modeTabs: {
    key: EditorMode;
    label: string;
    icon: React.ReactNode;
    desktopOnly?: boolean;
  }[] = [
    {
      key: "wysiwyg",
      label: t("modes.wysiwyg"),
      icon: <IconSparkles className="size-3.5" />,
    },
    {
      key: "split",
      label: t("modes.split"),
      icon: <IconColumns className="size-3.5" />,
      desktopOnly: true,
    },
    {
      key: "preview",
      label: t("modes.preview"),
      icon: <IconEye className="size-3.5" />,
    },
    {
      key: "source",
      label: t("modes.source"),
      icon: <IconMarkdown className="size-3.5" />,
    },
  ];

  const heroHeadingSlot = (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[30px] leading-[1.2] font-semibold tracking-[-0.025em] text-[var(--bh-ink)] sm:text-[34px]">
        Timothy Yin
      </h2>
      <span className="rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] uppercase text-[var(--bh-muted)]">
        {activeLocale}
      </span>
    </div>
  );

  const renderHeroPreview = (compactPadding = false) => (
    <div
      className={`mx-auto w-full max-w-[44rem] px-5 sm:px-6 ${
        compactPadding ? "py-8 sm:py-9" : "py-10 sm:py-12"
      }`}
    >
      <section aria-label="Introduction" className="space-y-6 sm:space-y-7">
        <div className="flex items-center">
          <h2 className="text-[30px] leading-[1.2] font-semibold tracking-[-0.025em] text-[var(--bh-ink)] sm:text-[34px]">
            Timothy Yin
          </h2>
        </div>

        {isActiveEmpty ? (
          <p className="rounded-lg border border-dashed border-[var(--bh-line-strong)] bg-[var(--bh-subtle)]/50 px-4 py-3 text-xs leading-relaxed text-[var(--bh-muted)]">
            {t("empty_fallback_hint")}
          </p>
        ) : (
          <PostContentEnhancer revision={`${activeLocale}-${previewRevision}`} externalLinksNewTab>
            <div
              lang={activeLocale}
              className="post-prose home-bio-prose"
              dangerouslySetInnerHTML={{ __html: previewHtmlByLocale[activeLocale] }}
            />
          </PostContentEnhancer>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-5">
      <DashboardPageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <span className="mr-1 hidden items-center gap-1.5 text-xs tabular-nums text-[var(--bh-muted)] sm:inline-flex">
              {uploadStatus ? (
                <span className="text-[var(--bh-ink)]">{uploadStatus}</span>
              ) : isSaving ? (
                <>
                  <Spinner size="sm" />
                  <span>{t("saving")}</span>
                </>
              ) : isDirty ? (
                <>
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--bh-ink)]" />
                  <span>{t("unsaved")}</span>
                </>
              ) : lastSavedAt ? (
                <>
                  <IconCheck className="size-3.5 text-[var(--bh-rx)]" />
                  <span>{t("saved_at", { time: lastSavedAt })}</span>
                </>
              ) : null}
            </span>

            <Link
              href="/"
              prefetch
              className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] px-3 text-[13px] font-medium text-[var(--bh-item)] transition-colors hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
            >
              <span>{t("view_home")}</span>
              <TablerArrowUpRight
                aria-hidden="true"
                className="size-[14px] text-[var(--bh-muted)] transition-transform duration-150 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] group-hover:text-[var(--bh-item-hover)]"
              />
            </Link>

            <Button
              variant="secondary"
              isDisabled={isSaving || isResetting || isDefaultState}
              onPress={() => setResetDialogOpen(true)}
            >
              <TablerReload className="text-base" />
              <span>{t("reset")}</span>
            </Button>

            <Button
              variant="primary"
              isPending={isSaving}
              isDisabled={!isDirty || isResetting || isAnyTooLong}
              onPress={() => void handleSave()}
            >
              <TablerDeviceFloppy className="text-lg" />
              <span>{t("save")}</span>
            </Button>
          </>
        }
      />

      {(notice || error) && (
        <div className="flex items-center justify-between gap-3">
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : (
            <p role="status" className="text-sm text-[var(--bh-rx)]">
              {notice}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
            aria-label={t("reset_dialog.cancel")}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-[var(--bh-muted)] hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)]"
          >
            <TablerX className="size-3.5" />
          </button>
        </div>
      )}

      {/* Unified Bio Studio Card */}
      <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-bg)]">
        {/* Control Bar: Language Switcher + Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-xl border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/55 px-3.5 py-2.5 sm:px-4">
          {/* Language Switcher Pills */}
          <div
            role="tablist"
            aria-label={t("locale_switcher")}
            className="inline-flex items-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5"
          >
            {localeTabs.map((tab) => {
              const isActive = activeLocale === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => setActiveLocale(tab.key)}
                  className={`relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs whitespace-nowrap transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] ${
                    isActive
                      ? "font-medium text-[var(--bh-ink)]"
                      : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="bio-locale-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)]"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span>{tab.label}</span>
                    {tab.dirty && (
                      <Tooltip content={t("unsaved")}>
                        <span
                          aria-label={t("unsaved")}
                          className="size-1.5 shrink-0 rounded-full bg-[var(--bh-ink)]"
                        />
                      </Tooltip>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Mode Switcher Pills */}
          <nav
            aria-label={t("mode_switcher")}
            className="inline-flex items-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5"
          >
            {modeTabs.map((tab) => {
              const isActive = mode === tab.key;
              return (
                <Tooltip key={tab.key} content={tab.label} hideAbove="sm">
                  <button
                    type="button"
                    aria-pressed={isActive}
                    aria-label={tab.label}
                    onClick={() => handleModeChange(tab.key)}
                    className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] sm:px-2.5 ${
                      tab.desktopOnly ? "hidden lg:inline-flex" : ""
                    } ${
                      isActive
                        ? "font-medium text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="bio-mode-pill"
                        transition={PILL_SPRING}
                        className="absolute inset-0 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)]"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {tab.icon}
                      <span className="hidden sm:inline">{tab.label}</span>
                    </span>
                  </button>
                </Tooltip>
              );
            })}
          </nav>
        </div>

        {/* Workspace Body */}
        <div className="relative">
          {/* WYSIWYG Mode (Default) */}
          {mode === "wysiwyg" && (
            <WysiwygEditor
              key={`bio-wysiwyg-${activeLocale}-${editorRevision}`}
              value={activeMarkdown}
              onChange={handleMarkdownChange}
              onSave={() => void handleSave()}
              onUploadImage={handleUploadImage}
              placeholder={t("editor_placeholder")}
              toolbarTopClass="top-14"
              canvasClassName="mx-auto w-full max-w-[44rem] px-5 pt-8 pb-14 sm:px-6 sm:pt-10"
              proseClassName="home-bio-prose bh-wysiwyg-prose--compact mt-6 sm:mt-7"
              contentLang={activeLocale}
              headerSlot={heroHeadingSlot}
            />
          )}

          {/* Split Mode (Desktop side-by-side Editor + Live Homepage Preview) */}
          {mode === "split" && (
            <div className="grid grid-cols-1 lg:h-[min(70vh,720px)] lg:min-h-[500px] lg:grid-cols-2">
              {/* Left Pane: Visual or Source Editor */}
              <div
                data-lenis-prevent=""
                className="dash-scroll flex min-w-0 flex-col border-b border-[var(--bh-line)] lg:h-full lg:overflow-y-auto lg:border-r lg:border-b-0"
              >
                <div className="sticky top-0 z-30 flex h-9 shrink-0 items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/85 px-4 text-[11px] backdrop-blur-sm">
                  <span className="font-medium text-[var(--bh-muted)]">
                    {tEditor("canvas.split_editor_label")}
                  </span>
                  <div className="inline-flex rounded-sm border border-[var(--bh-line)] bg-[var(--bh-bg)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setSplitLeftMode("wysiwyg")}
                      className={`cursor-pointer rounded-xs px-2 py-0.5 text-[11px] transition-colors ${
                        splitLeftMode === "wysiwyg"
                          ? "bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                          : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                      }`}
                    >
                      {tEditor("canvas.split_toggle_wysiwyg")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitLeftMode("source")}
                      className={`cursor-pointer rounded-xs px-2 py-0.5 text-[11px] transition-colors ${
                        splitLeftMode === "source"
                          ? "bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                          : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                      }`}
                    >
                      {tEditor("canvas.split_toggle_source")}
                    </button>
                  </div>
                </div>

                {splitLeftMode === "wysiwyg" ? (
                  <WysiwygEditor
                    key={`bio-split-wysiwyg-${activeLocale}-${editorRevision}`}
                    value={activeMarkdown}
                    onChange={handleMarkdownChange}
                    onSave={() => void handleSave()}
                    onUploadImage={handleUploadImage}
                    placeholder={t("editor_placeholder")}
                    toolbarTopClass="top-9"
                    canvasClassName="mx-auto w-full max-w-[44rem] px-5 pt-7 pb-14 sm:px-6"
                    proseClassName="home-bio-prose bh-wysiwyg-prose--compact mt-6 sm:mt-7"
                    contentLang={activeLocale}
                    headerSlot={heroHeadingSlot}
                  />
                ) : (
                  <SourceEditor
                    key={`bio-split-source-${activeLocale}-${editorRevision}`}
                    value={activeMarkdown}
                    onChange={handleMarkdownChange}
                    onSave={() => void handleSave()}
                    onUploadImage={handleUploadImage}
                    onOpenImagePicker={(insertFn) => setSourceImageInsertFn(() => insertFn)}
                    onOpenBadgePicker={(insertFn) => setSourceBadgeInsertFn(() => insertFn)}
                    placeholder={t("source_placeholder")}
                    toolbarTopClass="top-9"
                    className="bh-source-editor--compact flex-1"
                  />
                )}
              </div>

              {/* Right Pane: Faithful Homepage Preview */}
              <div
                data-lenis-prevent=""
                className="dash-scroll min-w-0 bg-[var(--bh-bg)] lg:h-full lg:overflow-y-auto"
              >
                <div className="sticky top-0 z-30 flex h-9 shrink-0 items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/85 px-4 text-[11px] text-[var(--bh-muted)] backdrop-blur-sm">
                  <span className="font-medium">{t("preview_label")}</span>
                  <div className="flex items-center gap-2">
                    {isRenderingPreview && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--bh-muted)]">
                        <Spinner size="sm" />
                        <span>{tEditor("status.rendering_preview")}</span>
                      </span>
                    )}
                    <span className="font-mono text-[10px]">/{activeLocale}</span>
                  </div>
                </div>
                {renderHeroPreview(true)}
              </div>
            </div>
          )}

          {/* Full Homepage Preview Mode */}
          {mode === "preview" && (
            <div className="min-h-[22rem]">
              <div className="flex h-9 items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/40 px-4 text-[11px] text-[var(--bh-muted)]">
                <span className="font-medium">{t("preview_label")}</span>
                <div className="flex items-center gap-2">
                  {isRenderingPreview && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--bh-muted)]">
                      <Spinner size="sm" />
                      <span>{tEditor("status.rendering_preview")}</span>
                    </span>
                  )}
                  <span className="font-mono text-[10px]">/{activeLocale}</span>
                </div>
              </div>
              {renderHeroPreview(false)}
            </div>
          )}

          {/* Markdown Source Mode (CodeMirror 6) */}
          {mode === "source" && (
            <SourceEditor
              key={`bio-source-${activeLocale}-${editorRevision}`}
              value={activeMarkdown}
              onChange={handleMarkdownChange}
              onSave={() => void handleSave()}
              onUploadImage={handleUploadImage}
              onOpenImagePicker={(insertFn) => setSourceImageInsertFn(() => insertFn)}
              onOpenBadgePicker={(insertFn) => setSourceBadgeInsertFn(() => insertFn)}
              placeholder={t("source_placeholder")}
              toolbarTopClass="top-14"
              className="bh-source-editor--compact"
            />
          )}
        </div>

        {/* Slim Bottom Status Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-[var(--bh-line)] bg-[var(--bh-subtle)]/45 px-4 py-2 text-[11px] text-[var(--bh-muted)]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
            <span>{t("word_count", { count: wordCount })}</span>
            <span aria-hidden="true" className="opacity-40">
              ·
            </span>
            <span className={isActiveTooLong ? "font-medium text-danger" : undefined}>
              {t("char_count", {
                count: activeMarkdown.length.toLocaleString(),
                max: HOME_BIO_MAX_LENGTH.toLocaleString(),
              })}
            </span>
            {isActiveEmpty && (
              <>
                <span aria-hidden="true" className="hidden opacity-40 sm:inline">
                  ·
                </span>
                <span className="text-[var(--bh-ink-2)]">{t("empty_fallback_hint")}</span>
              </>
            )}
          </div>

          <div className="hidden items-center gap-3 sm:flex">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded-xs border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                {isMac ? "⌘S" : "Ctrl S"}
              </kbd>
              <span>{t("shortcut_save")}</span>
            </span>
            {mode !== "preview" && (
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded-xs border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                  {isMac ? "⌘K" : "Ctrl K"}
                </kbd>
                <span>{t("shortcut_link")}</span>
              </span>
            )}
          </div>
        </footer>
      </div>

      {/* Source-Mode Image Picker Popover */}
      <ImagePopover
        isOpen={Boolean(sourceImageInsertFn)}
        onUploadFile={async (file) => {
          const uploaded = await handleUploadImage(file);
          if (uploaded && sourceImageInsertFn) {
            sourceImageInsertFn(uploaded.url, uploaded.alt);
          }
        }}
        onInsertUrl={(url, alt) => {
          sourceImageInsertFn?.(url, alt);
        }}
        onClose={() => setSourceImageInsertFn(null)}
      />

      {/* Source-Mode Inline Badge Picker Popover */}
      <BadgePopover
        state={sourceBadgeInsertFn ? { initialKind: "gh" } : null}
        onApply={(data) => {
          const directive = serializeInlineBadge(data);
          if (directive) {
            sourceBadgeInsertFn?.(directive);
          }
          setSourceBadgeInsertFn(null);
        }}
        onClose={() => setSourceBadgeInsertFn(null)}
      />

      {/* Reset to Default Confirmation AlertDialog */}
      <AlertDialog>
        <AlertDialog.Backdrop
          isOpen={resetDialogOpen}
          isDismissable={!isResetting}
          onOpenChange={(open) => {
            if (!isResetting) setResetDialogOpen(open);
          }}
        >
          <AlertDialog.Container placement="center">
            <AlertDialog.Dialog className="sm:max-w-md">
              <AlertDialog.Header>
                <AlertDialog.Heading>{t("reset_dialog.title")}</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p className="text-sm leading-relaxed text-[var(--bh-ink-2)]">
                  {t("reset_dialog.body")}
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={isResetting}
                  onPress={() => setResetDialogOpen(false)}
                >
                  {t("reset_dialog.cancel")}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  isPending={isResetting}
                  onPress={() => void handleResetConfirm()}
                >
                  {t("reset_dialog.confirm")}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </div>
  );
}
