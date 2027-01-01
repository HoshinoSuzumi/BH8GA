"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

export type MathEditState = {
  kind: "inline" | "block";
  latex: string;
  pos?: number;
};

export type MathPopoverProps = {
  state: MathEditState | null;
  onApply: (latex: string, state: MathEditState) => void;
  onDelete?: (state: MathEditState) => void;
  onClose: () => void;
};

export function MathPopover({ state, onApply, onDelete, onClose }: MathPopoverProps) {
  const t = useTranslations("postEditor.popovers");
  const [latex, setLatex] = useState(state?.latex ?? "");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!state) return;
    setLatex(state.latex);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state]);

  const previewHtml = useMemo(() => {
    const trimmed = latex.trim();
    if (!trimmed || !state) return "";
    try {
      return katex.renderToString(trimmed, {
        displayMode: state.kind === "block",
        output: "mathml",
        throwOnError: false,
      });
    } catch {
      return "";
    }
  }, [latex, state]);

  if (!state) return null;

  const isEditingExisting = state.pos !== undefined;
  const submit = () => {
    const trimmed = latex.trim();
    if (!trimmed) {
      if (isEditingExisting && onDelete) {
        onDelete(state);
      } else {
        onClose();
      }
      return;
    }
    onApply(trimmed, state);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={state.kind === "block" ? t("math_block_title") : t("math_inline_title")}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/45"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        className="w-full max-w-lg rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--bh-ink)]">
            {state.kind === "block" ? t("math_block_title") : t("math_inline_title")}
          </p>
          <span className="font-mono text-[11px] text-[var(--bh-muted)]">
            {state.kind === "block" ? "$$ ... $$" : "$ ... $"}
          </span>
        </div>

        <textarea
          ref={inputRef}
          rows={state.kind === "block" ? 4 : 2}
          value={latex}
          onChange={(event) => setLatex(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (state.kind === "inline" || event.metaKey || event.ctrlKey)
            ) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={t("math_placeholder")}
          className="mt-2.5 w-full resize-y rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
        />

        <div className="mt-3 rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)]/60 px-3 py-2.5">
          <p className="text-[10px] font-medium tracking-wide text-[var(--bh-muted)] uppercase">
            {t("math_preview")}
          </p>
          <div className="mt-1.5 min-h-[2rem] overflow-x-auto text-sm text-[var(--bh-ink)]">
            {previewHtml ? (
              <div
                className={state.kind === "block" ? "text-center" : ""}
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <span className="text-xs text-[var(--bh-muted)]">{t("math_empty_preview")}</span>
            )}
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div>
            {isEditingExisting && onDelete && (
              <Button
                size="sm"
                variant="ghost"
                className="text-danger"
                onPress={() => onDelete(state)}
              >
                {t("remove")}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onPress={onClose}>
              {t("cancel")}
            </Button>
            <Button
              isDisabled={!latex.trim() && !isEditingExisting}
              size="sm"
              variant="primary"
              onPress={submit}
            >
              {isEditingExisting ? t("apply") : t("insert")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
