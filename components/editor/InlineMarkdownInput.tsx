"use client";

import "@/components/blog/post-prose.scss";
import "./editor.scss";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, Extension, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";
import { useTranslations } from "next-intl";
import { BadgePopover, type BadgeEditState } from "@/components/editor/BadgePopover";
import { IconBadge, IconLink, IconMarkdown } from "@/components/editor/EditorIcons";
import {
  InlineBadgeExtension,
  deleteInlineBadgeInEditor,
  handleInlineBadgePaste,
  insertInlineBadgeInEditor,
  updateInlineBadgeInEditor,
} from "@/components/editor/InlineBadgeExtension";
import { LinkPopover } from "@/components/editor/LinkPopover";
import { Tooltip } from "@/components/Tooltip";
import {
  parseAutoBadgeFromClipboard,
  serializeInlineBadge,
  shouldAutoConvertRawMarkdownPaste,
  type InlineBadgeData,
  type InlineBadgeKind,
} from "@/lib/inline-badges";

export interface InlineMarkdownInputProps {
  label: string;
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  defaultBadgeKind?: InlineBadgeKind;
  maxLength?: number;
  disabled?: boolean;
  leading?: ReactNode;
}

function normalizeInlineMarkdown(raw: string): string {
  return raw.replace(/\r?\n+/g, " ").trim();
}

