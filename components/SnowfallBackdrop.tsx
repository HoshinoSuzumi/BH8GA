"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { usePathname } from "@/navigation";
import { DEFAULT_ATMOSPHERE, type AtmosphereConfig } from "@/lib/atmosphere";

type SnowFlake = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  depth: number; // 0 (far) .. 1 (near)
  alpha: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  spin: number;
  spinVel: number;
  crystalline: boolean;
  /** True when kicked up from the snowbank by a cursor gust */
  lofted: boolean;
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

export type SnowfallBackdropProps = {
  /** Master toggle for snowfall & bottom accumulation (defaults to DEFAULT_ATMOSPHERE.snowfall.enabled). */
  enabled?: boolean;
  /** Snowfall density multiplier (0.25 .. 1.6). */
  intensity?: number;
  /** Maximum bottom snowdrift height in CSS px. */
  maxAccumulation?: number;
};

const BIN_PX = 4;
const WIND_RADIUS = 240;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resampleField(prev: Float32Array, nextLen: number) {
  const next = new Float32Array(nextLen);
  if (prev.length === 0 || nextLen === 0) return next;
  if (prev.length === 1) {
    next.fill(prev[0]);
    return next;
  }
  const scale = (prev.length - 1) / Math.max(1, nextLen - 1);
  for (let i = 0; i < nextLen; i++) {
    const pos = i * scale;
    const lo = Math.floor(pos);
    const hi = Math.min(prev.length - 1, lo + 1);
    const frac = pos - lo;
    next[i] = prev[lo] * (1 - frac) + prev[hi] * frac;
  }
  return next;
}

function createFlake(width: number, height: number, spawnAbove = true): SnowFlake {
  // Bias toward delicate small/medium flakes so the scene stays airy and refined
  const depth = Math.random() ** 1.35;
  const radius = 0.95 + depth * 2.45;
  return {
    x: rand(-24, width + 24),
    y: spawnAbove ? rand(-height * 0.14, -6) : rand(0, height * 0.92),
    vx: rand(-8, 8),
    vy: 16 + depth * 36 + rand(-4, 6),
    radius,
    depth,
    alpha: 0.22 + depth * 0.44,
    swayPhase: rand(0, Math.PI * 2),
    swayFreq: rand(0.55, 1.35),
    swayAmp: 7 + (1 - depth * 0.45) * 14,
    spin: rand(0, Math.PI * 2),
    spinVel: rand(-0.6, 0.6),
    crystalline: depth > 0.78 && Math.random() < 0.35,
    lofted: false,
  };
}

function drawCrystallineGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  strokeStyle: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = Math.max(0.45, r * 0.14);
  ctx.lineCap = "round";
  ctx.beginPath();
  const arm = r * 0.95;
  const branchAt = arm * 0.56;
  const branchLen = arm * 0.34;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ctx.moveTo(0, 0);
    ctx.lineTo(ca * arm, sa * arm);

    const bx = ca * branchAt;
    const by = sa * branchAt;
    const a1 = a + 0.55;
    const a2 = a - 0.55;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a1) * branchLen, by + Math.sin(a1) * branchLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a2) * branchLen, by + Math.sin(a2) * branchLen);
  }
  ctx.stroke();
  ctx.restore();
}

