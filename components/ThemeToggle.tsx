"use client";

import { type MouseEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Tooltip } from "@/components/Tooltip";

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

export const ThemeToggle = () => {
  const { resolvedTheme, setTheme } = useTheme();
  const t = useTranslations("menu");
  const [mounted, setMounted] = useState(false);
  const transitionIdRef = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";
  const nextLabel = mounted ? (isDark ? t("theme_light") : t("theme_dark")) : t("toggle_theme");

  const handleToggle = (event: MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const nextIsDark = !root.classList.contains("dark");
    const nextTheme = nextIsDark ? "dark" : "light";

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as DocumentWithViewTransition;

    const applyThemeSynchronously = () => {
      root.classList.toggle("dark", nextIsDark);
      root.classList.toggle("light", !nextIsDark);
      root.style.colorScheme = nextTheme;
      window.dispatchEvent(new CustomEvent("bh:theme-change", { detail: nextTheme }));
      flushSync(() => {
        setTheme(nextTheme);
      });
    };

    if (reducedMotion) {
      applyThemeSynchronously();
      return;
    }

    if (typeof doc.startViewTransition !== "function") {
      root.classList.add("theme-transition-fade");
      applyThemeSynchronously();
      window.setTimeout(() => {
        root.classList.remove("theme-transition-fade");
      }, 320);
      return;
    }

    // Anchor circular wave to the toggle button center (works for both mouse & keyboard activation)
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius =
      Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 4;

    // Light -> Dark expands the new dark layer outward; Dark -> Light shrinks the old dark layer back into the sun icon.
    const isShrinkingOld = !nextIsDark;
    const transitionId = ++transitionIdRef.current;
    root.style.setProperty("--vt-x", `${x}px`);
    root.style.setProperty("--vt-y", `${y}px`);
    root.style.setProperty("--vt-r", `${endRadius}px`);
    root.classList.add("theme-transitioning");
    root.classList.toggle("theme-transition-shrink", isShrinkingOld);
    root.classList.toggle("theme-transition-expand", !isShrinkingOld);

    const transition = doc.startViewTransition(() => {
      applyThemeSynchronously();
    });

    transition.finished.finally(() => {
      window.requestAnimationFrame(() => {
        if (transitionIdRef.current === transitionId) {
          root.classList.remove(
            "theme-transitioning",
            "theme-transition-expand",
            "theme-transition-shrink",
          );
        }
      });
    });
  };

  return (
    <Tooltip content={nextLabel} placement="bottom">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={t("toggle_theme")}
        className="action-bar__theme-btn inline-flex size-7 cursor-pointer items-center justify-center rounded-sm text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-item-hover)] sm:size-7.5"
      >
        {!mounted ? (
          <svg
            aria-hidden="true"
            className="size-[16px] opacity-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4" />
          </svg>
        ) : isDark ? (
          <svg
            aria-hidden="true"
            className="size-[16px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 3v2m0 14v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M3 12h2m14 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            className="size-[16px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z" />
          </svg>
        )}
      </button>
    </Tooltip>
  );
};
