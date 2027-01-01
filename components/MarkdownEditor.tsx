"use client";

import "@/components/blog/post-prose.scss";
import "./MarkdownEditor.scss";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { renderPostPreview } from "@/app/actions/posts";
import { PostArticlePreview } from "@/components/blog/PostArticlePreview";
import { SourceEditor } from "@/components/editor/SourceEditor";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";
import { uploadPostImage } from "@/components/editor/uploadPostImage";
import type { TocHeading } from "@/lib/md2html";

type ViewMode = "wysiwyg" | "source" | "preview";

const MODE_KEY = "bh8ga:markdown-mode";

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
  const tEditor = useTranslations("postEditor");
  const [mode, setMode] = useState<ViewMode>("wysiwyg");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewHeadings, setPreviewHeadings] = useState<TocHeading[]>([]);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const seqRef = useRef(0);

  useEffect(() => {
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === "wysiwyg" || saved === "source" || saved === "preview") {
      setMode(saved);
    }
  }, []);

  useEffect(() => {
    if (mode !== "preview") return;

    const seq = ++seqRef.current;
    setIsRendering(true);

    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderPostPreview(value);
        if (seq === seqRef.current) {
          setPreviewHtml(rendered.html);
          setPreviewHeadings(rendered.headings);
          setPreviewRevision((rev) => rev + 1);
        }
      } finally {
        if (seq === seqRef.current) {
          setIsRendering(false);
        }
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [value, mode]);

  const changeMode = (next: ViewMode) => {
    setMode(next);
    window.localStorage.setItem(MODE_KEY, next);
  };

  const handleUploadImage = async (file: File) => {
    try {
      return await uploadPostImage(file);
    } catch {
      return null;
    }
  };

  const modes: ViewMode[] = ["wysiwyg", "source", "preview"];

  return (
    <div className="markdown-editor flex flex-col overflow-hidden rounded-lg border border-[var(--bh-line)] bg-[var(--bh-bg)] font-sans">
      <div className="flex items-center justify-between border-b border-[var(--bh-line)] bg-[var(--bh-subtle)]/50 px-3 py-1.5">
        <span className="text-xs text-[var(--bh-muted)]">{t("content")}</span>
        <div className="inline-flex items-center gap-0.5 rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] p-0.5">
          {modes.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => changeMode(item)}
              className={`cursor-pointer rounded-xs px-2.5 py-1 text-xs transition-colors ${
                mode === item
                  ? "bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                  : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              }`}
            >
              {tEditor(`modes.${item}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[24rem]">
        {mode === "wysiwyg" && (
          <WysiwygEditor
            value={value}
            onChange={onChange}
            onUploadImage={handleUploadImage}
            canvasClassName="mx-auto w-full max-w-[44rem] px-5 py-6"
          />
        )}
        {mode === "source" && (
          <SourceEditor value={value} onChange={onChange} onUploadImage={handleUploadImage} />
        )}
        {mode === "preview" && (
          <PostArticlePreview
            title=""
            date={new Date()}
            content={value}
            html={previewHtml}
            headings={previewHeadings}
            revision={previewRevision}
            isRendering={isRendering}
            showDesktopToc={false}
            showMobileToc
          />
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[var(--bh-line)] px-3 py-1.5 text-xs text-[var(--bh-muted)]">
        <span>{t("content")}</span>
        <span
          className={
            maxLength && value.length > maxLength ? "tabular-nums text-danger" : "tabular-nums"
          }
        >
          {t("word_count", { count: value.length })}
        </span>
      </div>
    </div>
  );
}

export default MarkdownEditor;