export function SnowfallBackdrop({
  enabled = DEFAULT_ATMOSPHERE.snowfall.enabled,
  intensity = DEFAULT_ATMOSPHERE.snowfall.intensity,
  maxAccumulation = DEFAULT_ATMOSPHERE.snowfall.maxAccumulation,
}: SnowfallBackdropProps) {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(false);
  const enabledRef = useRef(enabled);
  const intensityRef = useRef(intensity);
  const maxAccumulationRef = useRef(maxAccumulation);
  const redrawRef = useRef<(() => void) | null>(null);
  const [runtimeEnabled, setRuntimeEnabled] = useState(enabled);
  const [mountedCanvas, setMountedCanvas] = useState(enabled);

  const isDashboard = pathname.startsWith("/dashboard");

  useEffect(() => {
    setRuntimeEnabled(enabled);
    intensityRef.current = intensity;
    maxAccumulationRef.current = maxAccumulation;
  }, [enabled, intensity, maxAccumulation]);

  // Allow future seasonal/weather controls or dashboard saves to update snowfall immediately at runtime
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
      if (!detail?.snowfall) return;
      intensityRef.current = detail.snowfall.intensity;
      maxAccumulationRef.current = detail.snowfall.maxAccumulation;
      setRuntimeEnabled(detail.snowfall.enabled);
    };
    window.addEventListener("bh:snowfall-toggle", handleToggleEvent);
    window.addEventListener("bh:atmosphere-change", handleAtmosphereChange);
    return () => {
      window.removeEventListener("bh:snowfall-toggle", handleToggleEvent);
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

    const getMaxDriftCap = () => {
      const compactCap = width < 640 ? 0.68 : 1;
      return clamp(maxAccumulationRef.current * compactCap, 14, 72);
    };
    const getTargetFlakeCount = () => {
      const safeIntensity = clamp(intensityRef.current, 0.2, 1.8);
      const areaFactor = clamp((width * height) / (1440 * 900), 0.45, 1.45);
      return Math.round(92 * areaFactor * safeIntensity);
    };

    let cols = Math.max(2, Math.ceil(width / BIN_PX) + 1);
    let frontDrift = new Float32Array(cols);
    let backDrift = new Float32Array(cols);
    let scratchDrift = new Float32Array(cols);
    let flakes: SnowFlake[] = [];
    let rafId = 0;
    let lastTs = 0;
    let elapsedSec = 0;
    let spawnAccumulator = 0;
    let gustKickCooldown = 0;

    const wind: PointerWind = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      speed: 0,
      lastMoveTs: 0,
    };

    const resize = (preserveDrift: boolean) => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextCols = Math.max(2, Math.ceil(width / BIN_PX) + 1);
      if (nextCols !== cols) {
        frontDrift = preserveDrift
          ? resampleField(frontDrift, nextCols)
          : new Float32Array(nextCols);
        backDrift = preserveDrift ? resampleField(backDrift, nextCols) : new Float32Array(nextCols);
        scratchDrift = new Float32Array(nextCols);
        cols = nextCols;
      }
    };

    const sampleDriftHeight = (field: Float32Array, x: number): number => {
      const f = clamp(x / BIN_PX, 0, cols - 1);
      const i = Math.floor(f);
      const j = Math.min(cols - 1, i + 1);
      const t = f - i;
      return field[i] * (1 - t) + field[j] * t;
    };

    /** Returns a gentle lateral envelope: slightly deeper drifts near viewport edges, calmer over central column. */
    const localMaxCap = (x: number): number => {
      const baseCap = getMaxDriftCap();
      if (width < 768) return baseCap;
      const centerDist = Math.abs(x - width * 0.5) / (width * 0.5);
      return baseCap * (0.76 + 0.34 * centerDist * centerDist);
    };

    const depositSnow = (x: number, radius: number, toBackLayer: boolean) => {
      const field = toBackLayer ? backDrift : frontDrift;
      const centerBin = Math.round(clamp(x / BIN_PX, 0, cols - 1));
      const sigmaBins = (toBackLayer ? 9.5 : 7.5) + radius * 1.1;
      const span = Math.ceil(sigmaBins * 2.6);
      const amount = (1.55 + radius * 1.05) * (toBackLayer ? 0.85 : 1);
      const invTwoSigmaSq = 1 / (2 * sigmaBins * sigmaBins);

      const start = Math.max(0, centerBin - span);
      const end = Math.min(cols - 1, centerBin + span);

      for (let i = start; i <= end; i++) {
        const d = i - centerBin;
        const cap = localMaxCap(i * BIN_PX) * (toBackLayer ? 1.16 : 1);
        const current = field[i];
        if (current >= cap) continue;
        // Soft saturation so mounds visibly form within seconds, then plateau gracefully near cap
        const roomFactor = Math.max(0.06, (1 - current / cap) ** 1.15);
        const delta = amount * Math.exp(-d * d * invTwoSigmaSq) * roomFactor;
        field[i] = Math.min(cap, current + delta);
      }
    };

    const relaxField = (field: Float32Array, dtSec: number) => {
      const blend = Math.min(0.28, dtSec * 3.2);
      const maxSlope = 0.62;
      for (let i = 0; i < cols; i++) {
        const cur = field[i];
        const left = i > 0 ? field[i - 1] : cur;
        const right = i < cols - 1 ? field[i + 1] : cur;
        let next = cur;

        // Slump steep ridges beyond natural angle of repose
        if (cur - left > maxSlope) next -= (cur - left - maxSlope) * 0.25;
        if (cur - right > maxSlope) next -= (cur - right - maxSlope) * 0.25;
        if (left - cur > maxSlope) next += (left - cur - maxSlope) * 0.25;
        if (right - cur > maxSlope) next += (right - cur - maxSlope) * 0.25;

        // Whisper-light Laplacian diffusion for silky wind-sculpted curves
        const avg = (left + cur * 2 + right) * 0.25;
        scratchDrift[i] = next + (avg - next) * blend;
      }
      field.set(scratchDrift);
    };

    const sampleWindAt = (x: number, y: number): { fx: number; fy: number; strength: number } => {
      if (!wind.active) return { fx: 0, fy: 0, strength: 0 };
      const rx = x - wind.x;
      const ry = y - wind.y;
      const distSq = rx * rx + ry * ry;
      if (distSq >= WIND_RADIUS * WIND_RADIUS) return { fx: 0, fy: 0, strength: 0 };

      const dist = Math.sqrt(distSq);
      const norm = 1 - dist / WIND_RADIUS;
      const falloff = norm * norm;
      const invDist = dist > 2 ? 1 / dist : 0;

      const fx =
        wind.vx * 0.42 * falloff + rx * invDist * (18 + Math.min(wind.speed, 1100) * 0.1) * falloff;
      const fy =
        wind.vy * 0.28 * falloff +
        ry * invDist * (12 + Math.min(wind.speed, 1100) * 0.06) * falloff;
      return { fx, fy, strength: falloff * clamp(wind.speed / 450, 0, 1.5) };
    };

    const disturbSnowbankWithCursor = (dtSec: number) => {
      gustKickCooldown = Math.max(0, gustKickCooldown - dtSec);
      if (!wind.active || wind.speed < 140) return;

      const bankH = sampleDriftHeight(frontDrift, wind.x);
      if (bankH < 3) return;
      const distFromSurface = height - bankH - wind.y;
      if (distFromSurface > 72 || distFromSurface < -42) return;

      const centerBin = Math.round(clamp(wind.x / BIN_PX, 0, cols - 1));
      const radiusBins = 9;
      const carve = clamp(wind.speed / 1200, 0.15, 0.9) * dtSec * 8.5;
      const start = Math.max(0, centerBin - radiusBins);
      const end = Math.min(cols - 1, centerBin + radiusBins);

      let displaced = 0;
      for (let i = start; i <= end; i++) {
        const d = (i - centerBin) / radiusBins;
        const w = Math.max(0, 1 - d * d);
        const take = Math.min(frontDrift[i] * 0.5, carve * w);
        frontDrift[i] -= take;
        displaced += take;
      }

      if (displaced > 0.15 && gustKickCooldown <= 0 && flakes.length < getTargetFlakeCount() + 45) {
        gustKickCooldown = 0.045;
        const count = Math.min(4, Math.max(1, Math.round(displaced * 1.6)));
        for (let k = 0; k < count; k++) {
          const sx = clamp(wind.x + rand(-28, 28), 0, width);
          const sy = height - sampleDriftHeight(frontDrift, sx) - rand(1, 5);
          const depth = rand(0.35, 0.95);
          flakes.push({
            x: sx,
            y: sy,
            vx: wind.vx * rand(0.22, 0.42) + rand(-30, 30),
            vy: -rand(42, 115) + Math.min(0, wind.vy * 0.15),
            radius: 1.0 + depth * 2.1,
            depth,
            alpha: 0.34 + depth * 0.4,
            swayPhase: rand(0, Math.PI * 2),
            swayFreq: rand(1.1, 2.2),
            swayAmp: rand(12, 24),
            spin: rand(0, Math.PI * 2),
            spinVel: rand(-2, 2),
            crystalline: false,
            lofted: true,
          });
        }
      }
    };

    const drawDriftLayer = (
      field: Float32Array,
      fillTop: string,
      fillBottom: string,
      ridgeStroke: string,
      ridgeWidth: number,
    ) => {
      let maxH = 0;
      for (let i = 0; i < cols; i++) {
        if (field[i] > maxH) maxH = field[i];
      }
      if (maxH < 0.35) return;

      // Build smooth quadratic spline through heightfield midpoints
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height - field[0]);

      for (let i = 0; i < cols - 1; i++) {
        const x0 = i * BIN_PX;
        const y0 = height - field[i];
        const x1 = (i + 1) * BIN_PX;
        const y1 = height - field[i + 1];
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        ctx.quadraticCurveTo(x0, y0, mx, my);
      }

      const lastX = (cols - 1) * BIN_PX;
      ctx.lineTo(Math.max(width, lastX), height - field[cols - 1]);
      ctx.lineTo(Math.max(width, lastX), height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, height - maxH - 2, 0, height);
      grad.addColorStop(0, fillTop);
      grad.addColorStop(1, fillBottom);
      ctx.fillStyle = grad;
      ctx.fill();

      // Delicate upper snow-crest contour hairline so the drift silhouette reads crisply on both white & dark canvases
      ctx.beginPath();
      ctx.moveTo(0, height - field[0]);
      for (let i = 0; i < cols - 1; i++) {
        const x0 = i * BIN_PX;
        const y0 = height - field[i];
        const x1 = (i + 1) * BIN_PX;
        const y1 = height - field[i + 1];
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        ctx.quadraticCurveTo(x0, y0, mx, my);
      }
      ctx.lineTo(Math.max(width, lastX), height - field[cols - 1]);
      ctx.strokeStyle = ridgeStroke;
      ctx.lineWidth = ridgeWidth;
      ctx.stroke();
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const isDark = darkRef.current;

      // 1. Back snowbank ridge (softer depth plane)
      drawDriftLayer(
        backDrift,
        isDark ? "rgba(220, 230, 242, 0.12)" : "rgba(208, 218, 230, 0.36)",
        isDark ? "rgba(220, 230, 242, 0.18)" : "rgba(224, 231, 240, 0.54)",
        isDark ? "rgba(238, 244, 252, 0.18)" : "rgba(148, 163, 184, 0.24)",
        0.8,
      );

      // 2. Falling & swirling snowflakes
      const halfCol = 360;
      const centerX = width * 0.5;

      for (const f of flakes) {
        // Gently feather flake contrast across the central reading column on wide viewports
        let centerSoften = 1;
        if (width >= 1024) {
          const dx = Math.abs(f.x - centerX);
          if (dx < halfCol) {
            centerSoften = 0.62 + 0.38 * (dx / halfCol);
          }
        }
        const a = f.alpha * centerSoften;
        if (a <= 0.01) continue;

        if (f.crystalline) {
          const crystalStroke = isDark
            ? `rgba(244, 248, 255, ${(a * 0.52).toFixed(3)})`
            : `rgba(142, 158, 180, ${(a * 0.56).toFixed(3)})`;
          drawCrystallineGlint(ctx, f.x, f.y, f.radius * 1.65, f.spin, crystalStroke);
        }

        if (f.radius >= 1.9) {
          const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * 1.55);
          if (isDark) {
            grad.addColorStop(0, `rgba(246, 250, 255, ${(a * 0.92).toFixed(3)})`);
            grad.addColorStop(0.52, `rgba(232, 240, 250, ${(a * 0.42).toFixed(3)})`);
            grad.addColorStop(1, "rgba(232, 240, 250, 0)");
          } else {
            // Cool frosted silver-ice halo with bright crystal center — reads as crisp snow on pure white paper
            grad.addColorStop(0, `rgba(176, 190, 208, ${(a * 0.88).toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(148, 163, 184, ${(a * 0.44).toFixed(3)})`);
            grad.addColorStop(1, "rgba(148, 163, 184, 0)");
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius * 1.55, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = isDark
            ? `rgba(240, 246, 255, ${(a * 0.86).toFixed(3)})`
            : `rgba(148, 163, 184, ${(a * 0.76).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Front accumulated snowdrift along the bottom viewport edge
      drawDriftLayer(
        frontDrift,
        isDark ? "rgba(236, 242, 250, 0.22)" : "rgba(218, 226, 236, 0.68)",
        isDark ? "rgba(228, 236, 246, 0.34)" : "rgba(234, 240, 247, 0.92)",
        isDark ? "rgba(255, 255, 255, 0.44)" : "rgba(148, 163, 184, 0.40)",
        1,
      );
    };

    redrawRef.current = render;

    const stepSimulation = (dtSec: number) => {
      elapsedSec += dtSec;

      const decay = Math.exp(-dtSec * 7.5);
      wind.vx *= decay;
      wind.vy *= decay;
      wind.speed = Math.hypot(wind.vx, wind.vy);
      if (wind.active && performance.now() - wind.lastMoveTs > 900 && wind.speed < 2) {
        wind.vx = 0;
        wind.vy = 0;
        wind.speed = 0;
      }

      const isActive = enabledRef.current;

      // Gentle ambient winter breeze that drifts lazily over time
      const ambientWindX = Math.sin(elapsedSec * 0.22) * 8 + Math.sin(elapsedSec * 0.61) * 3.5;

      // Smoothly spawn new flakes up to target density while active
      if (isActive) {
        const target = getTargetFlakeCount();
        if (flakes.length < target) {
          spawnAccumulator += dtSec * Math.max(12, target * 0.38);
          while (spawnAccumulator >= 1 && flakes.length < target) {
            flakes.push(createFlake(width, height, true));
            spawnAccumulator -= 1;
          }
        }
      } else {
        // When toggled off dynamically, gently melt the accumulated snowbank down
        const melt = dtSec * 22;
        for (let i = 0; i < cols; i++) {
          frontDrift[i] = Math.max(0, frontDrift[i] - melt);
          backDrift[i] = Math.max(0, backDrift[i] - melt);
        }
      }

      const surviving: SnowFlake[] = [];
      for (const f of flakes) {
        f.swayPhase += dtSec * f.swayFreq;
        f.spin += f.spinVel * dtSec;

        const w = sampleWindAt(f.x, f.y);
        const swayVx = Math.cos(f.swayPhase) * f.swayAmp;
        const targetVx = ambientWindX * (0.45 + f.depth * 0.65) + swayVx + w.fx;
        const targetVy = 17 + f.depth * 36 + w.fy;

        const accel = f.lofted ? 2.4 : 3.2;
        f.vx += (targetVx - f.vx) * Math.min(1, accel * dtSec);
        f.vy += (targetVy - f.vy) * Math.min(1, (f.lofted ? 2.0 : 3.6) * dtSec);

        f.x += f.vx * dtSec;
        f.y += f.vy * dtSec;

        if (f.lofted && f.vy > 8) {
          f.lofted = false;
        }

        // Seamless horizontal wrapping
        if (f.x < -30) f.x = width + 28;
        else if (f.x > width + 30) f.x = -28;

        // Check landing on bottom snowbank (only when descending)
        const landingField = f.depth < 0.34 ? backDrift : frontDrift;
        const groundY = height - sampleDriftHeight(landingField, f.x);

        if (f.y >= groundY && f.vy > 0) {
          if (isActive) {
            depositSnow(f.x, f.radius, f.depth < 0.34);
          }
          // Recycle cleanly back to top sky while active; otherwise let it vanish
          if (isActive && surviving.length < getTargetFlakeCount()) {
            surviving.push(createFlake(width, height, true));
          }
          continue;
        }

        if (f.y < -height * 0.3) {
          if (isActive) surviving.push(createFlake(width, height, true));
          continue;
        }

        surviving.push(f);
      }

      flakes = surviving;

      if (isActive) {
        disturbSnowbankWithCursor(dtSec);
        // If maxAccumulation was lowered dynamically, gently settle snow above the new cap
        const settle = dtSec * 10;
        for (let i = 0; i < cols; i++) {
          const cap = localMaxCap(i * BIN_PX);
          if (frontDrift[i] > cap) frontDrift[i] = Math.max(cap, frontDrift[i] - settle);
          const backCap = cap * 1.16;
          if (backDrift[i] > backCap) backDrift[i] = Math.max(backCap, backDrift[i] - settle);
        }
      }
      relaxField(frontDrift, dtSec);
      relaxField(backDrift, dtSec);

      // Once disabled and fully melted + cleared, stop the animation loop and unmount cleanly
      if (!isActive && flakes.length === 0) {
        let remainingSnow = 0;
        for (let i = 0; i < cols; i++) {
          remainingSnow += frontDrift[i] + backDrift[i];
        }
        if (remainingSnow < 0.5) {
          stopLoop();
          render();
          setMountedCanvas(false);
        }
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
      resize(false);
      flakes = [];
      frontDrift.fill(0);
      backDrift.fill(0);

      if (reducedMotionQuery.matches) {
        // Calm static winter scene for users who prefer reduced motion
        const staticCount = Math.round(getTargetFlakeCount() * 0.55);
        for (let i = 0; i < staticCount; i++) {
          flakes.push(createFlake(width, height, false));
        }
        for (let i = 0; i < cols; i++) {
          const x = i * BIN_PX;
          const t = x / Math.max(1, width);
          const cap = localMaxCap(x);
          frontDrift[i] = cap * (0.34 + 0.14 * Math.sin(t * Math.PI * 3.2 + 0.6));
          backDrift[i] = cap * (0.42 + 0.12 * Math.cos(t * Math.PI * 2.4 + 1.1));
        }
        render();
        return;
      }

      // Start with a light dusting of snowflakes already descending in the upper sky,
      // while the bottom snowbank begins cleanly at 0 and accumulates organically as flakes land.
      const initialCount = Math.round(getTargetFlakeCount() * 0.45);
      for (let i = 0; i < initialCount; i++) {
        const f = createFlake(width, height, false);
        f.y = rand(-height * 0.15, height * 0.72);
        flakes.push(f);
      }
      render();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (reducedMotionQuery.matches) return;
      const now = performance.now();
      const nx = event.clientX;
      const ny = event.clientY;

      if (wind.active) {
        const dt = Math.max(0.008, Math.min(0.1, (now - wind.lastMoveTs) / 1000));
        const rawVx = (nx - wind.x) / dt;
        const rawVy = (ny - wind.y) / dt;
        const maxSpeed = 1400;
        const rawSpeed = Math.hypot(rawVx, rawVy);
        const clampScale = rawSpeed > maxSpeed ? maxSpeed / rawSpeed : 1;
        wind.vx = wind.vx * 0.45 + rawVx * clampScale * 0.55;
        wind.vy = wind.vy * 0.45 + rawVy * clampScale * 0.55;
        wind.speed = Math.hypot(wind.vx, wind.vy);
      }

      wind.active = true;
      wind.x = nx;
      wind.y = ny;
      wind.lastMoveTs = now;
    };

    const handlePointerLeave = () => {
      wind.active = false;
    };

    let resizeTimer = 0;
    const handleResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize(true);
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
      data-snowfall-active={runtimeEnabled}
      className="pointer-events-none fixed inset-0 -z-10 select-none"
    />
  );
}
