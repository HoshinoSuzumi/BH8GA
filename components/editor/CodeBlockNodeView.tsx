"use client";

import { useState } from "react";
import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useTranslations } from "next-intl";

const CODE_LANGUAGES = [
  { value: "text", label: "text" },
  { value: "typescript", label: "typescript" },
  { value: "tsx", label: "tsx" },
  { value: "javascript", label: "javascript" },
  { value: "jsx", label: "jsx" },
  { value: "html", label: "html" },
  { value: "css", label: "css" },
  { value: "scss", label: "scss" },
  { value: "json", label: "json" },
  { value: "bash", label: "bash" },
  { value: "shell", label: "shell" },
  { value: "python", label: "python" },
  { value: "rust", label: "rust" },
  { value: "go", label: "go" },
  { value: "sql", label: "sql" },
  { value: "yaml", label: "yaml" },
  { value: "markdown", label: "markdown" },
  { value: "c", label: "c" },
  { value: "cpp", label: "cpp" },
  { value: "diff", label: "diff" },
  { value: "xml", label: "xml" },
] as const;

export function CodeBlockNodeView({ node, updateAttributes, extension }: ReactNodeViewProps) {
  const tBlog = useTranslations("home.blog");
  const tPop = useTranslations("postEditor.popovers");
  const [copied, setCopied] = useState(false);

  const rawLanguage = typeof node.attrs.language === "string" ? node.attrs.language.trim() : "";
  const currentLanguage = rawLanguage || "text";
  const hasCurrentInList = CODE_LANGUAGES.some((item) => item.value === currentLanguage);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  };

  return (
    <NodeViewWrapper className="code-frame" data-language={currentLanguage}>
      <div className="code-frame__bar" contentEditable={false}>
        <label className="inline-flex items-center gap-1">
          <span className="sr-only">{tPop("code_language")}</span>
          <select
            aria-label={tPop("code_language")}
            value={currentLanguage}
            onChange={(event) => {
              const next = event.target.value;
              updateAttributes({
                language: next === "text" ? null : next,
              });
            }}
            className="code-frame__lang-select"
          >
            {!hasCurrentInList && <option value={currentLanguage}>{currentLanguage}</option>}
            {CODE_LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="code-frame__copy"
          data-copied={copied ? "true" : undefined}
          onClick={handleCopy}
        >
          {copied ? tBlog("copied") : tBlog("copy_code")}
        </button>
      </div>

      <pre
        className={
          extension.options.languageClassPrefix
            ? `${extension.options.languageClassPrefix}${currentLanguage}`
            : undefined
        }
      >
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
