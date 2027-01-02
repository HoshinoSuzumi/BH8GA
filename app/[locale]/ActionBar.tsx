"use client";

import "./ActionBar.scss";
import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/navigation";
import { AccountMenu } from "@/components/auth-components";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Tooltip } from "@/components/Tooltip";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerBrandGithub from "@/components/Icons/TablerBrandGithub";
import TablerCards from "@/components/Icons/TablerCards";
import TablerClock from "@/components/Icons/TablerClock";
import TablerLivePhoto from "@/components/Icons/TablerLivePhoto";
import {
  consumeHomeTitleSnapshot,
  interruptActiveFlight,
  launchTitleFlight,
  noteRouteCommit,
  registerHeaderTitle,
} from "@/lib/titleMorph";

export const ActionBar = () => {
  const t = useTranslations();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const brandTitleRef = useRef<HTMLSpanElement>(null);
  const isHome = pathname === "/";
  const inBlog = pathname === "/posts" || pathname.startsWith("/posts/");

  useLayoutEffect(() => {
    registerHeaderTitle(brandTitleRef.current);
    return () => registerHeaderTitle(null);
  }, []);

  // Fly "Timothy Yin" from Homepage hero position up into the ActionBar slot on Home -> Subpage navigation
  useLayoutEffect(() => {
    const { isInitial, wasHome } = noteRouteCommit(isHome);
    if (isInitial || isHome || !wasHome) return;

    const midAir = interruptActiveFlight();
    const heroSnap = consumeHomeTitleSnapshot();
    const targetEl = brandTitleRef.current;
    if (!targetEl) return;

    if (!midAir && (!heroSnap || heroSnap.docked)) return;

    const targetRect = targetEl.getBoundingClientRect();
    if (targetRect.width === 0) return;

    const targetFontPx = parseFloat(window.getComputedStyle(targetEl).fontSize) || 15;
    const fromLeft = midAir ? midAir.left : heroSnap!.left;
    const fromCenterY = midAir ? midAir.centerY : heroSnap!.centerY;
    const fromFontPx = midAir ? midAir.visualFontPx : heroSnap!.visualFontPx;
    const baseFontPx = heroSnap?.baseFontPx ?? Math.max(fromFontPx, 30);

    launchTitleFlight({
      owner: "to-header",
      fromLeft,
      fromCenterY,
      fromFontPx,
      toLeft: targetRect.left,
      toCenterY: targetRect.top + targetRect.height / 2,
      toFontPx: targetFontPx,
      baseFontPx,
      fontWeight: heroSnap?.fontWeight ?? "600",
      letterSpacing: heroSnap?.letterSpacing ?? "-0.025em",
      lineHeight: heroSnap?.lineHeight ?? "1.2",
      targetEl,
    });
  }, [pathname, isHome]);

  useEffect(() => {
    const scrollThreshold = isHome ? 64 : 12;
    let previousY = Math.max(0, window.scrollY);
    let travel = 0;
    setScrolled(previousY > scrollThreshold);
    setHidden(false);

    if (!isHome) {
      delete document.documentElement.dataset.homeTitleDocked;
    }

    const handleScroll = () => {
      const y = Math.max(0, window.scrollY);
      setScrolled(y > scrollThreshold);
      if (!pathname.startsWith("/posts/")) return;

      const delta = y - previousY;
      previousY = y;
      if (travel * delta < 0) travel = 0;
      travel += delta;
      if (y <= 80 || travel <= -10) setHidden(false);
      else if (travel >= 24) setHidden(true);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pathname, isHome]);

  const handleBrandClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isHome) return;
    event.preventDefault();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = Lenis.get(document.documentElement);
    if (lenis) {
      lenis.scrollTo(0, { immediate: reduced });
    } else {
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    }
  };

  const navItems = [
    { href: "/posts", label: t("home.blog.title"), active: inBlog, Icon: TablerArticle },
    {
      href: "/now",
      label: t("now.nav"),
      active: pathname === "/now",
      Icon: TablerClock,
    },
    {
      href: "/projects",
      label: t("projects.title"),
      active: pathname === "/projects",
      Icon: TablerBoxSeam,
    },
    {
      href: "/gallery",
      label: t("gallery.title"),
      active: pathname === "/gallery",
      Icon: TablerCards,
    },
  ] as const;

  return (
    <header className="action-bar" data-scrolled={scrolled} data-hidden={hidden}>
      <div className="action-bar__inner">
        <Link
          prefetch
          className="action-bar__brand"
          data-home={isHome}
          href="/"
          onClick={handleBrandClick}
          aria-label={`Timothy Yin · ${t("home.blog.home")}`}
        >
          <span ref={brandTitleRef} className="action-bar__title">
            Timothy Yin
          </span>
        </Link>

        <div id="site-navigation" className="action-bar__panel">
          <nav aria-label="Primary navigation" className="action-bar__nav">
            {navItems.map(({ href, label, active, Icon }) => (
              <Tooltip key={href} content={label} placement="bottom" hideAbove="sm">
                <Link
                  prefetch
                  href={href}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon aria-hidden="true" className="size-[16px] shrink-0 sm:hidden" />
                  <span className="hidden sm:inline">{label}</span>
                </Link>
              </Tooltip>
            ))}
          </nav>

          <div className="action-bar__actions">
            <Tooltip content={t("home.photos")} placement="bottom">
              <a
                href="https://lens.bh8.ga"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("home.photos")}
                className="action-bar__icon-btn"
              >
                <TablerLivePhoto aria-hidden="true" className="size-[16px]" />
              </a>
            </Tooltip>
            <Tooltip content="GitHub" placement="bottom">
              <a
                href="https://github.com/HoshinoSuzumi"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                className="action-bar__icon-btn"
              >
                <TablerBrandGithub aria-hidden="true" className="size-[16px]" />
              </a>
            </Tooltip>
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </div>
    </header>
  );
};
