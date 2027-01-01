"use client";

import "@/components/blog/post-prose.scss";
import "@/app/[locale]/now/now.scss";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Spinner } from "@heroui/react";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { renderPostPreview } from "@/app/actions/posts";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { Tooltip } from "@/components/Tooltip";
import { BadgePopover } from "@/components/editor/BadgePopover";
import { IconEye, IconMarkdown, IconSparkles } from "@/components/editor/EditorIcons";
import { ImagePopover } from "@/components/editor/ImagePopover";
import { SourceEditor } from "@/components/editor/SourceEditor";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";
import { PostImageUploadError, uploadPostImage } from "@/components/editor/uploadPostImage";
import TablerMapPin from "@/components/Icons/TablerMapPin";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import { serializeInlineBadge } from "@/lib/inline-badges";
import { NOW_ENTRY_MAX_LENGTH, NOW_LOCATION_MAX_LENGTH, NOW_TAG_MAX_LENGTH } from "@/lib/now";

type EditorMode = "wysiwyg" | "preview" | "source";

const PILL_SPRING = { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.8 };
const MODE_STORAGE_KEY = "bh8ga:now-editor-mode";

function countWords(markdown: string): number {
  const plain = markdown.replace(/```[\s\S]*?```/g, " ").replace(/[#>*`[\]()_~|-]/g, " ");
  const latin = plain.match(/[a-zA-Z0-9]+/g)?.length ?? 0;
  const cjk = plain.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)?.length ?? 0;
  return latin + cjk;
}

export interface NowEntryEditorProps {
  variant: "create" | "edit";
  layoutIdPrefix: string;
  initialContent?: string;
  initialTag?: string;
  initialLocation?: string;
  resetSignal?: number;
  submitting?: boolean;
  onCancel?: () => void;
  onSubmit: (payload: { content: string; tag: string; location: string }) => Promise<boolean>;
}

export function NowEntryEditor({
  variant,
  layoutIdPrefix,
  initialContent = "",
  initialTag = "",
  initialLocation = "",
  resetSignal = 0,
  submitting = false,
  onCancel,
  onSubmit,
}: NowEntryEditorProps) {
  const t = useTranslations("dash.now");
  const tEditor = useTranslations("postEditor");

  const [content, setContent] = useState(initialContent);
  const [tag, setTag] = useState(initialTag);
  const [location, setLocation] = useState(initialLocation);
  const [mode, setMode] = useState<EditorMode>("wysiwyg");
  const [editorRevision, setEditorRevision] = useState(0);
  const [isMac, setIsMac] = useState(false);

  const [previewHtml, setPreviewHtml] = useState("");
  const [previewRevision, setPreviewRevision] = useState(0);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const previewSeqRef = useRef(0);
  const lastPreviewedRef = useRef<string | null>(null);

  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Source-mode popover callbacks
  const [sourceImageInsertFn, setSourceImageInsertFn] = useState<
    ((url: string, alt: string) => void) | null
  >(null);
  const [sourceBadgeInsertFn, setSourceBadgeInsertFn] = useState<
    ((directive: string) => void) | null
  >(null);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
    try {
      const stored = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (stored === "wysiwyg" || stored === "preview" || stored === "source") {
        setMode(stored);
      }
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }, []);

  // Reset fields cleanly after successful creation
  useEffect(() => {
    if (resetSignal === 0) return;
    setContent("");
    setTag("");
    setLocation("");
    setError(null);
    setPreviewHtml("");
    lastPreviewedRef.current = null;
    setEditorRevision((prev) => prev + 1);
  }, [resetSignal]);

  // Debounced faithful preview via shared blog renderer
  useEffect(() => {
    if (mode !== "preview") {
      setIsRenderingPreview(false);
      return;
    }
    if (lastPreviewedRef.current === content) {
      setIsRenderingPreview(false);
      return;
    }
    if (!content.trim()) {
      lastPreviewedRef.current = content;
      setPreviewHtml("");
      setPreviewRevision((prev) => prev + 1);
      setIsRenderingPreview(false);
      return;
    }

    const seq = ++previewSeqRef.current;
    setIsRenderingPreview(true);
    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderPostPreview(content);
        if (seq === previewSeqRef.current) {
          lastPreviewedRef.current = content;
          setPreviewHtml(rendered.html);
          setPreviewRevision((prev) => prev + 1);
        }
      } catch {
        // Keep previous preview on transient error.
      } finally {
        if (seq === previewSeqRef.current) {
          setIsRenderingPreview(false);
        }
      }
    }, 240);

    return () => {
      window.clearTimeout(timer);
      previewSeqRef.current += 1;
      setIsRenderingPreview(false);
    };
  }, [content, mode]);

  const quickTags = useMemo(
    () => [
      t("quick_tags.thought"),
      t("quick_tags.dev"),
      t("quick_tags.travel"),
      t("quick_tags.radio"),
      t("quick_tags.photo"),
    ],
    [t],
  );

  const trimmed = content.trim();
  const isTooLong = trimmed.length > NOW_ENTRY_MAX_LENGTH;
  const wordCount = useMemo(() => countWords(content), [content]);
  const canSubmit = trimmed.length > 0 && !isTooLong && !submitting;

  const handleModeChange = (next: EditorMode) => {
    if (next === mode) return;
    setMode(next);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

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

  const handleSubmit = useCallback(async () => {
    if (!trimmed || submitting) return;
    if (isTooLong) {
      setError(t("too_long", { max: NOW_ENTRY_MAX_LENGTH }));
      return;
    }
    setError(null);
    const ok = await onSubmit({
      content: trimmed,
      tag: tag.trim(),
      location: location.trim(),
    });
    if (!ok) {
      setError(t("request_failed"));
    }
  }, [isTooLong, location, onSubmit, submitting, t, tag, trimmed]);

  const modeTabs: { key: EditorMode; label: string; icon: React.ReactNode }[] = [
    { key: "wysiwyg", label: t("modes.wysiwyg"), icon: <IconSparkles className="size-3.5" /> },
    { key: "preview", label: t("modes.preview"), icon: <IconEye className="size-3.5" /> },
    { key: "source", label: t("modes.source"), icon: <IconMarkdown className="size-3.5" /> },
  ];

  return (
    <div className="space-y-2">
      <div className="rounded-xl border border-[var(--bh-line)] bg-[var(--bh-bg)]">
        {/* Top Control Bar: Tag + Location + Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-t-xl border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/55 px-3.5 py-2.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={tag}
              maxLength={NOW_TAG_MAX_LENGTH}
              disabled={submitting}
              onChange={(event) => setTag(event.target.value)}
              placeholder={t("tag_placeholder")}
              aria-label={t("tag_placeholder")}
              className="h-7 w-24 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)] px-2 text-xs text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-line-strong)] focus:outline-none"
            />

            <div className="hidden flex-wrap items-center gap-1 sm:flex">
              {quickTags.map((presetTag) => (
                <button
                  key={presetTag}
                  type="button"
                  disabled={submitting}
                  onClick={() => setTag((prev) => (prev === presetTag ? "" : presetTag))}
                  className={`h-6 cursor-pointer rounded-full border px-2 text-[11px] transition-colors ${
                    tag === presetTag
                      ? "border-[var(--bh-ink)]/50 bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                      : "border-[var(--bh-line)] bg-[var(--bh-surface)] text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                  }`}
                >
                  {presetTag}
                </button>
              ))}
            </div>

            <span className="relative inline-flex items-center">
              <TablerMapPin
                aria-hidden="true"
                className="pointer-events-none absolute left-2 size-3.5 text-[var(--bh-muted)]"
              />
              <input
                type="text"
                value={location}
                maxLength={NOW_LOCATION_MAX_LENGTH}
                disabled={submitting}
                onChange={(event) => setLocation(event.target.value)}
                placeholder={t("entry_location_placeholder")}
                aria-label={t("entry_location_placeholder")}
                className="h-7 w-28 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)] pr-2 pl-6 text-xs text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-line-strong)] focus:outline-none"
              />
            </span>
          </div>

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
                    className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap transition-colors sm:px-2.5 ${
                      isActive
                        ? "font-medium text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={`${layoutIdPrefix}-mode-pill`}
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

        {/* Unified Editor Body */}
        <div className="relative">
          {mode === "wysiwyg" && (
            <WysiwygEditor
              key={`${layoutIdPrefix}-wysiwyg-${editorRevision}`}
              value={content}
              onChange={(next) => {
                setContent(next);
                if (error) setError(null);
              }}
              onSave={() => void handleSubmit()}
              onUploadImage={handleUploadImage}
              placeholder={t("composer_placeholder")}
              toolbarTopClass="top-14"
              canvasClassName="mx-auto w-full max-w-[44rem] px-5 pt-5 pb-8 sm:px-6"
              proseClassName="now-entry-prose bh-wysiwyg-prose--compact"
            />
          )}

          {mode === "preview" && (
            <div className="min-h-[11rem]">
              <div className="flex h-8 items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/40 px-4 text-[11px] text-[var(--bh-muted)]">
                <span className="font-medium">{t("preview_label")}</span>
                {isRenderingPreview && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--bh-muted)]">
                    <Spinner size="sm" />
                    <span>{tEditor("status.rendering_preview")}</span>
                  </span>
                )}
              </div>
              <div className="mx-auto w-full max-w-[44rem] px-5 py-6 sm:px-6">
                {!trimmed ? (
                  <p className="text-xs text-[var(--bh-muted)]">{t("empty_preview")}</p>
                ) : (
                  <PostContentEnhancer revision={`now-prev-${previewRevision}`} externalLinksNewTab>
                    <div
                      className="post-prose now-entry-prose"
                      dangerouslySetInnerHTML={{ __html: previewHtml }}
                    />
                  </PostContentEnhancer>
                )}
              </div>
            </div>
          )}

          {mode === "source" && (
            <SourceEditor
              key={`${layoutIdPrefix}-source-${editorRevision}`}
              value={content}
              onChange={(next) => {
                setContent(next);
                if (error) setError(null);
              }}
              onSave={() => void handleSubmit()}
              onUploadImage={handleUploadImage}
              onOpenImagePicker={(insertFn) => setSourceImageInsertFn(() => insertFn)}
              onOpenBadgePicker={(insertFn) => setSourceBadgeInsertFn(() => insertFn)}
              placeholder={t("source_placeholder")}
              toolbarTopClass="top-14"
              className="bh-source-editor--compact"
            />
          )}
        </div>

        {/* Bottom Status & Action Bar */}
        <footer className="flex flex-wrap items-center justify-between gap-2.5 rounded-b-xl border-t border-[var(--bh-line)] bg-[var(--bh-subtle)]/45 px-4 py-2.5 text-[11px] text-[var(--bh-muted)]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
            {uploadStatus ? (
              <span className="text-[var(--bh-ink)]">{uploadStatus}</span>
            ) : (
              <>
                <span>{t("word_count", { count: wordCount })}</span>
                <span aria-hidden="true" className="opacity-40">
                  ·
                </span>
                <span className={isTooLong ? "font-medium text-danger" : undefined}>
                  {trimmed.length.toLocaleString()} / {NOW_ENTRY_MAX_LENGTH.toLocaleString()}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="mr-1 hidden items-center gap-1 sm:inline-flex">
              <kbd className="rounded-xs border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                {isMac ? "⌘S" : "Ctrl S"}
              </kbd>
              <span>{variant === "create" ? t("publish_entry") : t("save")}</span>
            </span>

            {onCancel && (
              <Button size="sm" variant="secondary" isDisabled={submitting} onPress={onCancel}>
                {t("cancel")}
              </Button>
            )}

            <Button
              size="sm"
              isPending={submitting}
              isDisabled={!canSubmit}
              onPress={() => void handleSubmit()}
            >
              {variant === "create" ? (
                <>
                  <TablerPlus aria-hidden="true" className="size-3.5" />
                  <span>{t("publish_entry")}</span>
                </>
              ) : (
                <>
                  <TablerDeviceFloppy aria-hidden="true" className="size-3.5" />
                  <span>{t("save")}</span>
                </>
              )}
            </Button>
          </div>
        </footer>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}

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
    </div>
  );
}
