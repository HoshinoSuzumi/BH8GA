"use client";

import "@/components/blog/post-prose.scss";
import "./editor.scss";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  EditorContent,
  Extension,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table/kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Placeholder from "@tiptap/extension-placeholder";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { BlockMath, InlineMath } from "@tiptap/extension-mathematics";
import { common, createLowlight } from "lowlight";
import { useTranslations } from "next-intl";
import { CodeBlockNodeView } from "@/components/editor/CodeBlockNodeView";
import { Tooltip } from "@/components/Tooltip";
import { BadgePopover, type BadgeEditState } from "@/components/editor/BadgePopover";
import {
  IconBadge,
  IconBold,
  IconBulletList,
  IconCodeBlock,
  IconDivider,
  IconGitHub,
  IconImage,
  IconInlineCode,
  IconItalic,
  IconLink,
  IconMath,
  IconOrderedList,
  IconQuote,
  IconRedo,
  IconRepo,
  IconStrike,
  IconTable,
  IconTaskList,
  IconUndo,
} from "@/components/editor/EditorIcons";
import { ImagePopover } from "@/components/editor/ImagePopover";
import {
  InlineBadgeExtension,
  deleteInlineBadgeInEditor,
  handleInlineBadgePaste,
  insertInlineBadgeInEditor,
  updateInlineBadgeInEditor,
} from "@/components/editor/InlineBadgeExtension";
import { LinkPopover } from "@/components/editor/LinkPopover";
import { MathPopover, type MathEditState } from "@/components/editor/MathPopover";
import { SlashCommandMenu, type SlashCommandItem } from "@/components/editor/SlashCommandMenu";
import { BadgeSvgIcon } from "@/components/editor/InlineBadgeRenderer";
import TablerBrandSteam from "@/components/Icons/TablerBrandSteam";
import type { InlineBadgeData, InlineBadgeKind } from "@/lib/inline-badges";
import type { TocHeading } from "@/lib/md2html";

const lowlight = createLowlight(common);

const CustomCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView);
  },
}).configure({
  lowlight,
  defaultLanguage: "text",
});

// Pandoc / remark-math safe inline math tokenizer: avoids matching currency like "$5 or $10".
const SafeInlineMath = InlineMath.extend({
  markdownTokenizer: {
    name: "inlineMath",
    level: "inline",
    start: (src: string) => src.indexOf("$"),
    tokenize: (src: string) => {
      if (src.startsWith("$$")) return undefined;
      const match = src.match(/^\$(?!\s)(?:[^$\n]*?[^\s$\\]|[^\s$\\])\$(?!\d|\$)/);
      if (!match) return undefined;
      const fullMatch = match[0];
      const latex = fullMatch.slice(1, -1).trim();
      if (!latex) return undefined;
      return {
        type: "inlineMath",
        raw: fullMatch,
        latex,
      };
    },
  },
});

type SlashState = {
  from: number;
  to: number;
  query: string;
  position: { top: number; left: number };
};

export type WysiwygEditorHandle = {
  focusStart: () => void;
  focusEnd: () => void;
  scrollToHeading: (index: number) => void;
  syncFromExternalMarkdown: (markdown: string) => void;
};

export type WysiwygEditorProps = {
  value: string;
  onChange: (markdown: string) => void;
  onSave?: () => void;
  onUploadImage?: (file: File) => Promise<{ url: string; alt: string } | null>;
  onHeadingsChange?: (headings: TocHeading[]) => void;
  placeholder?: string;
  /** Optional header content rendered above the body inside the same centered column (e.g. inline title/excerpt). */
  headerSlot?: React.ReactNode;
  /** Sticky offset in px for the formatting toolbar (e.g. 56 when under the 56px studio header, 0 inside split pane). */
  toolbarTopClass?: string;
  /** Container class overrides. */
  canvasClassName?: string;
  /** Optional classes applied to the `.post-prose` container (defaults to blog spacing). */
  proseClassName?: string;
  /** Optional `lang` attribute applied to the prose container for locale-accurate typography. */
  contentLang?: string;
};

function slugifyHeading(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || "section";
}

function extractHeadingsFromEditor(editor: Editor): TocHeading[] {
  const headings: TocHeading[] = [];
  const used = new Set<string>();

  editor.state.doc.descendants((node) => {
    if (node.type.name === "heading") {
      const level = Number(node.attrs.level);
      if (level >= 1 && level <= 4) {
        const text = node.textContent.replace(/\s+/g, " ").trim();
        if (text) {
          const base = slugifyHeading(text);
          let id = base;
          let suffix = 2;
          while (used.has(id)) {
            id = `${base}-${suffix}`;
            suffix += 1;
          }
          used.add(id);
          headings.push({ id, text, level: level as 1 | 2 | 3 | 4 });
        }
      }
    }
  });

  return headings;
}

