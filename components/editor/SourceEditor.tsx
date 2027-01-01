"use client";

import "./editor.scss";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { useTranslations } from "next-intl";
import { Tooltip } from "@/components/Tooltip";
import {
  IconBadge,
  IconBold,
  IconBulletList,
  IconCodeBlock,
  IconDivider,
  IconImage,
  IconInlineCode,
  IconItalic,
  IconLink,
  IconMath,
  IconOrderedList,
  IconQuote,
  IconStrike,
  IconTable,
  IconTaskList,
} from "@/components/editor/EditorIcons";
import {
  parseAutoBadgeFromClipboard,
  serializeInlineBadge,
  shouldAutoConvertRawMarkdownPaste,
} from "@/lib/inline-badges";

const wrapSelection = (view: EditorView, before: string, after = before) => {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  view.dispatch({
    changes: { from, to, insert: `${before}${selected}${after}` },
    selection: { anchor: from + before.length, head: to + before.length },
  });
  view.focus();
};

const prefixLines = (view: EditorView, prefix: string) => {
  const { from, to } = view.state.selection.main;
  const first = view.state.doc.lineAt(from).number;
  const last = view.state.doc.lineAt(to).number;
  const changes = [];
  for (let number = first; number <= last; number++) {
    changes.push({ from: view.state.doc.line(number).from, insert: prefix });
  }
  view.dispatch({ changes });
  view.focus();
};

const insertBlock = (view: EditorView, text: string, cursorOffset?: number) => {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + (cursorOffset ?? text.length) },
  });
  view.focus();
};

export type SourceEditorHandle = {
  focusStart: () => void;
  scrollToHeading: (index: number) => void;
};

export type SourceEditorProps = {
  value: string;
  onChange: (next: string) => void;
  onSave?: () => void;
  onUploadImage?: (file: File) => Promise<{ url: string; alt: string } | null>;
  onOpenImagePicker?: (insertMarkdown: (url: string, alt: string) => void) => void;
  onOpenBadgePicker?: (insertMarkdown: (directive: string) => void) => void;
  placeholder?: string;
  showToolbar?: boolean;
  toolbarTopClass?: string;
  className?: string;
};

