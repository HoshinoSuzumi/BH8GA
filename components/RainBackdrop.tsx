"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { usePathname } from "@/navigation";
import { DEFAULT_ATMOSPHERE, type AtmosphereConfig } from "@/lib/atmosphere";

type RainDrop = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  width: number;
  depth: number; // 0 (far mist) .. 1 (near sleek streak)
  alpha: number;
  /** Depth-staggered ground landing baseline near bottom edge for gentle perspective */
  groundOffset: number;
};

type WaterRipple = {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  alpha: number;
  rings: 1 | 2;
};

type SplashBead = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  age: number;
  maxAge: number;
  alpha: number;
};

type PointerWind = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  lastMoveTs: number;
};

export type RainBackdropProps = {
  enabled?: boolean;
  intensity?: number;
  wind?: number;
  ripples?: boolean;
};

const WIND_RADIUS = 190;
const MAX_RIPPLES = 48;
const MAX_SPLASHES = 96;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createDrop(width: number, height: number, windTan: number, spawnAbove = true): RainDrop {
  const depth = Math.random() ** 1.15;
  const vy = 440 + depth * 720 + rand(-45, 55);
  const len = 11 + depth * 30 + rand(-2, 4);
  const padX = Math.abs(windTan) * height * 0.55 + 60;

  return {
    x: rand(-padX, width + padX),
    y: spawnAbove ? rand(-height * 0.28, -len - 6) : rand(0, height * 0.96),
    vx: vy * windTan + rand(-12, 12),
    vy,
    len,
    width: 0.55 + depth * 0.72,
    depth,
    alpha: 0.14 + depth * 0.34,
    // Nearer drops strike closer to the bottom edge; distant drops strike slightly higher for soft depth
    groundOffset: 2 + (1 - depth) * 16 + rand(0, 3),
  };
}

