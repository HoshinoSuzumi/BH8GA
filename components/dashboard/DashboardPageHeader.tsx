import type { ReactNode } from "react";

type DashboardPageHeaderProps = {
  title: string;
  description?: string;
  count?: number | string;
  eyebrow?: string;
  actions?: ReactNode;
};

export function DashboardPageHeader({
  title,
  description,
  count,
  eyebrow,
  actions,
}: DashboardPageHeaderProps) {
  return (
    <header className="mb-6 flex flex-col gap-4 border-b border-[var(--bh-line)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        {eyebrow && (
          <p className="font-mono text-[11px] font-medium tracking-[0.06em] uppercase text-[var(--bh-muted)]">
            {eyebrow}
          </p>
        )}
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-[var(--bh-ink)] sm:text-[24px]">
            {title}
          </h1>
          {count !== undefined && (
            <span className="inline-flex items-center rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--bh-ink-2)]">
              {count}
            </span>
          )}
        </div>
        {description && (
          <p className="max-w-2xl text-[13.5px] leading-relaxed text-[var(--bh-muted)]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
