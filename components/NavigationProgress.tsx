"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type ProgressPhase = "idle" | "loading" | "finishing";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [phase, setPhase] = useState<ProgressPhase>("idle");
  const [progress, setProgress] = useState(0);

  const phaseRef = useRef<ProgressPhase>("idle");
  const lastRouteRef = useRef(routeKey);
  const rafRef = useRef<number | null>(null);
  const trickleTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const failsafeTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (failsafeTimerRef.current !== null) {
      window.clearTimeout(failsafeTimerRef.current);
      failsafeTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (phaseRef.current === "idle") return;
    clearTimers();
    phaseRef.current = "finishing";
    setPhase("finishing");
    setProgress(1);

    finishTimerRef.current = window.setTimeout(() => {
      finishTimerRef.current = null;
      phaseRef.current = "idle";
      setPhase("idle");
      setProgress(0);
    }, 280);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    phaseRef.current = "loading";
    setPhase("loading");
    setProgress(0.08);

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      if (phaseRef.current === "loading") {
        setProgress(0.26);
      }
    });

    trickleTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 0.9) return prev;
        const step = Math.max(0.015, (0.92 - prev) * 0.18);
        return Math.min(0.9, prev + step);
      });
    }, 220);

    // Failsafe so an aborted or errored navigation never leaves the bar stuck
    failsafeTimerRef.current = window.setTimeout(() => {
      finish();
    }, 12000);
  }, [clearTimers, finish]);

  // Complete once the destination route commits
  useEffect(() => {
    if (lastRouteRef.current !== routeKey) {
      lastRouteRef.current = routeKey;
      finish();
    }
  }, [routeKey, finish]);

  // Start immediately on internal link clicks and browser back/forward navigation
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (
        anchor.hasAttribute("download") ||
        anchor.dataset.noProgress !== undefined ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (nextUrl.origin !== window.location.origin) return;
      if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") return;

      // Ignore links to the exact current page (including hash-only jumps)
      if (
        nextUrl.pathname === window.location.pathname &&
        nextUrl.search === window.location.search
      ) {
        return;
      }

      start();
    };

    const handlePopState = () => {
      const nextKey = `${window.location.pathname}?${window.location.search.replace(/^\?/, "")}`;
      if (nextKey !== lastRouteRef.current) {
        start();
      }
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
      clearTimers();
    };
  }, [start, clearTimers]);

  if (phase === "idle") return null;

  return (
    <div
      aria-hidden="true"
      data-navigation-progress={phase}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2px]"
    >
      <div
        style={{
          transform: `scaleX(${progress})`,
          opacity: phase === "finishing" ? 0 : 1,
          transition:
            phase === "finishing"
              ? "transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease 80ms"
              : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease",
        }}
        className="h-full w-full origin-left bg-[var(--bh-ink)]/85 will-change-transform"
      />
    </div>
  );
}
