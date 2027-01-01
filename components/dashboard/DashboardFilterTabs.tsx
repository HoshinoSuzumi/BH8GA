"use client";

import { motion } from "framer-motion";

export type FilterTabOption<T extends string> = {
  id: T;
  label: string;
  count?: number;
};

type DashboardFilterTabsProps<T extends string> = {
  ariaLabel: string;
  layoutId: string;
  options: readonly FilterTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

export function DashboardFilterTabs<T extends string>({
  ariaLabel,
  layoutId,
  options,
  value,
  onChange,
}: DashboardFilterTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5"
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
              active
                ? "font-medium text-[var(--bh-ink)]"
                : "text-[var(--bh-muted)] hover:text-[var(--bh-item-hover)]"
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 460, damping: 36, mass: 0.8 }}
                className="absolute inset-0 rounded-md border border-[var(--bh-line)] bg-[var(--bh-surface)]"
              />
            )}
            <span className="relative z-10 whitespace-nowrap">{option.label}</span>
            {option.count !== undefined && (
              <span
                className={`relative z-10 font-mono text-[11px] tabular-nums ${
                  active ? "text-[var(--bh-ink-2)]" : "text-[var(--bh-muted)]"
                }`}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
