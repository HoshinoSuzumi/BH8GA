"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HeroFrame } from "@/components/Hero";
import TablerPause from "@/components/Icons/TablerPause";
import TablerPlay from "@/components/Icons/TablerPlay";
import { pacifico, saira } from "./fonts";
import styles from "./HomeHero.module.scss";

const headlines = [
  ["Stay", "Curious."],
  ["Built for", "Fun."],
  ["Work in", "Progress."],
] as const;

export default function HomeHero() {
  const t = useTranslations("home");
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const current = step % headlines.length;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;

    const sync = () => {
      window.clearInterval(timer);
      if (motion.matches) setStep(0);
      else if (!paused && !document.hidden) {
        timer = window.setInterval(() => setStep((value) => value + 1), 5000);
      }
    };

    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [paused]);

  return (
    <HeroFrame>
      <div className={`${styles.intro} ${saira.className}`} lang="en">
        <h1 className={styles.headline} aria-live="off">
          {headlines.map(([lead, accent], index) => (
            <span
              key={accent}
              className={styles.line}
              aria-hidden={index !== current}
              data-leaving={step > 0 && index === (step - 1) % headlines.length}
            >
              <span>{lead}</span> <span className="text-amber-400">{accent}</span>
            </span>
          ))}
        </h1>
        <p className={styles.roles}>Turning little ideas into real things.</p>
        <p className={`${styles.signature} ${pacifico.className}`}>
          Let&apos;s get our hands dirty.
        </p>
      </div>
      <button
        type="button"
        className={styles.playback}
        aria-label={paused ? t("resume_titles") : t("pause_titles")}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <TablerPlay aria-hidden="true" /> : <TablerPause aria-hidden="true" />}
      </button>
    </HeroFrame>
  );
}
