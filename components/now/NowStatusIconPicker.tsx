"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { NowStatusIcon } from "@/components/now/NowStatusIcon";
import { Tooltip } from "@/components/Tooltip";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerX from "@/components/Icons/TablerX";
import {
  getNowStatusIconDef,
  NOW_STATUS_ICON_CATEGORIES,
  NOW_STATUS_ICON_DEFS,
  type NowStatusIcon as NowStatusIconValue,
  type NowStatusIconCategory,
} from "@/lib/now-icons";

type CategoryFilter = "all" | NowStatusIconCategory;

export function NowStatusIconPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: NowStatusIconValue;
  onChange: (next: NowStatusIconValue) => void;
  disabled?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("dash.now.icon_picker");
  const isZh = locale === "zh";

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [hoveredId, setHoveredId] = useState<NowStatusIconValue | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeDef = useMemo(() => getNowStatusIconDef(value), [value]);
  const activeLabel = activeDef ? (isZh ? activeDef.label.zh : activeDef.label.en) : t("none");

  const previewDef = useMemo(
    () => (hoveredId ? getNowStatusIconDef(hoveredId) : activeDef),
    [activeDef, hoveredId],
  );
  const previewLabel =
    hoveredId === "none"
      ? t("none")
      : previewDef
        ? isZh
          ? previewDef.label.zh
          : previewDef.label.en
        : t("none");

  const filteredIcons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return NOW_STATUS_ICON_DEFS.filter((item) => {
      if (!q && category !== "all" && item.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.label.zh.toLowerCase().includes(q) ||
        item.label.en.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleSelect = (next: NowStatusIconValue) => {
    onChange(next);
    setOpen(false);
    setHoveredId(null);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <Tooltip content={t("trigger_title", { icon: activeLabel })} isDisabled={open || disabled}>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t("trigger_aria", { icon: activeLabel })}
          onClick={() => {
            setOpen((prev) => {
              if (!prev) {
                setSearch("");
                setHoveredId(null);
              }
              return !prev;
            });
          }}
          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            open
              ? "border-[var(--bh-ink)] bg-[var(--bh-subtle)] text-[var(--bh-ink)]"
              : "border-[var(--bh-line)] bg-[var(--bh-bg)] text-[var(--bh-ink-2)] hover:border-[var(--bh-line-strong)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)]"
          }`}
        >
          {value === "none" ? (
            <span
              aria-hidden="true"
              className="inline-flex size-4 items-center justify-center rounded-full border border-dashed border-[var(--bh-line-strong)] text-[10px] text-[var(--bh-muted)]"
            >
              /
            </span>
          ) : (
            <NowStatusIcon icon={value} aria-hidden="true" className="size-4 shrink-0" />
          )}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`size-3 text-[var(--bh-muted)] transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          >
            <path d="M6 9l6 6l6 -6" />
          </svg>
        </button>
      </Tooltip>

      {open && (
        <div
          role="dialog"
          aria-label={t("dialog_label")}
          className="absolute top-[calc(100%+6px)] left-0 z-40 w-[min(368px,calc(100vw-2.5rem))] rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-3 shadow-lg"
        >
          {/* Search + No Icon toggle */}
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <TablerSearch
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--bh-muted)]"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("search_placeholder")}
                aria-label={t("search_placeholder")}
                className="h-8 w-full rounded-lg border border-[var(--bh-line)] bg-[var(--bh-bg)] pr-7 pl-8 text-xs text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  aria-label={t("clear_search")}
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2 inline-flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                >
                  <TablerX aria-hidden="true" className="size-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              aria-pressed={value === "none"}
              onMouseEnter={() => setHoveredId("none")}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => handleSelect("none")}
              className={`h-8 shrink-0 cursor-pointer rounded-lg border px-2.5 text-[11.5px] transition-colors ${
                value === "none"
                  ? "border-[var(--bh-ink)]/55 bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                  : "border-[var(--bh-line)] bg-transparent text-[var(--bh-muted)] hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-ink)]"
              }`}
            >
              {t("none")}
            </button>
          </div>

          {/* Category filter pills */}
          {!search.trim() && (
            <div
              role="tablist"
              aria-label={t("categories_label")}
              className="mt-2.5 flex flex-wrap gap-1"
            >
              {(["all", ...NOW_STATUS_ICON_CATEGORIES] as const).map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(cat)}
                    className={`cursor-pointer rounded-md px-2 py-1 text-[11px] transition-colors ${
                      active
                        ? "bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {t(`categories.${cat}`)}
                  </button>
                );
              })}
            </div>
          )}

          {/* Icon grid */}
          {filteredIcons.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--bh-muted)]">{t("no_matches")}</p>
          ) : (
            <div className="mt-2.5 grid max-h-[216px] grid-cols-6 gap-1 overflow-y-auto pr-0.5 sm:grid-cols-8">
              {filteredIcons.map((item) => {
                const selected = value === item.id;
                const itemLabel = isZh ? item.label.zh : item.label.en;
                return (
                  <Tooltip key={item.id} content={itemLabel} delay={300}>
                    <button
                      type="button"
                      aria-label={itemLabel}
                      aria-pressed={selected}
                      onMouseEnter={() => setHoveredId(item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={() => setHoveredId(item.id)}
                      onClick={() => handleSelect(item.id)}
                      className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                        selected
                          ? "border-[var(--bh-ink)]/55 bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                          : "border-transparent text-[var(--bh-ink-2)] hover:border-[var(--bh-line)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-ink)]"
                      }`}
                    >
                      <NowStatusIcon icon={item.id} aria-hidden="true" className="size-[17px]" />
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          )}

          {/* Subtle status footer showing hovered/selected icon name */}
          <div className="mt-2.5 flex items-center justify-between border-t border-[var(--bh-line)] pt-2 text-[11px] text-[var(--bh-muted)]">
            <span className="inline-flex items-center gap-1.5 truncate text-[var(--bh-ink-2)]">
              {previewDef && (
                <NowStatusIcon
                  icon={previewDef.id}
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-[var(--bh-muted)]"
                />
              )}
              <span className="truncate">{previewLabel}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              {t("count", { count: filteredIcons.length })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
