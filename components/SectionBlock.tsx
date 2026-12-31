"use client";

import type { ReactNode } from "react";

export const SectionBlock = ({ title, children }: { title?: string; children: ReactNode }) => {
  return (
    <section>
      {title && <h2 className="mb-4 text-sm font-medium text-[var(--bh-muted)]">{title}</h2>}
      {children}
    </section>
  );
};
