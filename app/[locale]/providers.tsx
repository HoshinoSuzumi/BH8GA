"use client";

import Lenis from "lenis";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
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

export function RouteContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const content = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Animate after React commits the route, without remounting shared layouts.
    const target = content.current?.querySelector("[data-dashboard-content]") ?? content.current;
    const animation = target?.animate(
      [
        { opacity: 0.65, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => animation?.cancel();
  }, [pathname]);

  return (
    <div ref={content} className="px-0 sm:px-2">
      {children}
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  useSmoothWheel();

  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      {children}
    </NextThemesProvider>
  );
}
