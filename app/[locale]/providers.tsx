"use client";

import Lenis from "lenis";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { animateRouteParallax } from "@/lib/routeParallax";

function useSmoothWheel() {
  useEffect(() => {
    const desktop = window.matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let lenis: Lenis | undefined;

    const sync = () => {
      lenis?.destroy();
      lenis = undefined;
      if (!desktop.matches) return;

      lenis = new Lenis({
        autoRaf: true,
        lerp: 0.16,
        syncTouch: false,
        allowNestedScroll: true,
        autoToggle: true,
        stopInertiaOnNavigate: true,
      });
    };

    // Let the browser restore history positions without any leftover wheel momentum.
    const reset = () => lenis?.reset();
    sync();
    desktop.addEventListener("change", sync);
    window.addEventListener("popstate", reset);
    return () => {
      desktop.removeEventListener("change", sync);
      window.removeEventListener("popstate", reset);
      lenis?.destroy();
    };
  }, []);
}

export function RouteContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const content = useRef<HTMLDivElement>(null);

  // Let pure-CSS initial-load parallax animations play uninterrupted from first paint, then mark
  // initial entrance complete so later dynamic DOM updates never replay initial-load animations.
  useEffect(() => {
    const rootEl = document.documentElement;
    if (rootEl.dataset.routeInitialDone === "true") return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      rootEl.dataset.routeInitialDone = "true";
      return;
    }

    const timerId = window.setTimeout(() => {
      rootEl.dataset.routeInitialDone = "true";
    }, 1300);

    return () => window.clearTimeout(timerId);
  }, []);

  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;

    // Hand off cleanly from CSS initial-load parallax to viewport-aware WAAPI route parallax.
    document.documentElement.dataset.routeInitialDone = "true";

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const root = content.current;
    if (!root) return;

    const cleanupParallax = animateRouteParallax(root);
    if (cleanupParallax) return cleanupParallax;

    // Fade gently after React commits without shifting layout height or triggering scrollbar flicker.
    const target = root.querySelector("[data-dashboard-content]") ?? root;
    const animation = target.animate([{ opacity: 0.72 }, { opacity: 1 }], {
      duration: 180,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
    return () => animation.cancel();
  }, [pathname]);

  return <div ref={content}>{children}</div>;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === "TEXTAREA") return true;
  if (target.tagName === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return !["button", "submit", "reset", "checkbox", "radio"].includes(type);
  }
  return false;
}

const NAV_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

function useKeyboardModality() {
  useEffect(() => {
    const root = document.documentElement;

    const clear = () => {
      delete root.dataset.keyboardNav;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      // Ignore modifier keys (Alt, Ctrl, Meta, Shift) and OS/app shortcuts (Alt+Tab, Ctrl+Alt+A, etc.)
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.key === "Tab") {
        root.dataset.keyboardNav = "true";
        return;
      }

      if (NAV_KEYS.has(event.key) && !isEditableTarget(event.target)) {
        root.dataset.keyboardNav = "true";
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", clear, { capture: true, passive: true });
    window.addEventListener("mousedown", clear, { capture: true, passive: true });
    window.addEventListener("touchstart", clear, { capture: true, passive: true });
    window.addEventListener("blur", clear);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("mousedown", clear, true);
      window.removeEventListener("touchstart", clear, true);
      window.removeEventListener("blur", clear);
      delete root.dataset.keyboardNav;
    };
  }, []);
}

export function Providers({ children }: { children: ReactNode }) {
  useSmoothWheel();
  useKeyboardModality();

  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
    </NextThemesProvider>
  );
}
