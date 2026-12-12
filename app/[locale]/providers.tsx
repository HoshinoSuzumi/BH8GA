"use client";

import Lenis from "lenis";
import { type ReactNode, useEffect } from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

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

export function Providers({ children }: { children: ReactNode }) {
  useSmoothWheel();

  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
    </NextThemesProvider>
  );
}
