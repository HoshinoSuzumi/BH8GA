"use client";

import { Link } from "@/navigation";

type Breadcrumb = {
  name: string;
  href?: string;
};

export const Breads = ({ breadcrumbs }: { breadcrumbs: Breadcrumb[] }) => {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-[var(--bh-muted)]">
      <ol className="flex flex-wrap items-center gap-y-1">
        {breadcrumbs.map((breadcrumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          return (
            <li
              key={`${breadcrumb.href || "current"}-${index}`}
              className="inline-flex min-w-0 items-center"
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className="mx-1.5 text-[var(--bh-line-strong)] select-none"
                >
                  /
                </span>
              )}
              {breadcrumb.href && !isLast ? (
                <Link
                  href={breadcrumb.href}
                  className="rounded-xs transition-colors hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
                >
                  {breadcrumb.name}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className="truncate text-[var(--bh-ink-2)]"
                >
                  {breadcrumb.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
