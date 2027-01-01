"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";

export type SlashCommandItem = {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: ReactNode;
  shortcut?: string;
  run: () => void;
};

export type SlashCommandMenuProps = {
  isOpen: boolean;
  position: { top: number; left: number };
  items: SlashCommandItem[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onExecute: (item: SlashCommandItem) => void;
};

export function SlashCommandMenu({
  isOpen,
  position,
  items,
  selectedIndex,
  onSelectIndex,
  onExecute,
}: SlashCommandMenuProps) {
  const t = useTranslations("postEditor.slash");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [isOpen, selectedIndex]);

  if (!isOpen) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      data-lenis-prevent=""
      style={{ top: position.top, left: position.left }}
      className="fixed z-50 w-72 overflow-hidden rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] shadow-lg"
    >
      <div ref={listRef} className="max-h-72 overflow-y-auto p-1">
        {items.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-[var(--bh-muted)]">{t("empty")}</p>
        ) : (
          items.map((item, index) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-selected={isSelected ? "true" : undefined}
                onMouseEnter={() => onSelectIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onExecute(item);
                }}
                className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                  isSelected
                    ? "bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                    : "text-[var(--bh-ink-2)] hover:bg-[var(--bh-subtle)]"
                }`}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-sm border border-[var(--bh-line)] bg-[var(--bh-bg)] text-xs text-[var(--bh-ink)]">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-[var(--bh-ink)]">
                    {item.title}
                  </span>
                  <span className="block truncate text-[11px] text-[var(--bh-muted)]">
                    {item.description}
                  </span>
                </span>
                {item.shortcut && (
                  <span className="shrink-0 font-mono text-[10px] text-[var(--bh-muted)]">
                    {item.shortcut}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      <div className="border-t border-[var(--bh-line)] bg-[var(--bh-subtle)]/60 px-2.5 py-1.5 text-[10px] text-[var(--bh-muted)]">
        {t("hint")}
      </div>
    </div>
  );
}
