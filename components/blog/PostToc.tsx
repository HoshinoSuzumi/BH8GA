"use client";

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lenis from "lenis";
import { useTranslations } from "next-intl";
import TablerArrowUp from "@/components/Icons/TablerArrowUp";
import type { TocHeading } from "@/lib/md2html";

export type PostTocProps = {
  headings: TocHeading[];
  variant: "desktop" | "mobile";
  scrollContainerRef?: RefObject<HTMLElement | null>;
  onSelectHeading?: (id: string) => void;
  syncUrlHash?: boolean;
};

const DESKTOP_INDENT_CLASSES = ["pl-3", "pl-5", "pl-7", "pl-9"] as const;
const MOBILE_INDENT_CLASSES = ["pl-1", "pl-4", "pl-7", "pl-9"] as const;

function findHeadingElement(id: string, container?: HTMLElement | null): HTMLElement | null {
  if (container) {
    const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id;
    const scoped = container.querySelector<HTMLElement>(`#${escaped}`);
    if (scoped) return scoped;
  }
  return document.getElementById(id);
}

export function PostToc({
  headings,
  variant,
  scrollContainerRef,
  onSelectHeading,
  syncUrlHash = true,
}: PostTocProps) {
  const t = useTranslations("home.blog");
  const [activeId, setActiveId] = useState<string>(headings[0]?.id ?? "");
  const [scrolledDeep, setScrolledDeep] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  const minLevel = useMemo(
    () => headings.reduce((min, heading) => Math.min(min, heading.level), 4),
    [headings],
  );

  useEffect(() => {
    if (headings.length === 0) return;

    const container = scrollContainerRef?.current ?? null;
    let rafId = 0;

    const syncScrollState = () => {
      rafId = 0;

      if (container) {
        const maxScroll = container.scrollHeight - container.clientHeight;
        setScrolledDeep(maxScroll > 0 && container.scrollTop / maxScroll > 0.15);

        const nearBottom =
          container.clientHeight + container.scrollTop >= container.scrollHeight - 24;
        if (nearBottom) {
          setActiveId(headings[headings.length - 1].id);
          return;
        }

        const containerTop = container.getBoundingClientRect().top;
        const activationOffset = 96;
        let currentId = headings[0].id;
        for (const heading of headings) {
          const element = findHeadingElement(heading.id, container);
          if (!element) continue;
          if (element.getBoundingClientRect().top - containerTop <= activationOffset) {
            currentId = heading.id;
          } else {
            break;
          }
        }
        setActiveId(currentId);
        return;
      }

      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      setScrolledDeep(maxScroll > 0 && window.scrollY / maxScroll > 0.15);

      const nearBottom = window.innerHeight + window.scrollY >= doc.scrollHeight - 24;
      if (nearBottom) {
        setActiveId(headings[headings.length - 1].id);
        return;
      }

      const activationOffset = 116;
      let currentId = headings[0].id;
      for (const heading of headings) {
        const element = findHeadingElement(heading.id, null);
        if (!element) continue;
        if (element.getBoundingClientRect().top <= activationOffset) {
          currentId = heading.id;
        } else {
          break;
        }
      }
      setActiveId(currentId);
    };

    const scheduleSync = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(syncScrollState);
    };

    syncScrollState();
    const scrollTarget: EventTarget = container ?? window;
    scrollTarget.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });

    return () => {
      scrollTarget.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [headings, scrollContainerRef]);

  const scrollToHeading = useCallback(
    (id: string) => {
      setActiveId(id);
      if (onSelectHeading) {
        onSelectHeading(id);
        return;
      }

      const container = scrollContainerRef?.current ?? null;
      const target = findHeadingElement(id, container);
      if (!target) return;

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (container) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const nextTop = container.scrollTop + (targetRect.top - containerRect.top) - 24;
        container.scrollTo({
          top: Math.max(0, nextTop),
          behavior: reducedMotion ? "auto" : "smooth",
        });
        return;
      }

      const lenis = Lenis.get(document.documentElement);

      if (lenis) {
        lenis.scrollTo(target, { offset: -88, immediate: reducedMotion });
      } else {
        target.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }

      if (syncUrlHash) {
        window.history.replaceState(null, "", `#${id}`);
      }
    },
    [onSelectHeading, scrollContainerRef, syncUrlHash],
  );

  const scrollToTop = useCallback(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const container = scrollContainerRef?.current ?? null;

    if (container) {
      container.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
      return;
    }

    const lenis = Lenis.get(document.documentElement);

    if (lenis) {
      lenis.scrollTo(0, { immediate: reducedMotion });
    } else {
      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    }
  }, [scrollContainerRef]);

  if (headings.length === 0) {
    return null;
  }

  if (variant === "mobile") {
    return (
      <details ref={detailsRef} className="group border-y border-[var(--bh-line)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-xs text-[var(--bh-muted)] select-none [&::-webkit-details-marker]:hidden">
          <span>
            {t("toc")} <span className="tabular-nums opacity-70">({headings.length})</span>
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-3.5 shrink-0 transition-transform duration-150 group-open:rotate-180"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <nav aria-label={t("toc")} className="max-h-64 overflow-y-auto pb-3">
          <ol className="space-y-0.5">
            {headings.map((heading) => {
              const depth = Math.min(3, Math.max(0, heading.level - minLevel));
              const isActive = heading.id === activeId;
              return (
                <li key={heading.id}>
                  <a
                    href={`#${heading.id}`}
                    aria-current={isActive ? "location" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      if (detailsRef.current) {
                        detailsRef.current.open = false;
                      }
                      scrollToHeading(heading.id);
                    }}
                    className={`block py-1 text-xs leading-snug transition-colors focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)] ${
                      MOBILE_INDENT_CLASSES[depth]
                    } ${
                      isActive
                        ? "font-medium text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {heading.text}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      </details>
    );
  }

  return (
    <nav aria-label={t("toc")} className="text-xs">
      <p className="mb-2.5 text-[11px] font-medium text-[var(--bh-muted)]">{t("toc")}</p>

      <ol className="max-h-[calc(100vh-14rem)] overflow-y-auto border-l border-[var(--bh-line)]">
        {headings.map((heading) => {
          const depth = Math.min(3, Math.max(0, heading.level - minLevel));
          const isActive = heading.id === activeId;
          return (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                aria-current={isActive ? "location" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  scrollToHeading(heading.id);
                }}
                className={`-ml-px block border-l py-1 pr-2 leading-snug transition-colors focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-[var(--bh-ink)] ${
                  DESKTOP_INDENT_CLASSES[depth]
                } ${
                  isActive
                    ? "border-[var(--bh-ink)] font-medium text-[var(--bh-ink)]"
                    : "border-transparent text-[var(--bh-muted)]/75 hover:text-[var(--bh-ink)]"
                }`}
              >
                {heading.text}
              </a>
            </li>
          );
        })}
      </ol>

      {scrolledDeep && (
        <button
          type="button"
          onClick={scrollToTop}
          className="mt-4 inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <TablerArrowUp aria-hidden="true" className="size-[12px] shrink-0" />
          <span>{t("back_to_top")}</span>
        </button>
      )}
    </nav>
  );
}
