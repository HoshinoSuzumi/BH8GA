"use client";

import { useLayoutEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import {
  consumeReturnToHome,
  getHeaderTitle,
  interruptActiveFlight,
  isFlightActive,
  launchTitleFlight,
  recordHomeTitleSnapshot,
  restoreReturnToHome,
} from "@/lib/titleMorph";
import styles from "./HomeHero.module.scss";

const DOCK_CENTER_Y = 28; // Vertical center of ActionBar (h-14 = 56px)
const MORPH_START_Y = 112; // Begin smooth scale transition as title enters upper zone
const TARGET_FONT_PX = 15; // Exact font size of ActionBar docked title

export default function HomeHero() {
  const t = useTranslations("home");
  const slotRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const currentScaleRef = useRef(1);
  const dockedRef = useRef(false);

  // Manage scroll-linked title docking AND seamless return-to-home flight in one layout lifecycle
  // so scroll listeners disconnect synchronously on route unmount (never cancelling a "to-header" flight).
  useLayoutEffect(() => {
    const slot = slotRef.current;
    const title = titleRef.current;
    if (!slot || !title) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let alive = true;
    let awaitingReturnLaunch = false;
    let returnRafId = 0;
    let resizeRafId = 0;
    let flightLaunchScrollY: number | null = null;

    const saveSnapshot = () => {
      const slotRect = slot.getBoundingClientRect();
      if (slotRect.width === 0) return;
      const titleStyle = window.getComputedStyle(title);
      const baseFontPx = parseFloat(titleStyle.fontSize) || 34;
      const centerY = slotRect.top + slotRect.height / 2;
      const scale = currentScaleRef.current;
      recordHomeTitleSnapshot({
        left: slotRect.left,
        centerY,
        visualFontPx: baseFontPx * scale,
        baseFontPx,
        fontWeight: titleStyle.fontWeight,
        letterSpacing: titleStyle.letterSpacing,
        lineHeight: titleStyle.lineHeight,
        docked: dockedRef.current,
      });
    };

    const syncTitleMorph = (fromScrollEvent = false) => {
      if (!alive || awaitingReturnLaunch) return;

      if (fromScrollEvent && isFlightActive("to-hero")) {
        // Ignore the browser's own scroll-reset event right at flight launch; only interrupt on real user scrolling
        if (flightLaunchScrollY !== null && Math.abs(window.scrollY - flightLaunchScrollY) <= 1) {
          return;
        }
        interruptActiveFlight("to-hero");
        flightLaunchScrollY = null;
      }

      const rect = slot.getBoundingClientRect();
      if (rect.width === 0) return;
      const centerY = rect.top + rect.height / 2;

      if (centerY <= DOCK_CENTER_Y) {
        dockedRef.current = true;
        currentScaleRef.current =
          TARGET_FONT_PX / (parseFloat(window.getComputedStyle(title).fontSize) || 34);
        document.documentElement.dataset.homeTitleDocked = "true";
        title.style.visibility = "hidden";
        title.style.transform = "";
        title.style.zIndex = "";
        saveSnapshot();
        return;
      }

      dockedRef.current = false;
      document.documentElement.dataset.homeTitleDocked = "false";
      if (!isFlightActive("to-hero")) {
        title.style.visibility = "visible";
      }

      if (reducedMotion.matches || centerY >= MORPH_START_Y) {
        currentScaleRef.current = 1;
        title.style.transform = "";
        title.style.zIndex = "";
        saveSnapshot();
        return;
      }

      const progress = Math.min(
        1,
        Math.max(0, (MORPH_START_Y - centerY) / (MORPH_START_Y - DOCK_CENTER_Y)),
      );
      const baseFontPx = parseFloat(window.getComputedStyle(title).fontSize) || 34;
      const targetScale = TARGET_FONT_PX / baseFontPx;
      const scale = 1 - (1 - targetScale) * progress;
      currentScaleRef.current = scale;

      // Stay above ActionBar's translucent blur while smoothly scaling into the top slot
      title.style.transform = `scale(${scale.toFixed(4)})`;
      title.style.zIndex = "55";
      saveSnapshot();
    };

    const handleScroll = () => {
      syncTitleMorph(true);
    };

    const scheduleResizeSync = () => {
      if (resizeRafId !== 0) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        syncTitleMorph(false);
      });
    };

    const returningFromSubpage = consumeReturnToHome();
    const midAir = interruptActiveFlight();
    const headerTitle = getHeaderTitle();

    if ((midAir || (returningFromSubpage && headerTitle)) && !reducedMotion.matches) {
      // Hold the title cleanly in the ActionBar for 1 frame while Next.js's ScrollAndFocusHandler
      // finishes resetting window.scrollY to 0 (or restoring history scroll), avoiding premature abort.
      awaitingReturnLaunch = true;
      dockedRef.current = true;
      document.documentElement.dataset.homeTitleDocked = "true";
      title.style.visibility = "hidden";

      const initialHeaderRect = headerTitle?.getBoundingClientRect();
      const initialHeaderFontPx = headerTitle
        ? parseFloat(window.getComputedStyle(headerTitle).fontSize) || TARGET_FONT_PX
        : TARGET_FONT_PX;

      returnRafId = window.requestAnimationFrame(() => {
        returnRafId = 0;
        if (!alive) return;
        awaitingReturnLaunch = false;

        const slotRect = slot.getBoundingClientRect();
        const toCenterY = slotRect.top + slotRect.height / 2;
        if (slotRect.width === 0 || toCenterY <= DOCK_CENTER_Y) {
          syncTitleMorph(false);
          return;
        }

        const liveHeaderRect = headerTitle?.getBoundingClientRect();
        const srcRect =
          liveHeaderRect && liveHeaderRect.width > 0 ? liveHeaderRect : initialHeaderRect;
        if (!midAir && (!srcRect || srcRect.width === 0)) {
          syncTitleMorph(false);
          return;
        }

        const titleStyle = window.getComputedStyle(title);
        const baseFontPx = parseFloat(titleStyle.fontSize) || 34;

        let targetScale = 1;
        if (toCenterY < MORPH_START_Y) {
          const progress = Math.min(
            1,
            Math.max(0, (MORPH_START_Y - toCenterY) / (MORPH_START_Y - DOCK_CENTER_Y)),
          );
          targetScale = 1 - (1 - TARGET_FONT_PX / baseFontPx) * progress;
          title.style.transform = `scale(${targetScale.toFixed(4)})`;
          title.style.zIndex = "55";
        } else {
          title.style.transform = "";
          title.style.zIndex = "";
        }

        currentScaleRef.current = targetScale;
        dockedRef.current = false;
        document.documentElement.dataset.homeTitleDocked = "false";
        flightLaunchScrollY = window.scrollY;

        const fromLeft = midAir ? midAir.left : srcRect!.left;
        const fromCenterY = midAir
          ? midAir.centerY
          : Math.max(DOCK_CENTER_Y, srcRect!.top + srcRect!.height / 2);
        const fromFontPx = midAir ? midAir.visualFontPx : initialHeaderFontPx;

        const launched = launchTitleFlight({
          owner: "to-hero",
          fromLeft,
          fromCenterY,
          fromFontPx,
          toLeft: slotRect.left,
          toCenterY,
          toFontPx: baseFontPx * targetScale,
          baseFontPx,
          fontWeight: titleStyle.fontWeight,
          letterSpacing: titleStyle.letterSpacing,
          lineHeight: titleStyle.lineHeight,
          targetEl: title,
        });

        if (!launched) {
          title.style.visibility = "visible";
        }
        saveSnapshot();
      });
    } else {
      syncTitleMorph(false);
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", scheduleResizeSync, { passive: true });

    return () => {
      alive = false;
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", scheduleResizeSync);
      if (returnRafId !== 0) {
        window.cancelAnimationFrame(returnRafId);
        // Preserve pending return intent across React StrictMode dev remounts
        if (returningFromSubpage) {
          restoreReturnToHome();
        }
      }
      if (resizeRafId !== 0) window.cancelAnimationFrame(resizeRafId);
      delete document.documentElement.dataset.homeTitleDocked;
    };
  }, []);

  return (
    <section aria-label="Introduction" className={styles.intro}>
      <div ref={slotRef} className={styles.titleSlot}>
        <h1 ref={titleRef} className={styles.name}>
          Timothy Yin
        </h1>
      </div>

      <div className={styles.bio}>
        <p>{t("bio.p1")}</p>
        <p>{t("bio.p2")}</p>
        <p>{t("bio.p3")}</p>
        <p>{t("bio.p4")}</p>
        <p>
          {t.rich("bio.p5", {
            lens: (chunks) => (
              <a
                href="https://lens.bh8.ga/"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.inlineLink}
              >
                <span>{chunks}</span>
                <TablerArrowUpRight aria-hidden="true" className={styles.inlineLinkArrow} />
              </a>
            ),
          })}
        </p>
      </div>
    </section>
  );
}
