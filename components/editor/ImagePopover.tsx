"use client";

import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from "react";
import { Button, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";
import { ALLOWED_IMAGE_TYPES } from "@/lib/blob-config";
import { IconImage } from "@/components/editor/EditorIcons";

export type ImagePopoverProps = {
  isOpen: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onInsertUrl: (url: string, alt: string) => void;
  onClose: () => void;
};

type TabKey = "upload" | "url";

export function ImagePopover({ isOpen, onUploadFile, onInsertUrl, onClose }: ImagePopoverProps) {
  const t = useTranslations("postEditor.popovers");
  const [tab, setTab] = useState<TabKey>("upload");
  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab("upload");
    setUrl("");
    setAlt("");
    setIsDragging(false);
    setIsUploading(false);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && tab === "url") {
      const frame = window.requestAnimationFrame(() => urlInputRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file || isUploading) return;
    setIsUploading(true);
    try {
      await onUploadFile(file);
      onClose();
    } finally {
      setIsUploading(false);
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    void handleFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const submitUrl = () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    onInsertUrl(trimmed, alt.trim());
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("image_title")}
      onClick={() => !isUploading && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/45"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !isUploading) {
            event.preventDefault();
            onClose();
          }
        }}
        className="w-full max-w-md rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--bh-ink)]">{t("image_title")}</p>
          <div className="inline-flex rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTab("upload")}
              className={`cursor-pointer rounded-xs px-2 py-0.5 transition-colors ${
                tab === "upload"
                  ? "bg-[var(--bh-surface)] font-medium text-[var(--bh-ink)]"
                  : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              }`}
            >
              {t("image_upload_tab")}
            </button>
            <button
              type="button"
              onClick={() => setTab("url")}
              className={`cursor-pointer rounded-xs px-2 py-0.5 transition-colors ${
                tab === "url"
                  ? "bg-[var(--bh-surface)] font-medium text-[var(--bh-ink)]"
                  : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              }`}
            >
              {t("image_url_tab")}
            </button>
          </div>
        </div>

        {tab === "upload" ? (
          <div className="mt-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_IMAGE_TYPES.join(",")}
              onChange={handleInputChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors ${
                isDragging
                  ? "border-[var(--bh-ink)] bg-[var(--bh-signal-soft)]"
                  : "border-[var(--bh-line-strong)] bg-[var(--bh-bg)] hover:border-[var(--bh-ink)]"
              }`}
            >
              {isUploading ? (
                <Spinner size="sm" />
              ) : (
                <IconImage className="size-6 text-[var(--bh-muted)]" />
              )}
              <span className="text-xs font-medium text-[var(--bh-ink)]">
                {t("image_pick_file")}
              </span>
              <span className="text-[11px] text-[var(--bh-muted)]">{t("image_hint")}</span>
            </button>
            <div className="mt-3 flex justify-end">
              <Button isDisabled={isUploading} size="sm" variant="ghost" onPress={onClose}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <input
              ref={urlInputRef}
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitUrl();
                }
              }}
              placeholder={t("image_url_placeholder")}
              className="w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
            />
            <input
              type="text"
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitUrl();
                }
              }}
              placeholder={t("image_alt_placeholder")}
              className="w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
            />
            <div className="flex items-center justify-end gap-1.5 pt-1">
              <Button size="sm" variant="ghost" onPress={onClose}>
                {t("cancel")}
              </Button>
              <Button isDisabled={!url.trim()} size="sm" variant="primary" onPress={submitUrl}>
                {t("insert")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
