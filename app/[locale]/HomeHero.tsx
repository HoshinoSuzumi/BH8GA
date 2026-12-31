"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import {
  consumeReturnToHome,
  getHeaderTitle,
  interruptActiveFlight,
  launchTitleFlight,
  recordHomeTitleSnapshot,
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

  // Fly "Timothy Yin" from ActionBar header slot down into the hero h1 when returning from another page
  useLayoutEffect(() => {
    const slot = slotRef.current;
    const title = titleRef.current;
    if (!slot || !title) return;

    const returningFromSubpage = consumeReturnToHome();
    const midAir = interruptActiveFlight();
    const headerTitle = getHeaderTitle();

    if (!midAir && (!returningFromSubpage || !headerTitle)) return;

    const slotRect = slot.getBoundingClientRect();
    const toCenterY = slotRect.top + slotRect.height / 2;
    if (toCenterY <= DOCK_CENTER_Y) {
      document.documentElement.dataset.homeTitleDocked = "true";
      title.style.visibility = "hidden";
      return;
    }

    const headerRect = headerTitle?.getBoundingClientRect();
    if (!midAir && (!headerRect || headerRect.width === 0)) return;

    const titleStyle = window.getComputedStyle(title);
    const baseFontPx = parseFloat(titleStyle.fontSize) || 34;
    const headerFontPx = headerTitle
      ? parseFloat(window.getComputedStyle(headerTitle).fontSize) || TARGET_FONT_PX
      : TARGET_FONT_PX;

    // Account for scroll-morph scale if the user landed slightly scrolled
    let targetScale = 1;
    if (toCenterY < MORPH_START_Y) {
      const progress = Math.min(
        1,
        Math.max(0, (MORPH_START_Y - toCenterY) / (MORPH_START_Y - DOCK_CENTER_Y)),
      );
      targetScale = 1 - (1 - TARGET_FONT_PX / baseFontPx) * progress;
      title.style.transform = `scale(${targetScale.toFixed(4)})`;
      title.style.zIndex = "55";
    }
    currentScaleRef.current = targetScale;
    dockedRef.current = false;
    document.documentElement.dataset.homeTitleDocked = "false";

    const fromLeft = midAir ? midAir.left : headerRect!.left;
    const fromCenterY = midAir ? midAir.centerY : headerRect!.top + headerRect!.height / 2;
    const fromFontPx = midAir ? midAir.visualFontPx : headerFontPx;

    launchTitleFlight({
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
  }, []);

  useEffect(() => {
    const slot = slotRef.current;
    const title = titleRef.current;
    if (!slot || !title) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId = 0;

    const saveSnapshot = () => {
      const slotRect = slot.getBoundingClientRect();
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
      rafId = 0;
      if (fromScrollEvent) {
        interruptActiveFlight();
      }

      const rect = slot.getBoundingClientRect();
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
      // Don't unhide while a landing flight animation is actively owning visibility
      if (!document.querySelector('[data-title-flight="true"]')) {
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

    const scheduleScrollSync = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => syncTitleMorph(true));
    };

    const scheduleResizeSync = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => syncTitleMorph(false));
    };

    syncTitleMorph(false);
    window.addEventListener("scroll", scheduleScrollSync, { passive: true });
    window.addEventListener("resize", scheduleResizeSync, { passive: true });

    return () => {
      window.removeEventListener("scroll", scheduleScrollSync);
      window.removeEventListener("resize", scheduleResizeSync);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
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