export function RainBackdrop({
  enabled = DEFAULT_ATMOSPHERE.rain.enabled,
  intensity = DEFAULT_ATMOSPHERE.rain.intensity,
  wind: windDeg = DEFAULT_ATMOSPHERE.rain.wind,
  ripples: ripplesEnabled = DEFAULT_ATMOSPHERE.rain.ripples,
}: RainBackdropProps) {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(false);
  const enabledRef = useRef(enabled);
  const intensityRef = useRef(intensity);
  const windDegRef = useRef(windDeg);
  const ripplesRef = useRef(ripplesEnabled);
  const redrawRef = useRef<(() => void) | null>(null);
  const [runtimeEnabled, setRuntimeEnabled] = useState(enabled);
  const [mountedCanvas, setMountedCanvas] = useState(enabled);

  const isDashboard = pathname.startsWith("/dashboard");

  useEffect(() => {
    setRuntimeEnabled(enabled);
    intensityRef.current = intensity;
    windDegRef.current = windDeg;
    ripplesRef.current = ripplesEnabled;
  }, [enabled, intensity, windDeg, ripplesEnabled]);

  useEffect(() => {
    const handleToggleEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled?: boolean } | boolean>).detail;
      if (typeof detail === "boolean") {
        setRuntimeEnabled(detail);
      } else if (detail && typeof detail.enabled === "boolean") {
        setRuntimeEnabled(detail.enabled);
      } else {
        setRuntimeEnabled((prev) => !prev);
      }
    };
    const handleAtmosphereChange = (event: Event) => {
      const detail = (event as CustomEvent<AtmosphereConfig>).detail;
      if (!detail?.rain) return;
      intensityRef.current = detail.rain.intensity;
      windDegRef.current = detail.rain.wind;
      ripplesRef.current = detail.rain.ripples;
      setRuntimeEnabled(detail.rain.enabled);
    };
    window.addEventListener("bh:rain-toggle", handleToggleEvent);
    window.addEventListener("bh:atmosphere-change", handleAtmosphereChange);
    return () => {
      window.removeEventListener("bh:rain-toggle", handleToggleEvent);
      window.removeEventListener("bh:atmosphere-change", handleAtmosphereChange);
    };
  }, []);

  useEffect(() => {
    enabledRef.current = runtimeEnabled;
    if (runtimeEnabled) {
      setMountedCanvas(true);
    } else if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMountedCanvas(false);
    }
  }, [runtimeEnabled]);

  useEffect(() => {
    darkRef.current = resolvedTheme === "dark";
    redrawRef.current?.();
  }, [resolvedTheme]);

  useEffect(() => {
    if (isDashboard || !mountedCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    darkRef.current = document.documentElement.classList.contains("dark");
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let drops: RainDrop[] = [];
    let ripples: WaterRipple[] = [];
    let splashes: SplashBead[] = [];
    let rafId = 0;
    let lastTs = 0;
    let elapsedSec = 0;
    let spawnAccumulator = 0;
    let groundSheen = 0;

    const pointerWind: PointerWind = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      speed: 0,
      lastMoveTs: 0,
    };

    const getWindTan = () => {
      const deg = clamp(windDegRef.current, -24, 24);
      // Subtle ambient gust modulation (+/- 1.6 deg) so rain breathes naturally
      const gust = Math.sin(elapsedSec * 0.42) * 1.4 + Math.sin(elapsedSec * 1.15) * 0.6;
      return Math.tan(((deg + gust) * Math.PI) / 180);
    };

    const getTargetDropCount = () => {
      const safeIntensity = clamp(intensityRef.current, 0.25, 1.6);
      const areaFactor = clamp((width * height) / (1440 * 900), 0.42, 1.45);
      return Math.round(96 * areaFactor * safeIntensity);
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnGroundImpact = (x: number, y: number, depth: number) => {
      if (!ripplesRef.current || x < -20 || x > width + 20) return;

      if (ripples.length < MAX_RIPPLES && (depth > 0.28 || Math.random() < 0.35)) {
        ripples.push({
          x,
          y,
          age: 0,
          maxAge: rand(0.55, 0.95),
          maxRadius: 12 + depth * 22 + rand(0, 6),
          alpha: 0.16 + depth * 0.26,
          rings: depth > 0.66 && Math.random() < 0.55 ? 2 : 1,
        });
      }

      if (depth > 0.5 && splashes.length < MAX_SPLASHES) {
        const count = depth > 0.8 ? 3 : 2;
        for (let i = 0; i < count; i++) {
          splashes.push({
            x: x + rand(-2, 2),
            y: y - 1,
            vx: rand(-58, 58),
            vy: -rand(48, 118) * (0.65 + depth * 0.45),
            radius: rand(0.65, 1.25),
            age: 0,
            maxAge: rand(0.24, 0.42),
            alpha: 0.24 + depth * 0.32,
          });
        }
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const isDark = darkRef.current;
      const rgb = isDark ? "216, 228, 244" : "112, 130, 152";
      const tipRgb = isDark ? "240, 246, 255" : "92, 112, 136";

      // 1. Whisper-subtle wet sheen along the bottom edge when ripples are active
      if (ripplesRef.current && groundSheen > 0.01) {
        const sheenH = width < 640 ? 18 : 24;
        const grad = ctx.createLinearGradient(0, height - sheenH, 0, height);
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(
          1,
          `rgba(${rgb}, ${((isDark ? 0.075 : 0.105) * groundSheen).toFixed(4)})`,
        );
        ctx.fillStyle = grad;
        ctx.fillRect(0, height - sheenH, width, sheenH);
      }

      // 2. Elliptical bottom water ripples
      for (const r of ripples) {
        const p = r.age / r.maxAge;
        const ease = 1 - (1 - p) * (1 - p);
        const fade = (1 - p) * (1 - p);
        const rx = Math.max(1.2, r.maxRadius * ease);
        const ry = rx * 0.23;

        ctx.strokeStyle = `rgba(${rgb}, ${(r.alpha * fade).toFixed(4)})`;
        ctx.lineWidth = Math.max(0.55, 0.95 * (1 - p * 0.45));
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (r.rings === 2 && p > 0.18) {
          const p2 = (p - 0.18) / 0.82;
          const ease2 = 1 - (1 - p2) * (1 - p2);
          const fade2 = (1 - p2) * (1 - p2);
          const rx2 = Math.max(1, r.maxRadius * 0.64 * ease2);
          ctx.strokeStyle = `rgba(${rgb}, ${(r.alpha * 0.62 * fade2).toFixed(4)})`;
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.ellipse(r.x, r.y, rx2, rx2 * 0.23, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 3. Falling rain streaks (tapered soft tail + crisp leading tip)
      const halfCol = 360;
      const centerX = width * 0.5;
      ctx.lineCap = "round";

      for (const d of drops) {
        let centerSoften = 1;
        if (width >= 1024) {
          const dx = Math.abs(d.x - centerX);
          if (dx < halfCol) {
            centerSoften = 0.52 + 0.48 * (dx / halfCol);
          }
        }
        const a = d.alpha * centerSoften;
        if (a <= 0.01) continue;

        const speed = Math.hypot(d.vx, d.vy) || 1;
        const dirX = d.vx / speed;
        const dirY = d.vy / speed;

        const tailX = d.x - dirX * d.len;
        const tailY = d.y - dirY * d.len;
        const midX = d.x - dirX * d.len * 0.34;
        const midY = d.y - dirY * d.len * 0.34;

        // Soft trailing body
        ctx.strokeStyle = `rgba(${rgb}, ${(a * 0.52).toFixed(4)})`;
        ctx.lineWidth = d.width * 0.82;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(midX, midY);
        ctx.stroke();

        // Crisp liquid head tip
        ctx.strokeStyle = `rgba(${tipRgb}, ${a.toFixed(4)})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }

      // 4. Ballistic splash micro-beads
      for (const s of splashes) {
        const p = s.age / s.maxAge;
        const fade = (1 - p) * (1 - p);
        ctx.fillStyle = `rgba(${tipRgb}, ${(s.alpha * fade).toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    redrawRef.current = render;

    const stepSimulation = (dtSec: number) => {
      elapsedSec += dtSec;

      const decay = Math.exp(-dtSec * 8);
      pointerWind.vx *= decay;
      pointerWind.vy *= decay;
      pointerWind.speed = Math.hypot(pointerWind.vx, pointerWind.vy);
      if (
        pointerWind.active &&
        performance.now() - pointerWind.lastMoveTs > 900 &&
        pointerWind.speed < 2
      ) {
        pointerWind.vx = 0;
        pointerWind.vy = 0;
        pointerWind.speed = 0;
      }

      const isActive = enabledRef.current;
      const windTan = getWindTan();
      const target = getTargetDropCount();

      if (isActive) {
        groundSheen = Math.min(1, groundSheen + dtSec * 0.7);
        if (drops.length < target) {
          spawnAccumulator += dtSec * Math.max(24, target * 1.15);
          while (spawnAccumulator >= 1 && drops.length < target) {
            drops.push(createDrop(width, height, windTan, true));
            spawnAccumulator -= 1;
          }
        }
      } else {
        groundSheen = Math.max(0, groundSheen - dtSec * 1.25);
      }

      const padX = Math.abs(windTan) * height * 0.55 + 80;
      const survivingDrops: RainDrop[] = [];

      for (const d of drops) {
        // Blend smoothly toward live wind angle & cursor slipstream
        let targetVx = d.vy * windTan;
        if (pointerWind.active) {
          const rx = d.x - pointerWind.x;
          const ry = d.y - pointerWind.y;
          const distSq = rx * rx + ry * ry;
          if (distSq < WIND_RADIUS * WIND_RADIUS) {
            const dist = Math.sqrt(distSq);
            const norm = 1 - dist / WIND_RADIUS;
            const falloff = norm * norm;
            const invDist = dist > 2 ? 1 / dist : 0;
            // Subtle umbrella-like parting + cursor wake deflection
            targetVx +=
              pointerWind.vx * 0.32 * falloff +
              rx * invDist * (75 + Math.min(pointerWind.speed, 1000) * 0.08) * falloff;

            // Occasional tiny mist deflect spark if a heavy near drop clips right over a moving cursor
            if (
              dist < 20 &&
              d.depth > 0.7 &&
              pointerWind.speed > 120 &&
              splashes.length < MAX_SPLASHES &&
              Math.random() < 0.25
            ) {
              splashes.push({
                x: d.x,
                y: d.y,
                vx: pointerWind.vx * 0.2 + rand(-45, 45),
                vy: -rand(24, 64),
                radius: rand(0.6, 1.0),
                age: 0,
                maxAge: rand(0.18, 0.3),
                alpha: 0.28,
              });
            }
          }
        }

        d.vx += (targetVx - d.vx) * Math.min(1, 5.5 * dtSec);
        d.x += d.vx * dtSec;
        d.y += d.vy * dtSec;

        const groundY = height - d.groundOffset;
        if (d.y >= groundY) {
          spawnGroundImpact(d.x, groundY, d.depth);
          if (isActive && survivingDrops.length < target) {
            survivingDrops.push(createDrop(width, height, windTan, true));
          }
          continue;
        }

        if (d.x < -padX - 40 || d.x > width + padX + 40) {
          if (isActive && survivingDrops.length < target) {
            survivingDrops.push(createDrop(width, height, windTan, true));
          }
          continue;
        }

        survivingDrops.push(d);
      }
      drops = survivingDrops;

      const aliveRipples: WaterRipple[] = [];
      for (const r of ripples) {
        r.age += dtSec;
        if (r.age < r.maxAge) aliveRipples.push(r);
      }
      ripples = aliveRipples;

      const aliveSplashes: SplashBead[] = [];
      for (const s of splashes) {
        s.age += dtSec;
        if (s.age >= s.maxAge) continue;
        s.vy += 380 * dtSec;
        s.x += s.vx * dtSec;
        s.y += s.vy * dtSec;
        aliveSplashes.push(s);
      }
      splashes = aliveSplashes;

      if (
        !isActive &&
        drops.length === 0 &&
        ripples.length === 0 &&
        splashes.length === 0 &&
        groundSheen <= 0.005
      ) {
        stopLoop();
        render();
        setMountedCanvas(false);
      }
    };

    const tick = (ts: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (document.hidden) return;
      const dtSec = lastTs === 0 ? 1 / 60 : Math.min(0.035, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;
      stepSimulation(dtSec);
      render();
    };

    const startLoop = () => {
      if (reducedMotionQuery.matches || rafId !== 0) return;
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const initScene = () => {
      resize();
      drops = [];
      ripples = [];
      splashes = [];
      const windTan = getWindTan();

      if (reducedMotionQuery.matches) {
        groundSheen = 0.85;
        const staticDrops = Math.round(getTargetDropCount() * 0.5);
        for (let i = 0; i < staticDrops; i++) {
          drops.push(createDrop(width, height, windTan, false));
        }
        if (ripplesRef.current) {
          for (let i = 0; i < 10; i++) {
            ripples.push({
              x: rand(width * 0.06, width * 0.94),
              y: height - rand(4, 16),
              age: rand(0.12, 0.45),
              maxAge: 0.75,
              maxRadius: rand(16, 30),
              alpha: 0.3,
              rings: i % 2 === 0 ? 2 : 1,
            });
          }
        }
        render();
        return;
      }

      const initialDrops = Math.round(getTargetDropCount() * 0.55);
      for (let i = 0; i < initialDrops; i++) {
        drops.push(createDrop(width, height, windTan, false));
      }
      render();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reducedMotionQuery.matches) return;
      const now = performance.now();
      const nx = event.clientX;
      const ny = event.clientY;

      if (pointerWind.active) {
        const dt = Math.max(0.008, Math.min(0.1, (now - pointerWind.lastMoveTs) / 1000));
        const rawVx = (nx - pointerWind.x) / dt;
        const rawVy = (ny - pointerWind.y) / dt;
        const maxSpeed = 1400;
        const rawSpeed = Math.hypot(rawVx, rawVy);
        const scale = rawSpeed > maxSpeed ? maxSpeed / rawSpeed : 1;
        pointerWind.vx = pointerWind.vx * 0.45 + rawVx * scale * 0.55;
        pointerWind.vy = pointerWind.vy * 0.45 + rawVy * scale * 0.55;
        pointerWind.speed = Math.hypot(pointerWind.vx, pointerWind.vy);
      }

      pointerWind.active = true;
      pointerWind.x = nx;
      pointerWind.y = ny;
      pointerWind.lastMoveTs = now;
    };

    const handlePointerLeave = () => {
      pointerWind.active = false;
    };

    let resizeTimer = 0;
    const handleResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        render();
      }, 150);
    };

    const handleMotionChange = () => {
      if (reducedMotionQuery.matches) {
        stopLoop();
        initScene();
      } else {
        startLoop();
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) lastTs = 0;
    };

    const handleThemeEvent = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      darkRef.current = detail === "dark";
      render();
    };

    initScene();
    startLoop();

    window.addEventListener("bh:theme-change", handleThemeEvent);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerleave", handlePointerLeave, { passive: true });
    window.addEventListener("blur", handlePointerLeave, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    return () => {
      stopLoop();
      window.clearTimeout(resizeTimer);
      window.removeEventListener("bh:theme-change", handleThemeEvent);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("blur", handlePointerLeave);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
      redrawRef.current = null;
    };
  }, [isDashboard, mountedCanvas]);

  if (isDashboard || !mountedCanvas) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-rain-active={runtimeEnabled}
      className="pointer-events-none fixed inset-0 -z-10 select-none"
    />
  );
}
