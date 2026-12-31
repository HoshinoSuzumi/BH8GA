"use client";

import type { ReactNode } from "react";
import { Link } from "@/navigation";

export const MiniLink = ({ href, children }: { href: string; children: ReactNode }) => {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-1 text-xs text-[var(--bh-muted)] underline decoration-[var(--bh-line-strong)] underline-offset-4 transition-colors hover:text-[var(--bh-ink)] hover:decoration-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
    >
      <span className="inline-flex items-center gap-1">{children}</span>
    </Link>
  );
};
