"use client";

import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  Button,
  Calendar,
  DateField,
  DatePicker,
  Drawer,
  Input,
  Label,
  Spinner,
  Switch,
  TextArea,
  TextField,
  useOverlayState,
} from "@heroui/react";
import { CalendarDateTime, fromDate, now, toCalendarDateTime } from "@internationalized/date";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { I18nProvider } from "react-aria-components";
import { useLocale, useTranslations } from "next-intl";
import { createPost, deletePost, renderPostPreview, updatePost } from "@/app/actions/posts";
import type { PostRecord } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { PostArticlePreview } from "@/components/blog/PostArticlePreview";
import { Tooltip } from "@/components/Tooltip";
import {
  IconCheck,
  IconColumns,
  IconEye,
  IconLock,
  IconLockOpen,
  IconMarkdown,
  IconOutline,
  IconSliders,
  IconSparkles,
} from "@/components/editor/EditorIcons";
import { BadgePopover } from "@/components/editor/BadgePopover";
import { ImagePopover } from "@/components/editor/ImagePopover";
import { SourceEditor, type SourceEditorHandle } from "@/components/editor/SourceEditor";
import { WysiwygEditor, type WysiwygEditorHandle } from "@/components/editor/WysiwygEditor";
import { PostImageUploadError, uploadPostImage } from "@/components/editor/uploadPostImage";
import { serializeInlineBadge } from "@/lib/inline-badges";
import TablerArrowLeft from "@/components/Icons/TablerArrowLeft";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import TablerExternalLink from "@/components/Icons/TablerExternalLink";
import TablerPause from "@/components/Icons/TablerPause";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerX from "@/components/Icons/TablerX";
import { ThemeToggle } from "@/components/ThemeToggle";
import { estimateReadingTime } from "@/lib/estimateReadingTime";
import { formatPostDate } from "@/lib/formatDate";
import type { TocHeading } from "@/lib/md2html";
import { useRouter } from "@/navigation";

type EditorMode = "wysiwyg" | "split" | "preview" | "source";
type SplitLeftMode = "wysiwyg" | "source";

const MODE_STORAGE_KEY = "bh8ga:post-editor-mode";
const MODE_SPRING = { type: "spring" as const, stiffness: 460, damping: 36, mass: 0.8 };

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);

const dateLocales: Record<string, string> = {
  zh: "zh-CN",
  en: "en-US",
};

const toBlogDateTime = (value: Date | string): CalendarDateTime =>
  toCalendarDateTime(fromDate(new Date(value), DEFAULT_TIME_ZONE));

