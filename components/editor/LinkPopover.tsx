"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

export type LinkPopoverProps = {
  isOpen: boolean;
  initialUrl: string;
  onApply: (url: string) => void;
  onRemove: () => void;
  onClose: () => void;
};

export function LinkPopover({ isOpen, initialUrl, onApply, onRemove, onClose }: LinkPopoverProps) {
  const t = useTranslations("postEditor.popovers");
  const [url, setUrl] = useState(initialUrl);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUrl(initialUrl);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, initialUrl]);

  if (!isOpen) return null;

  const submit = () => {
    const trimmed = url.trim();
    if (!trimmed) {
      onRemove();
      return;
    }
    onApply(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("link_title")}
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
        className="w-full max-w-md rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 shadow-lg"
      >
        <p className="text-xs font-medium text-[var(--bh-ink)]">{t("link_title")}</p>
        <input
          ref={inputRef}
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={t("link_placeholder")}
          className="mt-2.5 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
        />

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <div>
            {initialUrl && (
              <Button size="sm" variant="ghost" className="text-danger" onPress={onRemove}>
                {t("remove")}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onPress={onClose}>
              {t("cancel")}
            </Button>
            <Button size="sm" variant="primary" onPress={submit}>
              {t("apply")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