export function InlineMarkdownInput({
  label,
  value,
  onChange,
  placeholder,
  defaultBadgeKind = "badge",
  maxLength = 600,
  disabled = false,
  leading,
}: InlineMarkdownInputProps) {
  const tEditor = useTranslations("postEditor");
  const [sourceMode, setSourceMode] = useState(false);
  const [badgeState, setBadgeState] = useState<BadgeEditState | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkInitialUrl, setLinkInitialUrl] = useState("");

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastEmittedRef = useRef(value);
  const sourceInputRef = useRef<HTMLInputElement>(null);

  const openBadgeEditor = useCallback((state: BadgeEditState) => {
    setLinkOpen(false);
    setBadgeState(state);
  }, []);

  const openLinkEditorRef = useRef<() => void>(() => {});

  const shortcutExtension = useMemo(
    () =>
      Extension.create({
        name: "bh8gaInlineShortcuts",
        addKeyboardShortcuts() {
          return {
            "Mod-k": () => {
              openLinkEditorRef.current();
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
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        codeBlock: false,
        horizontalRule: false,
        hardBreak: false,
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: "noopener noreferrer",
          },
        },
      }),
      Placeholder.configure({
        placeholder: placeholder ?? "",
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
    [openBadgeEditor, placeholder, shortcutExtension],
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions,
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        "aria-label": label,
        spellcheck: "true",
      },
      handlePaste(view, event) {
        return handleInlineBadgePaste(view, event);
      },
      handleKeyDown(_view, event) {
        if (event.key === "Enter") {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
    onCreate() {
      lastEmittedRef.current = value;
    },
    onUpdate({ editor: updated }) {
      const md = normalizeInlineMarkdown(updated.getMarkdown()).slice(0, maxLength);
      lastEmittedRef.current = md;
      onChangeRef.current(md);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  // Sync external value changes (e.g. locale switching or source-mode edits) into Tiptap
  useEffect(() => {
    if (!editor || sourceMode) return;
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    editor.commands.setContent(value || "", { contentType: "markdown", emitUpdate: false });
  }, [editor, sourceMode, value]);

  const openLinkEditor = useCallback(() => {
    if (!editor || sourceMode) return;
    setBadgeState(null);
    const existingHref = String(editor.getAttributes("link").href ?? "");
    setLinkInitialUrl(existingHref);
    setLinkOpen(true);
  }, [editor, sourceMode]);

  openLinkEditorRef.current = openLinkEditor;

  const handleApplyBadge = (data: InlineBadgeData, state: BadgeEditState) => {
    if (sourceMode) {
      const directive = serializeInlineBadge(data);
      if (directive) {
        const input = sourceInputRef.current;
        if (input) {
          const start = input.selectionStart ?? value.length;
          const end = input.selectionEnd ?? value.length;
          const next = `${value.slice(0, start)}${directive}${value.slice(end)}`.slice(
            0,
            maxLength,
          );
          onChange(next);
        } else {
          const next = value ? `${value} ${directive}` : directive;
          onChange(next.slice(0, maxLength));
        }
      }
      setBadgeState(null);
      return;
    }

    if (!editor) {
      setBadgeState(null);
      return;
    }

    if (state.pos !== undefined) {
      updateInlineBadgeInEditor(editor, data, state.pos);
    } else {
      insertInlineBadgeInEditor(editor, data);
    }
    setBadgeState(null);
  };

  const handleDeleteBadge = (state: BadgeEditState) => {
    if (editor && state.pos !== undefined) {
      deleteInlineBadgeInEditor(editor, state.pos);
    }
    setBadgeState(null);
  };

  const handleApplyLink = (url: string) => {
    if (!editor) return;
    if (!url.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
    }
    setLinkOpen(false);
  };

  const handleRemoveLink = () => {
    editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--bh-ink-2)]">{label}</span>
        <div className="flex items-center gap-0.5">
          <Tooltip content={tEditor("toolbar.inline_badge")} delay={250}>
            <button
              type="button"
              disabled={disabled}
              aria-label={`${label}: ${tEditor("toolbar.inline_badge")}`}
              onClick={() => openBadgeEditor({ initialKind: defaultBadgeKind })}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)] disabled:opacity-40"
            >
              <IconBadge className="size-3.5" />
            </button>
          </Tooltip>
          {!sourceMode && (
            <Tooltip content={tEditor("toolbar.link")} delay={250}>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${label}: ${tEditor("toolbar.link")}`}
                onClick={openLinkEditor}
                className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)] disabled:opacity-40"
              >
                <IconLink className="size-3.5" />
              </button>
            </Tooltip>
          )}
          <Tooltip content={tEditor("modes.source")} delay={250}>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={sourceMode}
              aria-label={`${label}: ${tEditor("modes.source")}`}
              onClick={() => setSourceMode((prev) => !prev)}
              className={`inline-flex size-6 cursor-pointer items-center justify-center rounded-md transition-colors disabled:opacity-40 ${
                sourceMode
                  ? "bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                  : "text-[var(--bh-muted)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)]"
              }`}
            >
              <IconMarkdown className="size-3.5" />
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="flex items-start gap-2">
        {leading}
        {sourceMode ? (
          <input
            ref={sourceInputRef}
            type="text"
            value={value}
            maxLength={maxLength}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            onPaste={(event) => {
              const input = event.currentTarget;
              const start = input.selectionStart ?? value.length;
              const end = input.selectionEnd ?? value.length;
              const isReplacingAll = start === 0 && end === value.length;
              if (start !== end && !isReplacingAll) return;

              const plainText = event.clipboardData.getData("text/plain") ?? "";
              const htmlText = event.clipboardData.getData("text/html") ?? "";
              const badge = parseAutoBadgeFromClipboard(plainText, htmlText);
              if (!badge || !shouldAutoConvertRawMarkdownPaste(value, start)) return;

              const directive = serializeInlineBadge(badge);
              if (!directive) return;

              event.preventDefault();
              const next = `${value.slice(0, start)}${directive}${value.slice(end)}`.slice(
                0,
                maxLength,
              );
              onChange(next);
              const nextCaret = Math.min(start + directive.length, maxLength);
              window.requestAnimationFrame(() => {
                input.setSelectionRange(nextCaret, nextCaret);
              });
            }}
            placeholder={placeholder}
            aria-label={label}
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 font-mono text-xs text-[var(--bh-ink)] transition-colors placeholder:font-sans placeholder:text-[var(--bh-muted)] hover:border-[var(--bh-line-strong)] focus:border-[var(--bh-ink)] focus:outline-none disabled:opacity-60"
          />
        ) : (
          <div
            onClick={() => editor?.commands.focus()}
            className="bh-inline-md-input post-prose flex min-h-9 min-w-0 flex-1 cursor-text items-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-1.5 text-[13px] text-[var(--bh-ink)] transition-colors hover:border-[var(--bh-line-strong)] focus-within:border-[var(--bh-ink)]"
          >
            <EditorContent editor={editor} className="min-w-0 flex-1" />
          </div>
        )}
      </div>

      <BadgePopover
        state={badgeState}
        onApply={handleApplyBadge}
        onDelete={handleDeleteBadge}
        onClose={() => setBadgeState(null)}
      />

      <LinkPopover
        isOpen={linkOpen}
        initialUrl={linkInitialUrl}
        onApply={handleApplyLink}
        onRemove={handleRemoveLink}
        onClose={() => setLinkOpen(false)}
      />
    </div>
  );
}