function detectSlashTrigger(editor: Editor): SlashState | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;

  const { $from } = selection;
  if ($from.parent.type.name !== "paragraph") return null;

  const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  const match = textBefore.match(/(?:^|\s)\/([^\s/]*)$/);
  if (!match) return null;

  const query = match[1] ?? "";
  const slashLength = query.length + 1;
  const from = selection.from - slashLength;
  const to = selection.from;

  try {
    const coords = editor.view.coordsAtPos(selection.from);
    const menuWidth = 288;
    const menuHeight = 328;
    const left = Math.min(
      Math.max(12, coords.left),
      Math.max(12, window.innerWidth - menuWidth - 12),
    );
    const preferBelow = coords.bottom + 8 + menuHeight < window.innerHeight;
    const top = preferBelow ? coords.bottom + 8 : Math.max(12, coords.top - menuHeight - 8);
    return { from, to, query, position: { top, left } };
  } catch {
    return null;
  }
}

export const WysiwygEditor = forwardRef<WysiwygEditorHandle, WysiwygEditorProps>(
  function WysiwygEditor(
    {
      value,
      onChange,
      onSave,
      onUploadImage,
      onHeadingsChange,
      placeholder,
      headerSlot,
      toolbarTopClass = "top-0",
      canvasClassName = "mx-auto w-full max-w-[44rem] px-5 pt-10 pb-28 sm:px-6",
      proseClassName = "mt-8 sm:mt-10",
      contentLang,
    },
    ref,
  ) {
    const t = useTranslations("postEditor");
    const lastEmittedMarkdownRef = useRef<string>(value);
    const onChangeRef = useRef(onChange);
    const onSaveRef = useRef(onSave);
    const onUploadImageRef = useRef(onUploadImage);
    const onHeadingsChangeRef = useRef(onHeadingsChange);

    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onUploadImageRef.current = onUploadImage;
    onHeadingsChangeRef.current = onHeadingsChange;

    const [linkOpen, setLinkOpen] = useState(false);
    const [linkInitialUrl, setLinkInitialUrl] = useState("");
    const [imageOpen, setImageOpen] = useState(false);
    const [mathState, setMathState] = useState<MathEditState | null>(null);
    const [badgeState, setBadgeState] = useState<BadgeEditState | null>(null);
    const [slashState, setSlashState] = useState<SlashState | null>(null);
    const [slashIndex, setSlashIndex] = useState(0);

    const slashStateRef = useRef<SlashState | null>(null);
    const slashItemsRef = useRef<SlashCommandItem[]>([]);
    const slashIndexRef = useRef(0);
    const executeSlashItemRef = useRef<(item: SlashCommandItem) => void>(() => {});
    const openLinkPopoverRef = useRef<() => void>(() => {});

    slashStateRef.current = slashState;
    slashIndexRef.current = slashIndex;

    const openMathEditor = useCallback((kind: "inline" | "block", latex = "", pos?: number) => {
      setMathState({ kind, latex, pos });
    }, []);

    const openBadgeEditor = useCallback(
      (options: { initialKind?: InlineBadgeKind; data?: InlineBadgeData; pos?: number } = {}) => {
        setBadgeState(options);
      },
      [],
    );

    const shortcutExtension = useMemo(
      () =>
        Extension.create({
          name: "bhEditorShortcuts",
          addKeyboardShortcuts() {
            return {
              "Mod-s": () => {
                onSaveRef.current?.();
                return true;
              },
              "Mod-k": () => {
                openLinkPopoverRef.current();
                return true;
              },
            };
          },
        }),
      [],
    );

    const extensions = useMemo(
      () => [
        StarterKit.configure({
          codeBlock: false,
          heading: { levels: [1, 2, 3, 4] },
          link: {
            openOnClick: false,
            autolink: true,
            HTMLAttributes: {
              rel: "noopener noreferrer",
            },
          },
        }),
        CustomCodeBlock,
        TableKit.configure({
          table: {
            resizable: false,
          },
        }),
        TaskList,
        TaskItem.configure({
          nested: true,
        }),
        Image.configure({
          inline: false,
          allowBase64: false,
        }),
        Placeholder.configure({
          placeholder: placeholder ?? t("canvas.body_placeholder"),
        }),
        BlockMath.configure({
          katexOptions: {
            displayMode: true,
            output: "mathml",
            throwOnError: false,
          },
          onClick: (node, pos) => {
            openMathEditor("block", String(node.attrs.latex ?? ""), pos);
          },
        }),
        SafeInlineMath.configure({
          katexOptions: {
            displayMode: false,
            output: "mathml",
            throwOnError: false,
          },
          onClick: (node, pos) => {
            openMathEditor("inline", String(node.attrs.latex ?? ""), pos);
          },
        }),
        InlineBadgeExtension.configure({
          onClick: (data, pos) => {
            openBadgeEditor({ data, pos });
          },
        }),
        Markdown.configure({
          markedOptions: {
            gfm: true,
            breaks: false,
          },
        }),
        shortcutExtension,
      ],
      [openBadgeEditor, openMathEditor, placeholder, shortcutExtension, t],
    );

    const uploadAndInsertImages = useCallback(
      async (targetEditor: Editor, files: File[], insertPos?: number) => {
        const uploader = onUploadImageRef.current;
        if (!uploader) return;

        for (const file of files) {
          if (!file.type.startsWith("image/")) continue;
          const uploaded = await uploader(file);
          if (!uploaded) continue;

          if (insertPos !== undefined) {
            targetEditor
              .chain()
              .focus()
              .insertContentAt(insertPos, {
                type: "image",
                attrs: { src: uploaded.url, alt: uploaded.alt },
              })
              .run();
          } else {
            targetEditor.chain().focus().setImage({ src: uploaded.url, alt: uploaded.alt }).run();
          }
        }
      },
      [],
    );

    const editor = useEditor({
      immediatelyRender: false,
      extensions,
      content: value,
      contentType: "markdown",
      editorProps: {
        attributes: {
          spellcheck: "true",
        },
        handleKeyDown(_view, event) {
          const currentSlash = slashStateRef.current;
          if (!currentSlash) return false;
          const currentItems = slashItemsRef.current;

          if (event.key === "ArrowDown") {
            event.preventDefault();
            if (currentItems.length > 0) {
              setSlashIndex((prev) => (prev + 1) % currentItems.length);
            }
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            if (currentItems.length > 0) {
              setSlashIndex((prev) => (prev - 1 + currentItems.length) % currentItems.length);
            }
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            const chosen = currentItems[slashIndexRef.current];
            if (chosen) {
              event.preventDefault();
              executeSlashItemRef.current(chosen);
              return true;
            }
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setSlashState(null);
            return true;
          }
          return false;
        },
        handlePaste(view, event) {
          const files = event.clipboardData?.files;
          if (files && files.length > 0 && onUploadImageRef.current) {
            const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
            if (imageFiles.length > 0) {
              event.preventDefault();
              const currentEditor = editorRef.current;
              if (currentEditor) {
                void uploadAndInsertImages(currentEditor, imageFiles, view.state.selection.from);
              }
              return true;
            }
          }
          return handleInlineBadgePaste(view, event);
        },
        handleDrop(view, event, _slice, moved) {
          if (moved || !onUploadImageRef.current) return false;
          const files = event.dataTransfer?.files;
          if (!files || files.length === 0) return false;
          const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
          if (imageFiles.length === 0) return false;

          event.preventDefault();
          const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const currentEditor = editorRef.current;
          if (currentEditor) {
            void uploadAndInsertImages(currentEditor, imageFiles, coords?.pos);
          }
          return true;
        },
      },
      onCreate({ editor: createdEditor }) {
        lastEmittedMarkdownRef.current = value;
        onHeadingsChangeRef.current?.(extractHeadingsFromEditor(createdEditor));
      },
      onUpdate({ editor: updatedEditor }) {
        const md = updatedEditor.getMarkdown();
        lastEmittedMarkdownRef.current = md;
        onChangeRef.current(md);
        onHeadingsChangeRef.current?.(extractHeadingsFromEditor(updatedEditor));

        const nextSlash = detectSlashTrigger(updatedEditor);
        setSlashState(nextSlash);
        setSlashIndex(0);
      },
      onSelectionUpdate({ editor: activeEditor }) {
        const nextSlash = detectSlashTrigger(activeEditor);
        setSlashState(nextSlash);
        if (!nextSlash) setSlashIndex(0);
      },
    });

    const editorRef = useRef<Editor | null>(null);
    editorRef.current = editor;

    // Sync external Markdown changes (e.g. from Source mode) without echo loops.
    useEffect(() => {
      if (!editor) return;
      if (value === lastEmittedMarkdownRef.current) return;
      lastEmittedMarkdownRef.current = value;
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
      onHeadingsChangeRef.current?.(extractHeadingsFromEditor(editor));
    }, [editor, value]);

    useImperativeHandle(
      ref,
      () => ({
        focusStart: () => {
          editor?.chain().focus("start").run();
        },
        focusEnd: () => {
          editor?.chain().focus("end").run();
        },
        scrollToHeading: (index: number) => {
          if (!editor) return;
          const domNodes = editor.view.dom.querySelectorAll<HTMLElement>("h1, h2, h3, h4");
          const target = domNodes[index];
          if (target) {
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
          }
        },
        syncFromExternalMarkdown: (markdown: string) => {
          if (!editor) return;
          lastEmittedMarkdownRef.current = markdown;
          editor.commands.setContent(markdown, { contentType: "markdown", emitUpdate: false });
          onHeadingsChangeRef.current?.(extractHeadingsFromEditor(editor));
        },
      }),
      [editor],
    );

    const openLinkPopover = useCallback(() => {
      if (!editor) return;
      const href = editor.getAttributes("link").href;
      setLinkInitialUrl(typeof href === "string" ? href : "");
      setLinkOpen(true);
    }, [editor]);

    openLinkPopoverRef.current = openLinkPopover;

    const handleApplyLink = (url: string) => {
      if (!editor) return;
      if (editor.state.selection.empty && !editor.isActive("link")) {
        editor
          .chain()
          .focus()
          .insertContent({
            type: "text",
            text: url,
            marks: [{ type: "link", attrs: { href: url } }],
          })
          .run();
      } else {
        editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
      }
      setLinkOpen(false);
    };

    const handleRemoveLink = () => {
      if (!editor) return;
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
    };

    const handleUploadFromPopover = async (file: File) => {
      if (!editor || !onUploadImageRef.current) return;
      const uploaded = await onUploadImageRef.current(file);
      if (uploaded) {
        editor.chain().focus().setImage({ src: uploaded.url, alt: uploaded.alt }).run();
      }
    };

    const handleInsertImageUrl = (url: string, alt: string) => {
      if (!editor) return;
      editor.chain().focus().setImage({ src: url, alt }).run();
    };

    const handleApplyMath = (latex: string, state: MathEditState) => {
      if (!editor) return;
      if (state.pos !== undefined) {
        if (state.kind === "block") {
          editor.chain().focus().updateBlockMath({ latex, pos: state.pos }).run();
        } else {
          editor.chain().focus().updateInlineMath({ latex, pos: state.pos }).run();
        }
      } else if (state.kind === "block") {
        editor.chain().focus().insertBlockMath({ latex }).run();
      } else {
        editor.chain().focus().insertInlineMath({ latex }).run();
      }
      setMathState(null);
    };

    const handleDeleteMath = (state: MathEditState) => {
      if (!editor || state.pos === undefined) {
        setMathState(null);
        return;
      }
      if (state.kind === "block") {
        editor.chain().focus().deleteBlockMath({ pos: state.pos }).run();
      } else {
        editor.chain().focus().deleteInlineMath({ pos: state.pos }).run();
      }
      setMathState(null);
    };

    const handleApplyBadge = (data: InlineBadgeData, state: BadgeEditState) => {
      if (!editor) return;
      if (state.pos !== undefined) {
        updateInlineBadgeInEditor(editor, data, state.pos);
      } else {
        insertInlineBadgeInEditor(editor, data);
      }
      setBadgeState(null);
    };

    const handleDeleteBadge = (state: BadgeEditState) => {
      if (!editor || state.pos === undefined) {
        setBadgeState(null);
        return;
      }
      deleteInlineBadgeInEditor(editor, state.pos);
      setBadgeState(null);
    };

    const allSlashItems = useMemo<SlashCommandItem[]>(() => {
      if (!editor) return [];
      return [
        {
          id: "heading1",
          title: t("slash.items.heading1.title"),
          description: t("slash.items.heading1.description"),
          keywords: ["h1", "heading", "title", "标题", "一级标题"],
          shortcut: "#",
          icon: <span className="font-mono text-[11px] font-semibold">H1</span>,
          run: () => editor.chain().focus().setHeading({ level: 1 }).run(),
        },
        {
          id: "heading2",
          title: t("slash.items.heading2.title"),
          description: t("slash.items.heading2.description"),
          keywords: ["h2", "heading", "section", "标题", "二级标题"],
          shortcut: "##",
          icon: <span className="font-mono text-[11px] font-semibold">H2</span>,
          run: () => editor.chain().focus().setHeading({ level: 2 }).run(),
        },
        {
          id: "heading3",
          title: t("slash.items.heading3.title"),
          description: t("slash.items.heading3.description"),
          keywords: ["h3", "heading", "subsection", "标题", "三级标题"],
          shortcut: "###",
          icon: <span className="font-mono text-[11px] font-semibold">H3</span>,
          run: () => editor.chain().focus().setHeading({ level: 3 }).run(),
        },
        {
          id: "heading4",
          title: t("slash.items.heading4.title"),
          description: t("slash.items.heading4.description"),
          keywords: ["h4", "heading", "标题", "四级标题"],
          shortcut: "####",
          icon: <span className="font-mono text-[11px] font-semibold">H4</span>,
          run: () => editor.chain().focus().setHeading({ level: 4 }).run(),
        },
        {
          id: "bullet_list",
          title: t("slash.items.bullet_list.title"),
          description: t("slash.items.bullet_list.description"),
          keywords: ["ul", "bullet", "list", "列表", "无序"],
          shortcut: "-",
          icon: <IconBulletList className="size-3.5" />,
          run: () => editor.chain().focus().toggleBulletList().run(),
        },
        {
          id: "ordered_list",
          title: t("slash.items.ordered_list.title"),
          description: t("slash.items.ordered_list.description"),
          keywords: ["ol", "number", "ordered", "list", "列表", "有序", "编号"],
          shortcut: "1.",
          icon: <IconOrderedList className="size-3.5" />,
          run: () => editor.chain().focus().toggleOrderedList().run(),
        },
        {
          id: "task_list",
          title: t("slash.items.task_list.title"),
          description: t("slash.items.task_list.description"),
          keywords: ["todo", "task", "check", "checkbox", "任务", "清单", "待办"],
          shortcut: "[]",
          icon: <IconTaskList className="size-3.5" />,
          run: () => editor.chain().focus().toggleTaskList().run(),
        },
        {
          id: "quote",
          title: t("slash.items.quote.title"),
          description: t("slash.items.quote.description"),
          keywords: ["quote", "blockquote", "引用"],
          shortcut: ">",
          icon: <IconQuote className="size-3.5" />,
          run: () => editor.chain().focus().toggleBlockquote().run(),
        },
        {
          id: "code_block",
          title: t("slash.items.code_block.title"),
          description: t("slash.items.code_block.description"),
          keywords: ["code", "fence", "snippet", "代码", "代码块"],
          shortcut: "```",
          icon: <IconCodeBlock className="size-3.5" />,
          run: () => editor.chain().focus().toggleCodeBlock().run(),
        },
        {
          id: "table",
          title: t("slash.items.table.title"),
          description: t("slash.items.table.description"),
          keywords: ["table", "grid", "gfm", "表格"],
          icon: <IconTable className="size-3.5" />,
          run: () =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
        },
        {
          id: "image",
          title: t("slash.items.image.title"),
          description: t("slash.items.image.description"),
          keywords: ["image", "img", "photo", "picture", "upload", "图片", "上传"],
          icon: <IconImage className="size-3.5" />,
          run: () => setImageOpen(true),
        },
        {
          id: "github_user",
          title: t("slash.items.github_user.title"),
          description: t("slash.items.github_user.description"),
          keywords: ["github", "gh", "user", "avatar", "用户", "头像", "徽章"],
          shortcut: ":gh",
          icon: <IconGitHub className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "gh" }),
        },
        {
          id: "github_repo",
          title: t("slash.items.github_repo.title"),
          description: t("slash.items.github_repo.description"),
          keywords: ["repo", "gh-repo", "github", "repository", "仓库", "开源", "项目"],
          shortcut: ":gh-repo",
          icon: <IconRepo className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "gh-repo" }),
        },
        {
          id: "steam_game",
          title: t("slash.items.steam_game.title"),
          description: t("slash.items.steam_game.description"),
          keywords: ["steam", "game", "appid", "store", "游戏", "蒸汽", "商店", "徽章"],
          shortcut: ":steam",
          icon: <TablerBrandSteam className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "steam" }),
        },
        {
          id: "music_badge",
          title: t("slash.items.music_badge.title"),
          description: t("slash.items.music_badge.description"),
          keywords: [
            "music",
            "song",
            "playlist",
            "apple",
            "netease",
            "163",
            "音乐",
            "歌曲",
            "歌单",
            "网易云",
            "徽章",
          ],
          shortcut: ":music",
          icon: <BadgeSvgIcon icon="music" className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "music" }),
        },
        {
          id: "movie_badge",
          title: t("slash.items.movie_badge.title"),
          description: t("slash.items.movie_badge.description"),
          keywords: [
            "movie",
            "film",
            "tv",
            "series",
            "anime",
            "tmdb",
            "imdb",
            "bangumi",
            "neodb",
            "电影",
            "剧集",
            "影视",
            "番剧",
            "动漫",
            "徽章",
          ],
          shortcut: ":movie",
          icon: <BadgeSvgIcon icon="movie" className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "movie" }),
        },
        {
          id: "book_badge",
          title: t("slash.items.book_badge.title"),
          description: t("slash.items.book_badge.description"),
          keywords: [
            "book",
            "read",
            "reading",
            "isbn",
            "neodb",
            "openlibrary",
            "书籍",
            "图书",
            "读书",
            "书单",
            "徽章",
          ],
          shortcut: ":book",
          icon: <BadgeSvgIcon icon="book" className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "book" }),
        },
        {
          id: "link_badge",
          title: t("slash.items.link_badge.title"),
          description: t("slash.items.link_badge.description"),
          keywords: ["badge", "pill", "chip", "link", "徽章", "胶囊", "链接"],
          shortcut: ":badge",
          icon: <IconBadge className="size-3.5" />,
          run: () => openBadgeEditor({ initialKind: "badge" }),
        },
        {
          id: "inline_math",
          title: t("slash.items.inline_math.title"),
          description: t("slash.items.inline_math.description"),
          keywords: ["math", "latex", "katex", "formula", "inline", "公式", "行内公式"],
          shortcut: "$",
          icon: <IconMath className="size-3.5" />,
          run: () => openMathEditor("inline", ""),
        },
        {
          id: "block_math",
          title: t("slash.items.block_math.title"),
          description: t("slash.items.block_math.description"),
          keywords: ["math", "latex", "katex", "formula", "block", "equation", "公式", "公式块"],
          shortcut: "$$",
          icon: <span className="font-mono text-[10px] font-semibold">$$</span>,
          run: () => openMathEditor("block", ""),
        },
        {
          id: "divider",
          title: t("slash.items.divider.title"),
          description: t("slash.items.divider.description"),
          keywords: ["hr", "divider", "line", "rule", "分割线", "分隔线"],
          shortcut: "---",
          icon: <IconDivider className="size-3.5" />,
          run: () => editor.chain().focus().setHorizontalRule().run(),
        },
        {
          id: "paragraph",
          title: t("slash.items.paragraph.title"),
          description: t("slash.items.paragraph.description"),
          keywords: ["p", "text", "paragraph", "正文", "段落"],
          icon: <span className="font-mono text-[11px]">¶</span>,
          run: () => editor.chain().focus().setParagraph().run(),
        },
      ];
    }, [editor, openBadgeEditor, openMathEditor, t]);

    const filteredSlashItems = useMemo(() => {
      if (!slashState) return [];
      const q = slashState.query.trim().toLowerCase();
      if (!q) return allSlashItems;
      return allSlashItems.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.toLowerCase().includes(q)),
      );
    }, [allSlashItems, slashState]);

    slashItemsRef.current = filteredSlashItems;

    const executeSlashItem = useCallback(
      (item: SlashCommandItem) => {
        if (!editor || !slashStateRef.current) return;
        const { from, to } = slashStateRef.current;
        setSlashState(null);
        editor.chain().focus().deleteRange({ from, to }).run();
        item.run();
      },
      [editor],
    );

    executeSlashItemRef.current = executeSlashItem;

    const toolbarState = useEditorState({
      editor,
      selector: ({ editor: e }) => {
        if (!e) {
          return {
            canUndo: false,
            canRedo: false,
            headingLevel: 0,
            bold: false,
            italic: false,
            strike: false,
            code: false,
            link: false,
            bulletList: false,
            orderedList: false,
            taskList: false,
            blockquote: false,
            codeBlock: false,
            inTable: false,
          };
        }
        const headingLevel = e.isActive("heading", { level: 1 })
          ? 1
          : e.isActive("heading", { level: 2 })
            ? 2
            : e.isActive("heading", { level: 3 })
              ? 3
              : e.isActive("heading", { level: 4 })
                ? 4
                : 0;
        return {
          canUndo: e.can().undo(),
          canRedo: e.can().redo(),
          headingLevel,
          bold: e.isActive("bold"),
          italic: e.isActive("italic"),
          strike: e.isActive("strike"),
          code: e.isActive("code"),
          link: e.isActive("link"),
          bulletList: e.isActive("bulletList"),
          orderedList: e.isActive("orderedList"),
          taskList: e.isActive("taskList"),
          blockquote: e.isActive("blockquote"),
          codeBlock: e.isActive("codeBlock"),
          inTable: e.isActive("table"),
        };
      },
    });

    const active = toolbarState ?? {
      canUndo: false,
      canRedo: false,
      headingLevel: 0,
      bold: false,
      italic: false,
      strike: false,
      code: false,
      link: false,
      bulletList: false,
      orderedList: false,
      taskList: false,
      blockquote: false,
      codeBlock: false,
      inTable: false,
    };

    const handleHeadingSelect = (nextLevel: number) => {
      if (!editor) return;
      if (nextLevel === 0) {
        editor.chain().focus().setParagraph().run();
      } else {
        editor
          .chain()
          .focus()
          .toggleHeading({ level: nextLevel as 1 | 2 | 3 | 4 })
          .run();
      }
    };

    return (
      <div className="flex min-h-full flex-col">
        {/* Sticky minimal formatting toolbar */}
        <div
          className={`sticky ${toolbarTopClass} z-20 border-b border-[var(--bh-line)] bg-[var(--bh-bg)]/90 backdrop-blur-[10px]`}
        >
          <div className="mx-auto flex max-w-[54rem] flex-wrap items-center justify-center gap-0.5 px-3 py-1.5">
            <ToolbarBtn
              label={t("toolbar.undo")}
              disabled={!active.canUndo}
              onClick={() => editor?.chain().focus().undo().run()}
            >
              <IconUndo className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.redo")}
              disabled={!active.canRedo}
              onClick={() => editor?.chain().focus().redo().run()}
            >
              <IconRedo className="size-3.5" />
            </ToolbarBtn>

            <ToolbarSep />

            <select
              aria-label={t("toolbar.paragraph")}
              value={active.headingLevel}
              onChange={(event) => handleHeadingSelect(Number(event.target.value))}
              className="h-7 cursor-pointer rounded-sm border border-transparent bg-transparent px-1.5 text-xs font-medium text-[var(--bh-ink)] transition-colors hover:bg-[var(--bh-signal-soft)] focus:border-[var(--bh-line-strong)] focus:outline-none"
            >
              <option value={0} className="bg-[var(--bh-surface)] text-[var(--bh-ink)]">
                {t("toolbar.paragraph")}
              </option>
              <option value={1} className="bg-[var(--bh-surface)] text-[var(--bh-ink)]">
                H1 · {t("toolbar.heading1")}
              </option>
              <option value={2} className="bg-[var(--bh-surface)] text-[var(--bh-ink)]">
                H2 · {t("toolbar.heading2")}
              </option>
              <option value={3} className="bg-[var(--bh-surface)] text-[var(--bh-ink)]">
                H3 · {t("toolbar.heading3")}
              </option>
              <option value={4} className="bg-[var(--bh-surface)] text-[var(--bh-ink)]">
                H4 · {t("toolbar.heading4")}
              </option>
            </select>

            <ToolbarSep />

            <ToolbarBtn
              label={`${t("toolbar.bold")} (⌘B)`}
              active={active.bold}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <IconBold className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={`${t("toolbar.italic")} (⌘I)`}
              active={active.italic}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <IconItalic className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.strikethrough")}
              active={active.strike}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
            >
              <IconStrike className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={`${t("toolbar.inline_code")} (⌘E)`}
              active={active.code}
              onClick={() => editor?.chain().focus().toggleCode().run()}
            >
              <IconInlineCode className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={`${t("toolbar.link")} (⌘K)`}
              active={active.link}
              onClick={openLinkPopover}
            >
              <IconLink className="size-3.5" />
            </ToolbarBtn>

            <ToolbarSep />

            <ToolbarBtn
              label={t("toolbar.bullet_list")}
              active={active.bulletList}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <IconBulletList className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.ordered_list")}
              active={active.orderedList}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <IconOrderedList className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.task_list")}
              active={active.taskList}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
            >
              <IconTaskList className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.quote")}
              active={active.blockquote}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <IconQuote className="size-3.5" />
            </ToolbarBtn>

            <ToolbarSep />

            <ToolbarBtn
              label={t("toolbar.code_block")}
              active={active.codeBlock}
              onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
            >
              <IconCodeBlock className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.table")}
              active={active.inTable}
              onClick={() =>
                editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
            >
              <IconTable className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label={t("toolbar.image")} onClick={() => setImageOpen(true)}>
              <IconImage className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.inline_badge")}
              onClick={() => openBadgeEditor({ initialKind: "gh" })}
            >
              <IconBadge className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.inline_math")}
              onClick={() => openMathEditor("inline", "")}
            >
              <IconMath className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label={t("toolbar.block_math")} onClick={() => openMathEditor("block", "")}>
              <span className="font-mono text-[10px] font-semibold">$$</span>
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.divider")}
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
            >
              <IconDivider className="size-3.5" />
            </ToolbarBtn>
          </div>

          {/* Contextual Table Controls Bar */}
          {active.inTable && editor && (
            <div className="border-t border-[var(--bh-line)] bg-[var(--bh-subtle)]/70 px-3 py-1">
              <div className="mx-auto flex max-w-[54rem] flex-wrap items-center justify-center gap-1 text-[11px]">
                <TableActionBtn onClick={() => editor.chain().focus().addRowBefore().run()}>
                  {t("toolbar.table_add_row_before")}
                </TableActionBtn>
                <TableActionBtn onClick={() => editor.chain().focus().addRowAfter().run()}>
                  {t("toolbar.table_add_row_after")}
                </TableActionBtn>
                <TableActionBtn onClick={() => editor.chain().focus().deleteRow().run()}>
                  {t("toolbar.table_delete_row")}
                </TableActionBtn>
                <ToolbarSep />
                <TableActionBtn onClick={() => editor.chain().focus().addColumnBefore().run()}>
                  {t("toolbar.table_add_col_before")}
                </TableActionBtn>
                <TableActionBtn onClick={() => editor.chain().focus().addColumnAfter().run()}>
                  {t("toolbar.table_add_col_after")}
                </TableActionBtn>
                <TableActionBtn onClick={() => editor.chain().focus().deleteColumn().run()}>
                  {t("toolbar.table_delete_col")}
                </TableActionBtn>
                <ToolbarSep />
                <TableActionBtn onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
                  {t("toolbar.table_toggle_header")}
                </TableActionBtn>
                <TableActionBtn danger onClick={() => editor.chain().focus().deleteTable().run()}>
                  {t("toolbar.table_delete")}
                </TableActionBtn>
              </div>
            </div>
          )}
        </div>

        {/* Centered Editorial Writing Canvas — 100% matched to /[locale]/posts/[slug] */}
        <div className={canvasClassName}>
          {headerSlot}

          <div lang={contentLang} className={`post-prose bh-wysiwyg-prose ${proseClassName}`}>
            <EditorContent editor={editor} />
          </div>
        </div>

        {/* Floating Selection BubbleMenu */}
        {editor && (
          <BubbleMenu
            editor={editor}
            options={{ placement: "top", offset: 8 }}
            shouldShow={({ editor: e, state }) => {
              if (state.selection.empty) return false;
              if (e.isActive("codeBlock")) return false;
              if (e.isActive("image")) return false;
              if (e.isActive("inlineBadge")) return false;
              return true;
            }}
            className="z-40 flex items-center gap-0.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-1 shadow-lg"
          >
            <ToolbarBtn
              label={t("toolbar.bold")}
              active={active.bold}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <IconBold className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.italic")}
              active={active.italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <IconItalic className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.strikethrough")}
              active={active.strike}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <IconStrike className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.inline_code")}
              active={active.code}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <IconInlineCode className="size-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label={t("toolbar.link")} active={active.link} onClick={openLinkPopover}>
              <IconLink className="size-3.5" />
            </ToolbarBtn>

            <ToolbarSep />

            <ToolbarBtn
              label={t("toolbar.heading2")}
              active={active.headingLevel === 2}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <span className="font-mono text-[11px] font-semibold">H2</span>
            </ToolbarBtn>
            <ToolbarBtn
              label={t("toolbar.heading3")}
              active={active.headingLevel === 3}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <span className="font-mono text-[11px] font-semibold">H3</span>
            </ToolbarBtn>
          </BubbleMenu>
        )}

        {/* Slash Command Menu */}
        <SlashCommandMenu
          isOpen={Boolean(slashState)}
          position={slashState?.position ?? { top: 0, left: 0 }}
          items={filteredSlashItems}
          selectedIndex={slashIndex}
          onSelectIndex={setSlashIndex}
          onExecute={executeSlashItem}
        />

        {/* Inline Popovers */}
        <LinkPopover
          isOpen={linkOpen}
          initialUrl={linkInitialUrl}
          onApply={handleApplyLink}
          onRemove={handleRemoveLink}
          onClose={() => setLinkOpen(false)}
        />

        <ImagePopover
          isOpen={imageOpen}
          onUploadFile={handleUploadFromPopover}
          onInsertUrl={handleInsertImageUrl}
          onClose={() => setImageOpen(false)}
        />

        <MathPopover
          state={mathState}
          onApply={handleApplyMath}
          onDelete={handleDeleteMath}
          onClose={() => setMathState(null)}
        />

        <BadgePopover
          state={badgeState}
          onApply={handleApplyBadge}
          onDelete={handleDeleteBadge}
          onClose={() => setBadgeState(null)}
        />
      </div>
    );
  },
);

function ToolbarBtn({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={label} delay={250} isDisabled={disabled}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(event) => {
          // Keep ProseMirror selection intact when clicking formatting controls.
          event.preventDefault();
        }}
        onClick={onClick}
        className={`inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-sm px-1.5 transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] disabled:cursor-not-allowed disabled:opacity-35 ${
          active
            ? "bg-[var(--bh-signal)] text-[var(--bh-bg)]"
            : "text-[var(--bh-item)] hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)]"
        }`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

function TableActionBtn({
  onClick,
  danger = false,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`cursor-pointer rounded-xs px-2 py-0.5 transition-colors ${
        danger
          ? "text-danger hover:bg-danger/10"
          : "text-[var(--bh-ink-2)] hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)]"
      }`}
    >
      {children}
    </button>
  );
}

function ToolbarSep() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px bg-[var(--bh-line)]" />;
}
