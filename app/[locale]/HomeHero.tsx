"use client";

import { useEffect, useState } from "react";
import Lenis from "lenis";
import { useTranslations } from "next-intl";
import { HeroFrame, HeroSignature } from "@/components/Hero";
import TablerPause from "@/components/Icons/TablerPause";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerBrandGithub from "@/components/Icons/TablerBrandGithub";
import TablerBrandBilibili from "@/components/Icons/TablerBrandBilibili";
import TablerBrandSteam from "@/components/Icons/TablerBrandSteam";
import TablerLivePhoto from "@/components/Icons/TablerLivePhoto";
import { saira } from "./fonts";
import styles from "./HomeHero.module.scss";

const headlines = [
  ["Stay", "Curious."],
  ["Built for", "Fun."],
  ["Work in", "Progress."],
] as const;

function SocialLinks() {
  const t = useTranslations("home");
  const links = [
    ["GitHub", "HoshinoSuzumi", "https://github.com/HoshinoSuzumi", TablerBrandGithub],
    [t("bilibili"), "星野鈴美", "https://space.bilibili.com/158985588", TablerBrandBilibili],
    ["Steam", "Hoshino_suzumi", "https://steamcommunity.com/id/Hoshino_suzumi/", TablerBrandSteam],
    ["ChronoFrame", "Gallery", "https://lens.bh8.ga", TablerLivePhoto],
  ] as const;

  return (
    <nav aria-label={t("find_me")} className={`${styles.social} ${saira.className}`}>
      <span aria-hidden="true">
        {t("find_me")}
        <svg
          viewBox="0 0 36 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 4Q14 19 33 5m-9-2 9 2-4 9" />
        </svg>
      </span>
      {links.map(([name, account, href, Icon]) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name} · ${account}`}
        >
          <Icon aria-hidden="true" />
          <small aria-hidden="true">
            {name} · {account}
          </small>
        </a>
      ))}
    </nav>
  );
}

function scrollToAbout() {
  const about = document.getElementById("about");
  if (!about) return;

  about.focus({ preventScroll: true });
  const lenis = Lenis.get(document.documentElement);
  if (lenis) {
    lenis.scrollTo(about, {
      duration: 0.95,
      easing: (progress) => (1 - Math.cos(Math.PI * progress)) / 2,
    });
  } else {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    about.scrollIntoView({ behavior: reduced ? "instant" : "smooth" });
  }
}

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
    <HeroFrame paused={paused}>
      <div className={`${styles.intro} ${saira.className}`} lang="en">
        <h1 className={styles.headline} aria-live="off">
          {headlines.map(([lead, accent], index) => (
            <span
              key={accent}
              className={styles.line}
              aria-hidden={index !== current}
              data-leaving={step > 0 && index === (step - 1) % headlines.length}
            >
              <span>{lead}</span> <span className="hero__accent">{accent}</span>
            </span>
          ))}
        </h1>
        <p className={styles.subtitle}>Turning little ideas into real things.</p>
        <HeroSignature />
      </div>
      <div className={styles.controls}>
        <SocialLinks />
        <button
          className={styles.down}
          type="button"
          onClick={scrollToAbout}
          aria-label={t("about", { callsign: "Timothy Yin" })}
        >
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v17m-7-7 7 7 7-7" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.playback}
          aria-label={paused ? t("resume_titles") : t("pause_titles")}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <TablerPlay aria-hidden="true" /> : <TablerPause aria-hidden="true" />}
        </button>
      </div>
    </HeroFrame>
  );
}
