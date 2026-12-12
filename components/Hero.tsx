"use client";

import "./Hero.scss";
import { pacifico } from "@/app/[locale]/fonts";
import { type ReactNode, useEffect, useRef } from "react";

function useHeroParallax() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const art = ref.current;
    if (!art) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      art.style.setProperty("--hero-scroll", `${Math.max(0, window.scrollY)}px`);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    let visible = false;
    const sync = () => {
      if (visible && !reduced.matches) {
        update();
        window.addEventListener("scroll", onScroll, { passive: true });
      } else {
        window.removeEventListener("scroll", onScroll);
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      art.toggleAttribute("data-offscreen", !visible);
      sync();
    });
    observer.observe(art);
    reduced.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", sync);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return ref;
}

export function HeroFrame({ children, paused = false }: { children: ReactNode; paused?: boolean }) {
  const art = useHeroParallax();
  return (
    <div className="hero" data-paused={paused}>
      <div className="hero__art" aria-hidden="true" ref={art}>
        <svg
          className="hero__code"
          viewBox="0 0 64 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 9 5 20l13 10m28-21 13 11-13 10" />
          <path d="M37 4 26 36" stroke="#e9a220" />
        </svg>
        <div className="hero__camera" />
        <div className="hero__flight">
          <svg viewBox="0 0 320 290" fill="none" stroke="currentColor" strokeLinecap="round">
            <path
              d="M12 271C74 277 164 236 175 191C186 147 128 156 144 194C166 244 268 184 256 83"
              strokeDasharray="5 8"
              strokeWidth="2"
            />
          </svg>
          <div className="hero__plane" />
        </div>
        <svg
          className="hero__sparks"
          viewBox="0 0 62 54"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinejoin="round"
        >
          <path d="M21 4Q23 22 38 24 23 26 21 45 18 26 4 24 18 22 21 4Z" fill="#ffc039" />
          <path d="M49 26Q50 36 58 38 50 40 49 50 47 40 39 38 47 36 49 26Z" />
        </svg>
      </div>
      {children}
    </div>
  );
}

export function HeroSignature() {
  return (
    <p className={`hero__signature ${pacifico.className}`} lang="en">
      Let&apos;s get our hands dirty.
      <svg aria-hidden="true" viewBox="0 0 220 16" fill="none">
        <path
          d="M3 12Q96-1 216 6M139 10q28-3 58 2"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
    </p>
  );
}

export default function Hero({
  title,
  subtitle,
}: {
  title: ReactNode | string;
  subtitle?: ReactNode | string;
}) {
  return (
    <HeroFrame>
      {title}
      {subtitle}
      <HeroSignature />
    </HeroFrame>
  );
}
