"use client";

import "./MarkdownEditor.scss";
import "@/app/[locale]/posts/[slug]/page.scss";
import { useEffect, useRef, useState } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { Button, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";
import { renderMarkdown } from "@/app/actions/posts";
import { noto_sc } from "@/app/[locale]/fonts";

type ViewMode = "edit" | "split" | "preview";

const MODE_KEY = "bh8ga:markdown-mode";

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

const insertBlock = (view: EditorView, text: string) => {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
  });
  view.focus();
};

type Tool = { key: string; content: string; className?: string; run: (view: EditorView) => void };

export function MarkdownEditor({
  value,
  onChange,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
}) {
  const t = useTranslations("dash.posts");
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [mode, setMode] = useState<ViewMode>("split");
  const [preview, setPreview] = useState("");
  const [isRendering, setIsRendering] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === "edit" || saved === "split" || saved === "preview") {
      setMode(saved);
    }
  }, []);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          markdown(),
          EditorView.lineWrapping,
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
                wrapSelection(target, "[", "](url)");
                return true;
              },
            },
            {
              key: "Mod-s",
              run: (target) => {
                target.dom.closest("form")?.requestSubmit();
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
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    if (mode === "edit") {
      return;
    }

    let cancelled = false;
    setIsRendering(true);

    const timer = window.setTimeout(async () => {
      const html = await renderMarkdown(value);
      if (!cancelled) {
        setPreview(html);
        setIsRendering(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, mode]);

  const changeMode = (next: ViewMode) => {
    setMode(next);
    window.localStorage.setItem(MODE_KEY, next);
  };

  const tools: Tool[] = [
    { key: "heading1", content: "H1", run: (view) => prefixLines(view, "# ") },
    { key: "heading2", content: "H2", run: (view) => prefixLines(view, "## ") },
    { key: "heading3", content: "H3", run: (view) => prefixLines(view, "### ") },
    { key: "bold", content: "B", className: "font-bold", run: (view) => wrapSelection(view, "**") },
    { key: "italic", content: "I", className: "italic", run: (view) => wrapSelection(view, "*") },
    {
      key: "strikethrough",
      content: "S",
      className: "line-through",
      run: (view) => wrapSelection(view, "~~"),
    },
    { key: "inline_code", content: "`", run: (view) => wrapSelection(view, "`") },
    { key: "link", content: "[]", run: (view) => wrapSelection(view, "[", "](url)") },
    { key: "bullet_list", content: "•", run: (view) => prefixLines(view, "- ") },
    { key: "ordered_list", content: "1.", run: (view) => prefixLines(view, "1. ") },
    { key: "quote", content: "❝", run: (view) => prefixLines(view, "> ") },
    { key: "code_block", content: "</>", run: (view) => insertBlock(view, "```\n\n```") },
    {
      key: "table",
      content: "▦",
      run: (view) => insertBlock(view, "| a | b |\n| --- | --- |\n|  |  |\n"),
    },
    { key: "divider", content: "—", run: (view) => insertBlock(view, "\n---\n") },
  ];

  const modes: ViewMode[] = ["edit", "split", "preview"];

  return (
    <div className={`markdown-editor flex flex-col gap-2 ${noto_sc.className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {tools.map((tool) => (
            <Button
              key={tool.key}
              isIconOnly
              aria-label={t(`toolbar.${tool.key}`)}
              size="sm"
              variant="ghost"
              onPress={() => viewRef.current && tool.run(viewRef.current)}
            >
              <span className={tool.className}>{tool.content}</span>
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {modes.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={mode === item ? "primary" : "ghost"}
              onPress={() => changeMode(item)}
            >
              {t(`${item}_mode`)}
            </Button>
          ))}
        </div>
      </div>

      <div className={mode === "split" ? "grid gap-3 md:grid-cols-2" : "grid gap-3"}>
        <div className={mode === "preview" ? "hidden" : "min-w-0"}>
          <div
            ref={containerRef}
            className="h-full overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800"
          />
        </div>
        <div className={mode === "edit" ? "hidden" : "min-w-0"}>
          <div className="relative h-full min-h-[320px] overflow-auto rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950">
            {isRendering && <Spinner className="absolute top-3 right-3" size="sm" />}
            <div
              className="post-prose text-justify"
              dangerouslySetInnerHTML={{ __html: preview }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-400">
        <span>{t("content")}</span>
        <span className={maxLength && value.length > maxLength ? "text-danger" : undefined}>
          {t("word_count", { count: value.length })}
        </span>
      </div>
    </div>
  );
}

export default MarkdownEditor;