export const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(function SourceEditor(
  {
    value,
    onChange,
    onSave,
    onUploadImage,
    onOpenImagePicker,
    onOpenBadgePicker,
    placeholder,
    showToolbar = true,
    toolbarTopClass = "top-0",
    className = "",
  },
  ref,
) {
  const t = useTranslations("postEditor");
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onUploadImageRef = useRef(onUploadImage);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onUploadImageRef.current = onUploadImage;

  const insertImageMarkdown = (url: string, alt: string) => {
    const view = viewRef.current;
    if (!view) return;
    const safeAlt = alt.replace(/[[\]]/g, "");
    insertBlock(view, `![${safeAlt}](${url})`);
  };

  const insertRawDirective = (directive: string) => {
    const view = viewRef.current;
    if (!view) return;
    insertBlock(view, directive);
  };

  useImperativeHandle(
    ref,
    () => ({
      focusStart: () => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          selection: { anchor: 0 },
          effects: EditorView.scrollIntoView(0, { y: "start" }),
        });
        view.focus();
      },
      scrollToHeading: (index: number) => {
        const view = viewRef.current;
        if (!view) return;
        let headingCount = 0;
        let inFence = false;
        for (let lineNum = 1; lineNum <= view.state.doc.lines; lineNum += 1) {
          const line = view.state.doc.line(lineNum);
          if (/^\s*(?:```|~~~)/.test(line.text)) {
            inFence = !inFence;
            continue;
          }
          if (inFence) continue;
          const match = line.text.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
          if (!match) continue;
          const text = match[2].replace(/[*_`~]/g, "").trim();
          if (!text) continue;
          if (headingCount === index) {
            view.dispatch({
              selection: { anchor: line.from },
              effects: EditorView.scrollIntoView(line.from, { y: "center" }),
            });
            view.focus();
            return;
          }
          headingCount += 1;
        }
      },
    }),
    [],
  );

  useEffect(() => {
    if (!containerRef.current) return;

    const handleImageFiles = async (view: EditorView, files: FileList | File[]) => {
      const uploader = onUploadImageRef.current;
      if (!uploader) return;
      const images = Array.from(files).filter((file) => file.type.startsWith("image/"));
      if (images.length === 0) return;

      for (const file of images) {
        const result = await uploader(file);
        if (result) {
          const safeAlt = result.alt.replace(/[[\]]/g, "");
          insertBlock(view, `![${safeAlt}](${result.url})\n`);
        }
      }
    };

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          markdown(),
          EditorView.lineWrapping,
          cmPlaceholder(placeholder ?? t("canvas.source_placeholder")),
          EditorView.domEventHandlers({
            paste(event, targetView) {
              const clipboard = event.clipboardData;
              const items = clipboard?.files;
              if (items && items.length > 0) {
                const hasImage = Array.from(items).some((file) => file.type.startsWith("image/"));
                if (hasImage && onUploadImageRef.current) {
                  event.preventDefault();
                  void handleImageFiles(targetView, items);
                  return true;
                }
              }

              if (clipboard) {
                const { from, to } = targetView.state.selection.main;
                if (from === to) {
                  const plainText = clipboard.getData("text/plain") ?? "";
                  const htmlText = clipboard.getData("text/html") ?? "";
                  const badge = parseAutoBadgeFromClipboard(plainText, htmlText);
                  if (
                    badge &&
                    shouldAutoConvertRawMarkdownPaste(targetView.state.doc.toString(), from)
                  ) {
                    const directive = serializeInlineBadge(badge);
                    if (directive) {
                      event.preventDefault();
                      insertBlock(targetView, directive);
                      return true;
                    }
                  }
                }
              }
              return false;
            },
            drop(event, targetView) {
              const files = event.dataTransfer?.files;
              if (files && files.length > 0) {
                const hasImage = Array.from(files).some((file) => file.type.startsWith("image/"));
                if (hasImage && onUploadImageRef.current) {
                  event.preventDefault();
                  void handleImageFiles(targetView, files);
                  return true;
                }
              }
              return false;
            },
          }),
          keymap.of([
            {
              key: "Mod-b",
              run: (target) => {
                wrapSelection(target, "**");
                return true;
              },
            },
            {
              key: "Mod-i",
              run: (target) => {
                wrapSelection(target, "*");
                return true;
              },
            },
            {
              key: "Mod-e",
              run: (target) => {
                wrapSelection(target, "`");
                return true;
              },
            },
            {
              key: "Mod-k",
              run: (target) => {
                wrapSelection(target, "[", "](https://)");
                return true;
              },
            },
            {
              key: "Mod-s",
              run: () => {
                onSaveRef.current?.();
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      }),
      parent: containerRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
    }
  }, [value]);

  const runOnView = (fn: (view: EditorView) => void) => {
    if (viewRef.current) {
      fn(viewRef.current);
    }
  };

  return (
    <div className={`bh-source-editor flex flex-col ${className}`}>
      {showToolbar && (
        <div
          className={`bh-editor-toolbar sticky ${toolbarTopClass} z-20 flex flex-wrap items-center gap-0.5 border-b border-[var(--bh-line)] bg-[var(--bh-bg)]/90 px-3 py-1.5 backdrop-blur-sm`}
        >
          <ToolbarBtn
            label={t("toolbar.heading1")}
            onClick={() => runOnView((v) => prefixLines(v, "# "))}
          >
            <span className="font-mono text-[11px] font-semibold">H1</span>
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.heading2")}
            onClick={() => runOnView((v) => prefixLines(v, "## "))}
          >
            <span className="font-mono text-[11px] font-semibold">H2</span>
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.heading3")}
            onClick={() => runOnView((v) => prefixLines(v, "### "))}
          >
            <span className="font-mono text-[11px] font-semibold">H3</span>
          </ToolbarBtn>

          <ToolbarDivider />

          <ToolbarBtn
            label={t("toolbar.bold")}
            onClick={() => runOnView((v) => wrapSelection(v, "**"))}
          >
            <IconBold className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.italic")}
            onClick={() => runOnView((v) => wrapSelection(v, "*"))}
          >
            <IconItalic className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.strikethrough")}
            onClick={() => runOnView((v) => wrapSelection(v, "~~"))}
          >
            <IconStrike className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.inline_code")}
            onClick={() => runOnView((v) => wrapSelection(v, "`"))}
          >
            <IconInlineCode className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.link")}
            onClick={() => runOnView((v) => wrapSelection(v, "[", "](https://)"))}
          >
            <IconLink className="size-3.5" />
          </ToolbarBtn>

          <ToolbarDivider />

          <ToolbarBtn
            label={t("toolbar.bullet_list")}
            onClick={() => runOnView((v) => prefixLines(v, "- "))}
          >
            <IconBulletList className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.ordered_list")}
            onClick={() => runOnView((v) => prefixLines(v, "1. "))}
          >
            <IconOrderedList className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.task_list")}
            onClick={() => runOnView((v) => prefixLines(v, "- [ ] "))}
          >
            <IconTaskList className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.quote")}
            onClick={() => runOnView((v) => prefixLines(v, "> "))}
          >
            <IconQuote className="size-3.5" />
          </ToolbarBtn>

          <ToolbarDivider />

          <ToolbarBtn
            label={t("toolbar.code_block")}
            onClick={() => runOnView((v) => insertBlock(v, "```ts\n\n```\n", 6))}
          >
            <IconCodeBlock className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.table")}
            onClick={() =>
              runOnView((v) =>
                insertBlock(
                  v,
                  "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n",
                ),
              )
            }
          >
            <IconTable className="size-3.5" />
          </ToolbarBtn>
          {onOpenImagePicker && (
            <ToolbarBtn
              label={t("toolbar.image")}
              onClick={() => onOpenImagePicker(insertImageMarkdown)}
            >
              <IconImage className="size-3.5" />
            </ToolbarBtn>
          )}
          {onOpenBadgePicker && (
            <ToolbarBtn
              label={t("toolbar.inline_badge")}
              onClick={() => onOpenBadgePicker(insertRawDirective)}
            >
              <IconBadge className="size-3.5" />
            </ToolbarBtn>
          )}
          <ToolbarBtn
            label={t("toolbar.inline_math")}
            onClick={() => runOnView((v) => wrapSelection(v, "$"))}
          >
            <IconMath className="size-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.block_math")}
            onClick={() => runOnView((v) => insertBlock(v, "\n$$\n\n$$\n", 4))}
          >
            <span className="font-mono text-[10px] font-semibold">$$</span>
          </ToolbarBtn>
          <ToolbarBtn
            label={t("toolbar.divider")}
            onClick={() => runOnView((v) => insertBlock(v, "\n---\n\n"))}
          >
            <IconDivider className="size-3.5" />
          </ToolbarBtn>
        </div>
      )}

      <div ref={containerRef} data-lenis-prevent="" className="bh-source-editor__cm flex-1" />
    </div>
  );
});

function ToolbarBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={label} delay={250}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-sm px-1.5 text-[var(--bh-item)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)]"
      >
        {children}
      </button>
    </Tooltip>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px bg-[var(--bh-line)]" />;
}