function countWords(markdown: string): number {
  const plain = markdown.replace(/```[\s\S]*?```/g, " ").replace(/[#>*`[\]()_~|-]/g, " ");
  const latin = plain.match(/[a-zA-Z0-9]+/g)?.length ?? 0;
  const cjk = plain.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)?.length ?? 0;
  return latin + cjk;
}

function extractHeadingsFromMarkdown(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const used = new Set<string>();
  let inFence = false;

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const level = match[1].length as 1 | 2 | 3 | 4;
    const text = match[2].replace(/[*_`~]/g, "").trim();
    if (!text) continue;
    const base = slugify(text) || "section";
    let id = base;
    let suffix = 2;
    while (used.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    headings.push({ id, text, level });
  }
  return headings;
}

function buildSnapshot(fields: {
  title: string;
  slug: string;
  excerpt: string;
  tags: string[];
  createdAt: CalendarDateTime | null;
  content: string;
  commentsEnabled: boolean;
  reactionsEnabled: boolean;
}) {
  return JSON.stringify({
    title: fields.title,
    slug: fields.slug,
    excerpt: fields.excerpt,
    tags: fields.tags,
    createdAt: fields.createdAt?.toString() ?? "",
    content: fields.content,
    commentsEnabled: fields.commentsEnabled,
    reactionsEnabled: fields.reactionsEnabled,
  });
}

function autoResizeTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

export function Editor({
  post,
  defaultCreatedAt,
}: {
  post?: PostRecord;
  defaultCreatedAt?: Date | string;
}) {
  const t = useTranslations("dash.posts");
  const tBlog = useTranslations("home.blog");
  const tHome = useTranslations("home");
  const tEditor = useTranslations("postEditor");
  const locale = useLocale();
  const dateLocale = dateLocales[locale] ?? "zh-CN";
  const router = useRouter();

  const [postId, setPostId] = useState<string | undefined>(post?.id);
  const [status, setStatus] = useState<string>(post?.status ?? "draft");
  const [publishedAt, setPublishedAt] = useState<Date | null>(
    post?.published_at ? new Date(post.published_at) : null,
  );
  const [updatedAt, setUpdatedAt] = useState<Date | null>(
    post?.update_at ? new Date(post.update_at) : null,
  );

  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [tagList, setTagList] = useState<string[]>(post?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [createdAt, setCreatedAt] = useState<CalendarDateTime | null>(() => {
    const initial = post?.create_at ?? defaultCreatedAt;
    return initial ? toBlogDateTime(initial) : toCalendarDateTime(now(DEFAULT_TIME_ZONE));
  });
  const [content, setContent] = useState(post?.content ?? "");
  const [commentsEnabled, setCommentsEnabled] = useState(post?.comments_enabled ?? true);
  const [reactionsEnabled, setReactionsEnabled] = useState(post?.reactions_enabled ?? true);

  const effectiveSlug = slugEdited ? slug : slugify(title);

  const initialSnapshot = useMemo(
    () =>
      buildSnapshot({
        title: post?.title ?? "",
        slug: post?.slug ?? slugify(post?.title ?? ""),
        excerpt: post?.excerpt ?? "",
        tags: post?.tags ?? [],
        createdAt:
          (post?.create_at ?? defaultCreatedAt)
            ? toBlogDateTime((post?.create_at ?? defaultCreatedAt)!)
            : null,
        content: post?.content ?? "",
        commentsEnabled: post?.comments_enabled ?? true,
        reactionsEnabled: post?.reactions_enabled ?? true,
      }),
    // Only compute initial baseline once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    post?.update_at ? dayjs(post.update_at).tz(DEFAULT_TIME_ZONE).format("HH:mm") : null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const [mode, setMode] = useState<EditorMode>("wysiwyg");
  const [splitLeftMode, setSplitLeftMode] = useState<SplitLeftMode>("wysiwyg");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [liveHeadings, setLiveHeadings] = useState<TocHeading[]>([]);

  // Faithful frontend preview state (debounced server render via lib/md2html.ts)
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewHeadings, setPreviewHeadings] = useState<TocHeading[]>([]);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const previewSeqRef = useRef(0);
  const lastPreviewedMarkdownRef = useRef<string | null>(null);

  // Source-mode image & badge picker callbacks
  const [sourceImageInsertFn, setSourceImageInsertFn] = useState<
    ((url: string, alt: string) => void) | null
  >(null);
  const [sourceBadgeInsertFn, setSourceBadgeInsertFn] = useState<
    ((directive: string) => void) | null
  >(null);

  // Overlay states
  const inspector = useOverlayState();
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  // Refs for lossless syncing, scrolling, and focus transitions
  const wysiwygRef = useRef<WysiwygEditorHandle>(null);
  const sourceEditorRef = useRef<SourceEditorHandle>(null);
  const splitPreviewRef = useRef<HTMLDivElement>(null);
  const fullPreviewRef = useRef<HTMLDivElement>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement>(null);
  const excerptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const dirtyInSourceRef = useRef(false);

  const currentSnapshot = useMemo(
    () =>
      buildSnapshot({
        title,
        slug: effectiveSlug,
        excerpt,
        tags: tagList,
        createdAt,
        content,
        commentsEnabled,
        reactionsEnabled,
      }),
    [title, effectiveSlug, excerpt, tagList, createdAt, content, commentsEnabled, reactionsEnabled],
  );

  const isDirty = currentSnapshot !== savedSnapshot;

  // Restore saved editor mode from localStorage
  useEffect(() => {
    const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === "wysiwyg" || saved === "split" || saved === "preview" || saved === "source") {
      setMode(saved);
    }
  }, []);

  // Auto-resize inline title & excerpt textareas when text or mode changes
  useEffect(() => {
    autoResizeTextarea(titleTextareaRef.current);
    autoResizeTextarea(excerptTextareaRef.current);
  }, [title, excerpt, mode, splitLeftMode]);

  // Warn before closing/reloading tab with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Debounced server-side frontend preview rendering (Shiki + KaTeX + GFM + Heading IDs)
  useEffect(() => {
    if (mode !== "preview" && mode !== "split") {
      setIsRenderingPreview(false);
      return;
    }
    if (lastPreviewedMarkdownRef.current === content && previewRevision > 0) {
      setIsRenderingPreview(false);
      return;
    }

    const seq = ++previewSeqRef.current;
    setIsRenderingPreview(true);

    const delay = lastPreviewedMarkdownRef.current === null ? 0 : 300;
    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderPostPreview(content);
        if (seq === previewSeqRef.current) {
          lastPreviewedMarkdownRef.current = content;
          setPreviewHtml(rendered.html);
          setPreviewHeadings(rendered.headings);
          setLiveHeadings(rendered.headings);
          setPreviewRevision((prev) => prev + 1);
        }
      } catch {
        // Keep previous preview visible on transient failure.
      } finally {
        if (seq === previewSeqRef.current) {
          setIsRenderingPreview(false);
        }
      }
    }, delay);

    return () => {
      window.clearTimeout(timer);
      previewSeqRef.current += 1;
      setIsRenderingPreview(false);
    };
  }, [content, mode, previewRevision]);

  const handleModeChange = (next: EditorMode) => {
    if (next === mode) return;
    setMode(next);
    window.localStorage.setItem(MODE_STORAGE_KEY, next);
    if (next === "wysiwyg" && dirtyInSourceRef.current) {
      dirtyInSourceRef.current = false;
    }
  };

  const handleContentFromWysiwyg = useCallback((nextMarkdown: string) => {
    dirtyInSourceRef.current = false;
    setContent(nextMarkdown);
  }, []);

  const handleContentFromSource = useCallback((nextMarkdown: string) => {
    dirtyInSourceRef.current = true;
    setContent(nextMarkdown);
  }, []);

  const handleUploadImage = useCallback(
    async (file: File): Promise<{ url: string; alt: string } | null> => {
      setError(null);
      try {
        const result = await uploadPostImage(file, (progress) => {
          setUploadStatus(tEditor("status.uploading_image", { progress }));
        });
        setUploadStatus(tEditor("status.upload_complete"));
        window.setTimeout(() => {
          setUploadStatus((prev) => (prev === tEditor("status.upload_complete") ? null : prev));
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

  const save = useCallback(
    async (nextStatus?: string): Promise<boolean> => {
      const targetStatus = nextStatus ?? status;
      setError(null);

      if (!title.trim()) {
        setError(t("title_required"));
        titleTextareaRef.current?.focus();
        return false;
      }
      if (!effectiveSlug) {
        setError(t("slug_required"));
        inspector.open();
        return false;
      }
      if (!/^[\p{L}\p{N}-]+$/u.test(effectiveSlug)) {
        setError(t("slug_invalid"));
        inspector.open();
        return false;
      }
      if (!createdAt) {
        setError(t("created_at_required"));
        inspector.open();
        return false;
      }

      setIsSaving(true);
      try {
        const nextPublishedAt = targetStatus === "published" ? (publishedAt ?? new Date()) : null;

        const payload = {
          title: title.trim(),
          slug: effectiveSlug,
          excerpt: excerpt.trim(),
          content,
          tags: tagList,
          status: targetStatus,
          comments_enabled: commentsEnabled,
          reactions_enabled: reactionsEnabled,
          published_at: nextPublishedAt,
          create_at: createdAt.toDate(DEFAULT_TIME_ZONE),
        };

        if (postId) {
          await updatePost(postId, payload);
        } else {
          const created = await createPost(payload);
          setPostId(created.id);
          router.replace(`/dashboard/posts/${created.id}`);
        }

        const nowDate = new Date();
        setStatus(targetStatus);
        setPublishedAt(nextPublishedAt);
        setUpdatedAt(nowDate);
        setLastSavedAt(dayjs(nowDate).tz(DEFAULT_TIME_ZONE).format("HH:mm"));
        setSavedSnapshot(
          buildSnapshot({
            title: title.trim(),
            slug: effectiveSlug,
            excerpt: excerpt.trim(),
            tags: tagList,
            createdAt,
            content,
            commentsEnabled,
            reactionsEnabled,
          }),
        );
        return true;
      } catch {
        setError(t("request_failed"));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [
      commentsEnabled,
      content,
      createdAt,
      effectiveSlug,
      excerpt,
      inspector,
      postId,
      publishedAt,
      reactionsEnabled,
      router,
      status,
      t,
      tagList,
      title,
    ],
  );

  // Global Studio Keyboard Shortcuts: Cmd/Ctrl+S to save, Cmd/Ctrl+. to toggle Inspector
  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!isSaving) {
          void save();
        }
      } else if (event.key === ".") {
        event.preventDefault();
        inspector.toggle();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspector, isSaving, save]);

  const handleBackPress = () => {
    if (isDirty) {
      setLeaveDialogOpen(true);
    } else {
      router.push("/dashboard/posts");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!postId || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deletePost(postId);
      setDeleteDialogOpen(false);
      inspector.close();
      router.push("/dashboard/posts");
    } catch {
      setError(t("request_failed"));
      setIsDeleting(false);
    }
  };

  // Tag chip helpers
  const commitTagInput = (raw: string) => {
    const parts = raw
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setTagList((prev) => {
      const next = [...prev];
      for (const part of parts) {
        if (!next.includes(part)) {
          next.push(part);
        }
      }
      return next;
    });
    setTagInput("");
  };

  const handleTagKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === "," || event.key === "，") {
      event.preventDefault();
      commitTagInput(tagInput);
    } else if (event.key === "Backspace" && !tagInput && tagList.length > 0) {
      setTagList((prev) => prev.slice(0, -1));
    }
  };

  // Date & reading time formatting (1:1 with public /[locale]/posts/[slug])
  const previewDate = useMemo(
    () => (createdAt ? createdAt.toDate(DEFAULT_TIME_ZONE) : new Date()),
    [createdAt],
  );

  const formattedMetaDate = useMemo(() => {
    const parsed = dayjs(previewDate).tz(DEFAULT_TIME_ZONE);
    const iso = parsed.format("YYYY-MM-DD");
    return formatPostDate(iso, dayjs().tz().year());
  }, [previewDate]);

  const readingMinutes = useMemo(() => Math.max(1, estimateReadingTime(content)), [content]);
  const wordCount = useMemo(() => countWords(content), [content]);
  const markdownHeadings = useMemo(() => extractHeadingsFromMarkdown(content), [content]);
  const displayedHeadings =
    mode === "preview" || mode === "split"
      ? previewHeadings.length > 0
        ? previewHeadings
        : markdownHeadings
      : mode === "source"
        ? markdownHeadings
        : liveHeadings;

  const scrollPreviewContainerToHeading = (container: HTMLElement | null, headingId: string) => {
    if (!container) return;
    const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(headingId) : headingId;
    const target = container.querySelector<HTMLElement>(`#${escaped}`);
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = container.scrollTop + (targetRect.top - containerRect.top) - 24;
    container.scrollTo({
      top: Math.max(0, nextTop),
      behavior: reduced ? "auto" : "smooth",
    });
  };

  const jumpToOutlineHeading = (heading: TocHeading, index: number) => {
    if (mode === "wysiwyg") {
      wysiwygRef.current?.scrollToHeading(index);
    } else if (mode === "source") {
      sourceEditorRef.current?.scrollToHeading(index);
    } else if (mode === "split") {
      if (splitLeftMode === "wysiwyg") {
        wysiwygRef.current?.scrollToHeading(index);
      } else {
        sourceEditorRef.current?.scrollToHeading(index);
      }
      scrollPreviewContainerToHeading(splitPreviewRef.current, heading.id);
    } else if (mode === "preview") {
      const container = fullPreviewRef.current;
      const escaped =
        typeof CSS !== "undefined" && CSS.escape ? CSS.escape(heading.id) : heading.id;
      const target = container?.querySelector<HTMLElement>(`#${escaped}`);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
    setOutlineOpen(false);
  };

  const modeTabs: {
    key: EditorMode;
    label: string;
    icon: React.ReactNode;
    desktopOnly?: boolean;
  }[] = [
    {
      key: "wysiwyg",
      label: tEditor("modes.wysiwyg"),
      icon: <IconSparkles className="size-3.5" />,
    },
    {
      key: "split",
      label: tEditor("modes.split"),
      icon: <IconColumns className="size-3.5" />,
      desktopOnly: true,
    },
    {
      key: "preview",
      label: tEditor("modes.preview"),
      icon: <IconEye className="size-3.5" />,
    },
    {
      key: "source",
      label: tEditor("modes.source"),
      icon: <IconMarkdown className="size-3.5" />,
    },
  ];

  const inlineArticleHeader = (
    <header className="border-b border-[var(--bh-line)] pb-6">
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--bh-muted)]">
        <div className="flex items-center">
          <span>{tBlog("home")}</span>
          <span aria-hidden="true" className="mx-1.5 text-[var(--bh-line-strong)] select-none">
            /
          </span>
          <span className="text-[var(--bh-ink-2)]">{tBlog("title")}</span>
        </div>
        {effectiveSlug && (
          <button
            type="button"
            onClick={inspector.open}
            className="cursor-pointer truncate font-mono text-[11px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)]"
          >
            /posts/{effectiveSlug}
          </button>
        )}
      </div>

      <textarea
        ref={titleTextareaRef}
        rows={1}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          autoResizeTextarea(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (mode === "source" || (mode === "split" && splitLeftMode === "source")) {
              sourceEditorRef.current?.focusStart();
            } else {
              wysiwygRef.current?.focusStart();
            }
          }
        }}
        placeholder={tEditor("canvas.title_placeholder")}
        aria-label={t("title")}
        className="mt-4 block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[1.7rem] leading-[1.3] font-semibold tracking-[-0.025em] text-[var(--bh-ink)] outline-none placeholder:text-[var(--bh-muted)]/55 sm:text-[1.95rem]"
      />

      <textarea
        ref={excerptTextareaRef}
        rows={1}
        value={excerpt}
        onChange={(event) => {
          setExcerpt(event.target.value);
          autoResizeTextarea(event.currentTarget);
        }}
        placeholder={tEditor("canvas.excerpt_placeholder")}
        aria-label={t("excerpt")}
        className="mt-2.5 block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[15px] leading-relaxed text-[var(--bh-muted)] outline-none placeholder:text-[var(--bh-muted)]/45"
      />

      <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--bh-muted)]">
        <button
          type="button"
          onClick={inspector.open}
          className="cursor-pointer tabular-nums transition-colors hover:text-[var(--bh-ink)]"
        >
          {formattedMetaDate}
        </button>
        <span aria-hidden="true" className="opacity-50">
          ·
        </span>
        <span className="tabular-nums">{tHome("readingTime", { minutes: readingMinutes })}</span>
        {tagList.length > 0 && (
          <>
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
            <button
              type="button"
              onClick={inspector.open}
              className="inline-flex cursor-pointer flex-wrap items-center gap-1.5 transition-colors hover:text-[var(--bh-ink)]"
            >
              {tagList.map((tag) => (
                <span key={tag} className="font-mono text-[11px]">
                  #{tag}
                </span>
              ))}
            </button>
          </>
        )}
      </div>
    </header>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col bg-[var(--bh-bg)] font-sans text-[var(--bh-ink)]">
        {/* Sticky Studio Header (h-14) — balanced 3-column grid keeps center mode switcher rock-steady */}
        <header className="sticky top-0 z-40 grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-[var(--bh-line)] bg-[color-mix(in_srgb,var(--bh-bg)_88%,transparent)] px-3 backdrop-blur-[10px] sm:gap-3 sm:px-4">
          {/* Left: Back + Status + Save State */}
          <div className="flex min-w-0 items-center gap-1.5 justify-self-start overflow-hidden sm:gap-2.5">
            <Tooltip content={tEditor("header.back")} placement="bottom" hideAbove="sm">
              <button
                type="button"
                onClick={handleBackPress}
                aria-label={tEditor("header.back")}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs font-medium whitespace-nowrap text-[var(--bh-item)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] sm:px-2"
              >
                <TablerArrowLeft className="size-3.5 shrink-0" />
                <span className="hidden sm:inline">{tEditor("header.back")}</span>
              </button>
            </Tooltip>

            <span
              aria-hidden="true"
              className="hidden h-4 w-px shrink-0 bg-[var(--bh-line)] sm:block"
            />

            <div className="flex min-w-0 items-center gap-2 overflow-hidden text-xs">
              <Tooltip
                content={
                  status === "published" ? tEditor("status.published") : tEditor("status.draft")
                }
                placement="bottom"
                hideAbove="sm"
              >
                <span
                  aria-label={
                    status === "published" ? tEditor("status.published") : tEditor("status.draft")
                  }
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--bh-ink)] sm:px-2 sm:py-0.5"
                >
                  <span
                    aria-hidden="true"
                    className={`size-1.5 shrink-0 rounded-full ${
                      status === "published" ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-muted)]"
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {status === "published" ? tEditor("status.published") : tEditor("status.draft")}
                  </span>
                </span>
              </Tooltip>

              <span className="hidden min-w-0 items-center gap-1.5 overflow-hidden text-[11px] whitespace-nowrap tabular-nums text-[var(--bh-muted)] md:inline-flex">
                {uploadStatus ? (
                  <span className="truncate text-[var(--bh-ink)]">{uploadStatus}</span>
                ) : isSaving ? (
                  <>
                    <Spinner className="shrink-0" size="sm" />
                    <span className="truncate">{tEditor("status.saving")}</span>
                  </>
                ) : isDirty ? (
                  <span className="truncate text-[var(--bh-ink-2)]">
                    {tEditor("status.unsaved")}
                  </span>
                ) : lastSavedAt ? (
                  <>
                    <IconCheck className="size-3 shrink-0 text-[var(--bh-rx)]" />
                    <span className="truncate tabular-nums">
                      {tEditor("status.saved_at", { time: lastSavedAt })}
                    </span>
                  </>
                ) : (
                  <span className="truncate">{tEditor("status.saved")}</span>
                )}
              </span>
            </div>
          </div>

          {/* Center: Animated Mode Switcher */}
          <nav
            aria-label="Editor view mode"
            className="inline-flex shrink-0 items-center justify-self-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5"
          >
            {modeTabs.map((tab) => {
              const isActive = mode === tab.key;
              return (
                <Tooltip key={tab.key} content={tab.label} placement="bottom" hideAbove="md">
                  <button
                    type="button"
                    onClick={() => handleModeChange(tab.key)}
                    aria-pressed={isActive}
                    aria-label={tab.label}
                    className={`relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] md:px-2.5 ${
                      tab.desktopOnly ? "hidden lg:inline-flex" : ""
                    } ${
                      isActive
                        ? "font-medium text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="editor-mode-pill"
                        transition={MODE_SPRING}
                        className="absolute inset-0 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)]"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {tab.icon}
                      <span className="hidden md:inline">{tab.label}</span>
                    </span>
                  </button>
                </Tooltip>
              );
            })}
          </nav>

          {/* Right: Outline, Inspector, ThemeToggle, Save, Publish */}
          <div className="flex min-w-0 items-center justify-end gap-1 justify-self-end sm:gap-1.5">
            {mode !== "preview" && (
              <Tooltip content={tEditor("header.outline")} placement="bottom">
                <button
                  type="button"
                  onClick={() => setOutlineOpen((prev) => !prev)}
                  aria-expanded={outlineOpen}
                  aria-label={tEditor("header.outline")}
                  className={`hidden h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] sm:inline-flex ${
                    outlineOpen
                      ? "bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                      : "text-[var(--bh-muted)] hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)]"
                  }`}
                >
                  <IconOutline className="size-4 shrink-0" />
                  {displayedHeadings.length > 0 && (
                    <span className="hidden font-mono text-[10px] tabular-nums xl:inline">
                      {displayedHeadings.length}
                    </span>
                  )}
                </button>
              </Tooltip>
            )}

            <Tooltip content={tEditor("header.inspector_shortcut")} placement="bottom">
              <button
                type="button"
                onClick={inspector.open}
                aria-label={tEditor("header.inspector")}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs whitespace-nowrap text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] sm:px-2"
              >
                <IconSliders className="size-4 shrink-0" />
                <span className="hidden xl:inline">{tEditor("header.inspector")}</span>
              </button>
            </Tooltip>

            <div className="shrink-0">
              <ThemeToggle />
            </div>

            <span
              aria-hidden="true"
              className="mx-0.5 hidden h-4 w-px shrink-0 bg-[var(--bh-line)] sm:block"
            />

            <Button
              size="sm"
              variant="ghost"
              aria-label={tEditor("header.save")}
              isDisabled={isSaving}
              onPress={() => void save()}
              className="h-8 min-w-8 shrink-0 gap-1.5 px-2 text-xs whitespace-nowrap lg:px-2.5"
            >
              <TablerDeviceFloppy className="size-3.5 shrink-0" />
              <span className="hidden lg:inline">{tEditor("header.save")}</span>
            </Button>

            {status === "published" ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label={tEditor("header.unpublish")}
                isDisabled={isSaving}
                onPress={() => void save("draft")}
                className="h-8 min-w-8 shrink-0 gap-1.5 px-2 text-xs whitespace-nowrap sm:px-2.5"
              >
                <TablerPause className="size-3.5 shrink-0" />
                <span className="hidden sm:inline">{tEditor("header.unpublish")}</span>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                aria-label={tEditor("header.publish")}
                isDisabled={isSaving}
                onPress={() => void save("published")}
                className="h-8 min-w-8 shrink-0 gap-1.5 px-2 text-xs whitespace-nowrap sm:px-3"
              >
                <TablerPlay className="size-3.5 shrink-0" />
                <span className="hidden sm:inline">{tEditor("header.publish")}</span>
              </Button>
            )}
          </div>
        </header>

        {/* Main Studio Workspace */}
        <div className="relative flex-1">
          {/* WYSIWYG Mode (Default) */}
          {mode === "wysiwyg" && (
            <WysiwygEditor
              ref={wysiwygRef}
              value={content}
              onChange={handleContentFromWysiwyg}
              onSave={() => void save()}
              onUploadImage={handleUploadImage}
              onHeadingsChange={setLiveHeadings}
              toolbarTopClass="top-14"
              headerSlot={inlineArticleHeader}
            />
          )}

          {/* Split Mode (lg+ side-by-side Editor + Live Faithful Shiki Preview) */}
          {mode === "split" && (
            <div className="grid min-h-[calc(100dvh-3.5rem-2.25rem)] grid-cols-1 lg:h-[calc(100dvh-3.5rem-2.25rem)] lg:grid-cols-2">
              {/* Left Pane: Editor */}
              <div
                data-lenis-prevent=""
                className="flex min-w-0 flex-col border-b border-[var(--bh-line)] lg:h-full lg:overflow-y-auto lg:border-r lg:border-b-0"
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
                    ref={wysiwygRef}
                    value={content}
                    onChange={handleContentFromWysiwyg}
                    onSave={() => void save()}
                    onUploadImage={handleUploadImage}
                    onHeadingsChange={setLiveHeadings}
                    toolbarTopClass="top-9"
                    canvasClassName="mx-auto w-full max-w-[44rem] px-5 pt-7 pb-20 sm:px-6"
                    headerSlot={inlineArticleHeader}
                  />
                ) : (
                  <div className="flex flex-1 flex-col">
                    <div className="border-b border-[var(--bh-line)] px-5 py-4">
                      <input
                        type="text"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            sourceEditorRef.current?.focusStart();
                          }
                        }}
                        placeholder={tEditor("canvas.title_placeholder")}
                        aria-label={t("title")}
                        className="w-full border-0 bg-transparent text-xl font-semibold tracking-[-0.02em] text-[var(--bh-ink)] outline-none placeholder:text-[var(--bh-muted)]/55"
                      />
                    </div>
                    <SourceEditor
                      ref={sourceEditorRef}
                      value={content}
                      onChange={handleContentFromSource}
                      onSave={() => void save()}
                      onUploadImage={handleUploadImage}
                      onOpenImagePicker={(insertFn) => setSourceImageInsertFn(() => insertFn)}
                      onOpenBadgePicker={(insertFn) => setSourceBadgeInsertFn(() => insertFn)}
                      toolbarTopClass="top-9"
                      className="flex-1"
                    />
                  </div>
                )}
              </div>

              {/* Right Pane: Faithful Live Frontend Preview */}
              <div
                ref={splitPreviewRef}
                data-lenis-prevent=""
                className="min-w-0 bg-[var(--bh-bg)] lg:h-full lg:overflow-y-auto"
              >
                <div className="sticky top-0 z-30 flex h-9 shrink-0 items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/85 px-4 text-[11px] text-[var(--bh-muted)] backdrop-blur-sm">
                  <span className="font-medium">{tEditor("canvas.split_preview_label")}</span>
                  <span className="font-mono text-[10px]">/posts/{effectiveSlug || "..."}</span>
                </div>
                <PostArticlePreview
                  title={title}
                  excerpt={excerpt}
                  tags={tagList}
                  date={previewDate}
                  content={content}
                  html={previewHtml}
                  headings={previewHeadings}
                  revision={previewRevision}
                  isRendering={isRenderingPreview}
                  showDesktopToc={false}
                  showMobileToc
                  scrollContainerRef={splitPreviewRef}
                />
              </div>
            </div>
          )}

          {/* Full Frontend Preview Mode */}
          {mode === "preview" && (
            <div
              ref={fullPreviewRef}
              className="min-h-[calc(100dvh-3.5rem-2.25rem)] bg-[var(--bh-bg)]"
            >
              <PostArticlePreview
                title={title}
                excerpt={excerpt}
                tags={tagList}
                date={previewDate}
                content={content}
                html={previewHtml}
                headings={previewHeadings}
                revision={previewRevision}
                isRendering={isRenderingPreview}
                showDesktopToc
                showMobileToc
              />
            </div>
          )}

          {/* Raw Markdown Source Mode (CodeMirror 6) */}
          {mode === "source" && (
            <div className="mx-auto flex min-h-[calc(100dvh-3.5rem-2.25rem)] w-full max-w-[54rem] flex-col border-x border-[var(--bh-line)] bg-[var(--bh-bg)]">
              <div className="border-b border-[var(--bh-line)] px-5 pt-8 pb-5 sm:px-6">
                {inlineArticleHeader}
              </div>
              <SourceEditor
                ref={sourceEditorRef}
                value={content}
                onChange={handleContentFromSource}
                onSave={() => void save()}
                onUploadImage={handleUploadImage}
                onOpenImagePicker={(insertFn) => setSourceImageInsertFn(() => insertFn)}
                onOpenBadgePicker={(insertFn) => setSourceBadgeInsertFn(() => insertFn)}
                toolbarTopClass="top-14"
                className="flex-1"
              />
            </div>
          )}

          {/* Floating Outline / TOC Panel */}
          <AnimatePresence>
            {outlineOpen && mode !== "preview" && (
              <motion.aside
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                data-lenis-prevent=""
                className="fixed top-16 right-4 z-30 max-h-[calc(100dvh-7.5rem)] w-64 overflow-y-auto rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-3.5 shadow-lg"
              >
                <div className="flex items-center justify-between gap-2 pb-2">
                  <p className="text-[11px] font-medium text-[var(--bh-muted)]">
                    {tEditor("header.outline")}
                  </p>
                  <button
                    type="button"
                    onClick={() => setOutlineOpen(false)}
                    aria-label={t("close")}
                    className="inline-flex size-5 cursor-pointer items-center justify-center rounded-xs text-[var(--bh-muted)] hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)]"
                  >
                    <TablerX className="size-3.5" />
                  </button>
                </div>

                {displayedHeadings.length === 0 ? (
                  <p className="py-3 text-xs leading-relaxed text-[var(--bh-muted)]">
                    {tEditor("canvas.no_headings")}
                  </p>
                ) : (
                  <ol className="space-y-0.5 border-l border-[var(--bh-line)]">
                    {displayedHeadings.map((heading, index) => {
                      const indent =
                        heading.level === 1
                          ? "pl-3"
                          : heading.level === 2
                            ? "pl-4"
                            : heading.level === 3
                              ? "pl-6"
                              : "pl-8";
                      return (
                        <li key={`${heading.id}-${index}`}>
                          <button
                            type="button"
                            onClick={() => jumpToOutlineHeading(heading, index)}
                            className={`block w-full cursor-pointer py-1 pr-2 text-left text-xs leading-snug text-[var(--bh-ink-2)] transition-colors hover:text-[var(--bh-ink)] ${indent}`}
                          >
                            {heading.text}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </motion.aside>
            )}
          </AnimatePresence>
        </div>

        {/* Slim Bottom Status Bar (h-9) */}
        <footer className="sticky bottom-0 z-30 flex h-9 items-center justify-between gap-3 border-t border-[var(--bh-line)] bg-[var(--bh-bg)]/95 px-4 text-[11px] text-[var(--bh-muted)] backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-3 tabular-nums">
            <span>{tEditor("statusbar.words", { count: wordCount })}</span>
            <span aria-hidden="true" className="opacity-40">
              ·
            </span>
            <span className="hidden sm:inline">
              {tEditor("statusbar.characters", { count: content.length })}
            </span>
            <span aria-hidden="true" className="hidden opacity-40 sm:inline">
              ·
            </span>
            <span>{tHome("readingTime", { minutes: readingMinutes })}</span>
            <span aria-hidden="true" className="hidden opacity-40 md:inline">
              ·
            </span>
            <span className="hidden md:inline">
              {tEditor("statusbar.headings", { count: displayedHeadings.length })}
            </span>
          </div>

          <div className="flex min-w-0 items-center gap-3">
            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="inline-flex min-w-0 items-center gap-2 text-danger"
              >
                <span className="truncate">{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  aria-label={t("close")}
                  className="shrink-0 cursor-pointer hover:opacity-75"
                >
                  <TablerX className="size-3" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-3 sm:flex">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded-xs border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1 py-0.5 font-mono text-[10px]">
                    ⌘S
                  </kbd>
                  <span>{tEditor("statusbar.shortcut_save")}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded-xs border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1 py-0.5 font-mono text-[10px]">
                    ⌘.
                  </kbd>
                  <span>{tEditor("header.inspector")}</span>
                </span>
              </div>
            )}
          </div>
        </footer>

        {/* Right Inspector Drawer (Metadata & Settings) */}
        <Drawer state={inspector}>
          <Drawer.Backdrop>
            <Drawer.Content placement="right">
              <Drawer.Dialog
                data-lenis-prevent=""
                className="border-l border-[var(--bh-line)] bg-[var(--bh-surface)]"
              >
                <Drawer.CloseTrigger aria-label={t("close")} />
                <Drawer.Header className="border-b border-[var(--bh-line)] pb-4">
                  <Drawer.Heading className="text-base font-semibold text-[var(--bh-ink)]">
                    {tEditor("inspector.title")}
                  </Drawer.Heading>
                  <p className="mt-1 text-xs text-[var(--bh-muted)]">
                    {tEditor("inspector.subtitle")}
                  </p>
                </Drawer.Header>

                <Drawer.Body className="space-y-5 py-5">
                  {/* Live link banner when published */}
                  {postId && status === "published" && effectiveSlug && (
                    <a
                      href={`/posts/${effectiveSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-2 rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-3 py-2.5 text-xs font-medium text-[var(--bh-ink)] transition-colors hover:border-[var(--bh-line-strong)]"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <span className="size-1.5 shrink-0 rounded-full bg-[var(--bh-rx)]" />
                        <span className="truncate">{tEditor("header.view_live")}</span>
                      </span>
                      <TablerExternalLink className="size-3.5 shrink-0 text-[var(--bh-muted)]" />
                    </a>
                  )}

                  {/* Slug with Auto-Sync Lock */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        id="post-inspector-slug-label"
                        htmlFor="post-inspector-slug"
                        className="text-xs font-medium text-[var(--bh-ink)]"
                      >
                        {tEditor("inspector.slug_label")}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (slugEdited) {
                            setSlugEdited(false);
                            setSlug(slugify(title));
                          } else {
                            setSlug(effectiveSlug);
                            setSlugEdited(true);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)]"
                      >
                        {slugEdited ? (
                          <>
                            <IconLock className="size-3" />
                            <span>{tEditor("inspector.slug_locked")}</span>
                          </>
                        ) : (
                          <>
                            <IconLockOpen className="size-3" />
                            <span>{tEditor("inspector.slug_auto")}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <TextField
                      name="slug"
                      aria-labelledby="post-inspector-slug-label"
                      value={effectiveSlug}
                      onChange={(val) => {
                        setSlugEdited(true);
                        setSlug(val);
                      }}
                    >
                      <Input
                        id="post-inspector-slug"
                        placeholder={t("slug")}
                        className="font-mono text-xs"
                      />
                    </TextField>
                    <p className="truncate font-mono text-[11px] text-[var(--bh-muted)]">
                      {tEditor("inspector.slug_preview", {
                        slug: effectiveSlug || "untitled",
                      })}
                    </p>
                  </div>

                  {/* Excerpt */}
                  <div className="space-y-1.5">
                    <TextField name="excerpt" value={excerpt} onChange={setExcerpt}>
                      <Label className="text-xs font-medium text-[var(--bh-ink)]">
                        {tEditor("inspector.excerpt_label")}
                      </Label>
                      <TextArea
                        placeholder={tEditor("canvas.excerpt_placeholder")}
                        rows={3}
                        className="text-xs leading-relaxed"
                      />
                    </TextField>
                    <p className="text-[11px] text-[var(--bh-muted)]">
                      {tEditor("inspector.excerpt_hint")}
                    </p>
                  </div>

                  {/* Tags Chip Input */}
                  <div className="space-y-2">
                    <label
                      htmlFor="post-inspector-tags"
                      className="block text-xs font-medium text-[var(--bh-ink)]"
                    >
                      {tEditor("inspector.tags_label")}
                    </label>
                    <div className="rounded-lg border border-[var(--bh-line)] bg-[var(--bh-bg)] px-2.5 py-2 transition-colors focus-within:border-[var(--bh-ink)]">
                      {tagList.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {tagList.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 rounded-sm border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--bh-ink)]"
                            >
                              <span>#{tag}</span>
                              <button
                                type="button"
                                aria-label={tEditor("inspector.remove_tag", { tag })}
                                onClick={() =>
                                  setTagList((prev) => prev.filter((item) => item !== tag))
                                }
                                className="cursor-pointer text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                              >
                                <TablerX className="size-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <input
                        id="post-inspector-tags"
                        type="text"
                        value={tagInput}
                        onChange={(event) => setTagInput(event.target.value)}
                        onKeyDown={handleTagKeyDown}
                        onBlur={() => {
                          if (tagInput.trim()) commitTagInput(tagInput);
                        }}
                        placeholder={tEditor("inspector.tags_placeholder")}
                        className="w-full border-0 bg-transparent text-xs text-[var(--bh-ink)] outline-none placeholder:text-[var(--bh-muted)]"
                      />
                    </div>
                  </div>

                  {/* Created At DatePicker */}
                  <div>
                    <I18nProvider locale={dateLocale}>
                      <DatePicker
                        className="w-full"
                        granularity="minute"
                        hourCycle={24}
                        isDisabled={isSaving}
                        isRequired
                        name="create_at"
                        shouldForceLeadingZeros
                        value={createdAt}
                        onChange={setCreatedAt}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <Label className="text-xs font-medium text-[var(--bh-ink)]">
                            {tEditor("inspector.created_at_label")}
                          </Label>
                          <button
                            className="cursor-pointer text-[11px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)] focus-visible:underline focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={isSaving}
                            type="button"
                            onClick={() => setCreatedAt(toCalendarDateTime(now(DEFAULT_TIME_ZONE)))}
                          >
                            {t("set_now")}
                          </button>
                        </div>
                        <DateField.Group fullWidth>
                          <DateField.Input>
                            {(segment) => <DateField.Segment segment={segment} />}
                          </DateField.Input>
                          <DateField.Suffix>
                            <DatePicker.Trigger>
                              <DatePicker.TriggerIndicator />
                            </DatePicker.Trigger>
                          </DateField.Suffix>
                        </DateField.Group>
                        <DatePicker.Popover data-lenis-prevent="">
                          <Calendar aria-label={tEditor("inspector.created_at_label")}>
                            <Calendar.Header>
                              <Calendar.YearPickerTrigger>
                                <Calendar.YearPickerTriggerHeading />
                                <Calendar.YearPickerTriggerIndicator />
                              </Calendar.YearPickerTrigger>
                              <Calendar.NavButton slot="previous" />
                              <Calendar.NavButton slot="next" />
                            </Calendar.Header>
                            <Calendar.Grid>
                              <Calendar.GridHeader>
                                {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                              </Calendar.GridHeader>
                              <Calendar.GridBody>
                                {(date) => <Calendar.Cell date={date} />}
                              </Calendar.GridBody>
                            </Calendar.Grid>
                            <Calendar.YearPickerGrid>
                              <Calendar.YearPickerGridBody>
                                {({ year }) => <Calendar.YearPickerCell year={year} />}
                              </Calendar.YearPickerGridBody>
                            </Calendar.YearPickerGrid>
                          </Calendar>
                        </DatePicker.Popover>
                      </DatePicker>
                    </I18nProvider>
                  </div>

                  {/* Engagement Toggles: Comments & Reactions */}
                  <div className="space-y-3 border-t border-[var(--bh-line)] pt-4">
                    <p className="text-xs font-medium text-[var(--bh-ink)]">
                      {tEditor("inspector.engagement_label")}
                    </p>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--bh-ink-2)]">
                          {tEditor("inspector.comments_enabled_label")}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--bh-muted)]">
                          {tEditor("inspector.comments_enabled_hint")}
                        </p>
                      </div>
                      <Switch
                        aria-label={tEditor("inspector.comments_enabled_label")}
                        isSelected={commentsEnabled}
                        isDisabled={isSaving}
                        onChange={setCommentsEnabled}
                      >
                        <Switch.Content>
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                        </Switch.Content>
                      </Switch>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--bh-ink-2)]">
                          {tEditor("inspector.reactions_enabled_label")}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--bh-muted)]">
                          {tEditor("inspector.reactions_enabled_hint")}
                        </p>
                      </div>
                      <Switch
                        aria-label={tEditor("inspector.reactions_enabled_label")}
                        isSelected={reactionsEnabled}
                        isDisabled={isSaving}
                        onChange={setReactionsEnabled}
                      >
                        <Switch.Content>
                          <Switch.Control>
                            <Switch.Thumb />
                          </Switch.Control>
                        </Switch.Content>
                      </Switch>
                    </div>
                  </div>

                  {/* Post Timestamps Metadata */}
                  {(publishedAt || updatedAt) && (
                    <dl className="space-y-2 border-t border-[var(--bh-line)] pt-4 text-xs">
                      {publishedAt && (
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-[var(--bh-muted)]">
                            {tEditor("inspector.meta_published_at")}
                          </dt>
                          <dd className="font-mono text-[11px] tabular-nums text-[var(--bh-ink-2)]">
                            {dayjs(publishedAt).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
                          </dd>
                        </div>
                      )}
                      {updatedAt && (
                        <div className="flex items-center justify-between gap-2">
                          <dt className="text-[var(--bh-muted)]">
                            {tEditor("inspector.meta_updated_at")}
                          </dt>
                          <dd className="font-mono text-[11px] tabular-nums text-[var(--bh-ink-2)]">
                            {dayjs(updatedAt).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}

                  {/* Danger Zone: Delete Post */}
                  {postId && (
                    <div className="space-y-2.5 border-t border-[var(--bh-line)] pt-5">
                      <p className="text-xs font-medium text-danger">
                        {tEditor("inspector.danger_zone")}
                      </p>
                      <p className="text-xs text-[var(--bh-muted)]">
                        {tEditor("inspector.delete_hint")}
                      </p>
                      <Button
                        size="sm"
                        variant="danger-soft"
                        onPress={() => setDeleteDialogOpen(true)}
                      >
                        <TablerTrash className="size-3.5" />
                        {tEditor("inspector.delete_post")}
                      </Button>
                    </div>
                  )}
                </Drawer.Body>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>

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

        {/* Unsaved Changes Leave Confirmation AlertDialog */}
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen={leaveDialogOpen}
            isDismissable
            onOpenChange={setLeaveDialogOpen}
          >
            <AlertDialog.Container placement="center">
              <AlertDialog.Dialog className="sm:max-w-md">
                <AlertDialog.Header>
                  <AlertDialog.Heading>{tEditor("dialogs.unsaved_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-[var(--bh-ink-2)]">
                    {tEditor("dialogs.unsaved_body")}
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="ghost" onPress={() => setLeaveDialogOpen(false)}>
                    {tEditor("dialogs.unsaved_stay")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger-soft"
                    onPress={() => {
                      setLeaveDialogOpen(false);
                      router.push("/dashboard/posts");
                    }}
                  >
                    {tEditor("dialogs.unsaved_discard")}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    isDisabled={isSaving}
                    onPress={async () => {
                      const ok = await save();
                      if (ok) {
                        setLeaveDialogOpen(false);
                        router.push("/dashboard/posts");
                      }
                    }}
                  >
                    {tEditor("dialogs.unsaved_save_leave")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>

        {/* Delete Post Confirmation AlertDialog */}
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen={deleteDialogOpen}
            isDismissable={!isDeleting}
            onOpenChange={(open) => {
              if (!isDeleting) setDeleteDialogOpen(open);
            }}
          >
            <AlertDialog.Container placement="center">
              <AlertDialog.Dialog className="sm:max-w-md">
                <AlertDialog.Header>
                  <AlertDialog.Heading>{tEditor("dialogs.delete_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-[var(--bh-ink-2)]">
                    {tEditor("dialogs.delete_body", {
                      title: title.trim() || tEditor("header.untitled"),
                    })}
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    isDisabled={isDeleting}
                    onPress={() => setDeleteDialogOpen(false)}
                  >
                    {t("cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    isDisabled={isDeleting}
                    onPress={() => void handleDeleteConfirm()}
                  >
                    {tEditor("dialogs.delete_confirm")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      </div>
    </MotionConfig>
  );
}

export default Editor;
