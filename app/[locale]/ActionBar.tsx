"use client";

import "./ActionBar.scss";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useOverlay } from "react-aria";
import { saira } from "@/app/[locale]/fonts";
import { Link, usePathname } from "@/navigation";
import { LanguageChanger } from "@/components/LanguageChanger";
import { SignIn } from "@/components/auth-components";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerCards from "@/components/Icons/TablerCards";

export const ActionBar = ({ locale }: { locale: string }) => {
  const t = useTranslations();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const inBlog = pathname === "/posts" || pathname.startsWith("/posts/");

  const closeMenu = () => setMenuOpen(false);
  const { overlayProps } = useOverlay(
    {
      isOpen: menuOpen,
      isDismissable: true,
      shouldCloseOnBlur: true,
      onClose() {
        if (menu.current?.contains(document.activeElement)) toggle.current?.focus();
        closeMenu();
      },
    },
    menu,
  );

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 40rem)");
    desktop.addEventListener("change", closeMenu);
    return () => desktop.removeEventListener("change", closeMenu);
  }, []);

  useEffect(() => {
    let previousY = Math.max(0, window.scrollY);
    let travel = 0;
    setScrolled(previousY > 12);
    setHidden(false);
    setMenuOpen(false);

    const handleScroll = () => {
      const y = Math.max(0, window.scrollY);
      setScrolled(y > 12);
      if (!pathname.startsWith("/posts/")) return;

      // Accumulate small movements so trackpad jitter won't toggle the bar.
      const delta = y - previousY;
      previousY = y;
      if (travel * delta < 0) travel = 0;
      travel += delta;
      if (y <= 80 || travel <= -10) setHidden(false);
      else if (travel >= 24) setHidden(true);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pathname, locale]);

  return (
    <header className="action-bar" data-scrolled={scrolled} data-hidden={hidden}>
      {menuOpen && (
        <div aria-hidden="true" className="fixed inset-0 -z-10 sm:hidden" onPointerUp={closeMenu} />
      )}
      <div className="action-bar__inner">
        <Link
          prefetch
          className={`action-bar__brand ${saira.className}`}
          href="/"
          onNavigate={closeMenu}
          aria-label={`Timothy Yin · ${t("home.blog.home")}`}
          title={t("home.my_internet_oasis")}
        >
          <Image src="/avatar.jpg" alt="" width={28} height={28} loading="eager" unoptimized />
          Timothy Yin
        </Link>
        <div className="action-bar__menu" ref={menu} {...(menuOpen ? overlayProps : {})}>
          <button
            ref={toggle}
            className="action-bar__toggle"
            type="button"
            aria-label={t("dash.nav.menu")}
            aria-controls="site-navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <span />
            <span />
          </button>
          <div id="site-navigation" className="action-bar__panel">
            <nav className="action-bar__nav">
              <Link
                prefetch
                href="/"
                onNavigate={closeMenu}
                aria-current={pathname === "/" ? "page" : undefined}
              >
                <svg
                  aria-hidden="true"
                  className="sm:hidden"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m3 11 9-8 9 8m-16-1v10h5v-6h4v6h5V10" />
                </svg>
                {t("home.blog.home")}
              </Link>
              <Link
                prefetch
                href="/posts"
                onNavigate={closeMenu}
                aria-current={inBlog ? "page" : undefined}
              >
                <TablerArticle aria-hidden="true" className="sm:hidden" />
                {t("home.blog.title")}
              </Link>
              <Link
                prefetch
                href="/gallery"
                onNavigate={closeMenu}
                aria-current={pathname === "/gallery" ? "page" : undefined}
              >
                <TablerCards aria-hidden="true" className="sm:hidden" />
                {t("gallery.title")}
              </Link>
              <Link
                prefetch
                href="/about"
                onNavigate={closeMenu}
                aria-current={pathname === "/about" ? "page" : undefined}
              >
                <svg
                  aria-hidden="true"
                  className="sm:hidden"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="7" r="4" />
                  <path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2" />
                </svg>
                {t("home.aboutNav")}
              </Link>
            </nav>
            <div className="action-bar__tools">
              <LanguageChanger locale={locale} />
              <SignIn />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
