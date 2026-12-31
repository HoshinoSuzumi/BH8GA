"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import { usePathname } from "@/navigation";

type Zone = "top-left" | "mid-left" | "bottom-left" | "top-right" | "mid-right" | "bottom-right";

type LeafSpecies = "maple" | "ginkgo";

type BranchNode = {
  parentIndex: number;
  restX: number;
  restY: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
  segLen: number;
  curveBulge: number; // perpendicular midpoint bulge for smooth quadratic arc
  depth: number;
  distFromRoot: number;
  progress: number; // 0 -> 1 smooth continuous tip growth
};

type AttachedLeaf = {
  nodeIndex: number;
  baseAngle: number;
  angleOffset: number;
  angularVel: number;
  size: number;
  progress: number; // 0 -> 1 smooth unfurling
  tiltFrom: number;
  depth: number;
  stress: number;
  detachThreshold: number;
};

type FallingLeaf = {
  species: LeafSpecies;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  size: number;
  depth: number;
  age: number;
  maxAge: number;
  swayPhase: number;
  swayFreq: number;
  swayAmp: number;
  tumblePhase: number;
  tumbleSpeed: number;
  baseAlpha: number;
};

type Tip = {
  nodeIndex: number;
  angle: number;
  curvature: number;
  depth: number;
  stepsUntilFork: number;
  lifeSteps: number;
  segLen: number;
  nextForkSign: -1 | 1;
};

type Colony = {
  zone: Zone;
  species: LeafSpecies;
  nodes: BranchNode[];
  leaves: AttachedLeaf[];
  tips: Tip[];
  maxNodes: number;
  maxLeaves: number;
  hadLeaves: boolean;
  detachedCount: number;
  stripped: boolean;
  startDelay: number;
  done: boolean;
  restAge: number;
  restDuration: number;
  fadeDuration: number;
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

const ALL_ZONES: readonly Zone[] = [
  "top-left",
  "mid-left",
  "bottom-left",
  "top-right",
  "mid-right",
  "bottom-right",
];

const MAX_DEPTH = 5;
const WIND_RADIUS = 360;
const MAX_FALLING_LEAVES = 48;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function spawnInZone(
  zone: Zone,
  width: number,
  height: number,
  marginWidth: number,
): { x: number; y: number; angle: number } {
  const pad = 2;
  const sideSpan = Math.max(90, Math.min(marginWidth * 0.88, width * 0.35));

  switch (zone) {
    case "top-left": {
      if (Math.random() < 0.52) {
        return {
          x: rand(sideSpan * 0.08, sideSpan * 0.88),
          y: -pad,
          angle: rand(Math.PI * 0.32, Math.PI * 0.62),
        };
      }
      return {
        x: -pad,
        y: rand(height * 0.04, height * 0.3),
        angle: rand(0.06, 0.52),
      };
    }
    case "mid-left": {
      return {
        x: -pad,
        y: rand(height * 0.3, height * 0.7),
        angle: rand(-0.44, 0.44),
      };
    }
    case "bottom-left": {
      if (Math.random() < 0.52) {
        return {
          x: rand(sideSpan * 0.08, sideSpan * 0.88),
          y: height + pad,
          angle: rand(-Math.PI * 0.62, -Math.PI * 0.32),
        };
      }
      return {
        x: -pad,
        y: rand(height * 0.7, height * 0.96),
        angle: rand(-0.52, -0.06),
      };
    }
    case "top-right": {
      if (Math.random() < 0.52) {
        return {
          x: width - rand(sideSpan * 0.08, sideSpan * 0.88),
          y: -pad,
          angle: rand(Math.PI * 0.38, Math.PI * 0.68),
        };
      }
      return {
        x: width + pad,
        y: rand(height * 0.04, height * 0.3),
        angle: rand(Math.PI - 0.52, Math.PI - 0.06),
      };
    }
    case "mid-right": {
      return {
        x: width + pad,
        y: rand(height * 0.3, height * 0.7),
        angle: rand(Math.PI - 0.44, Math.PI + 0.44),
      };
    }
    case "bottom-right": {
      if (Math.random() < 0.52) {
        return {
          x: width - rand(sideSpan * 0.08, sideSpan * 0.88),
          y: height + pad,
          angle: rand(-Math.PI * 0.68, -Math.PI * 0.38),
        };
      }
      return {
        x: width + pad,
        y: rand(height * 0.7, height * 0.96),
        angle: rand(Math.PI + 0.06, Math.PI + 0.52),
      };
    }
  }
}

function appendChildNode(
  colony: Colony,
  parentIndex: number,
  angle: number,
  curvature: number,
  baseSegLen: number,
  depth: number,
): number {
  const parent = colony.nodes[parentIndex];
  const len = baseSegLen * rand(0.86, 1.14);
  const endAngle = angle + curvature;
  const restX = parent.restX + Math.cos(endAngle) * len;
  const restY = parent.restY + Math.sin(endAngle) * len;

  // Store subtle signed perpendicular bulge so the curve bends naturally as parent/child sway
  const curveBulge = -Math.sin(curvature * 0.5) * len * 0.55;

  const node: BranchNode = {
    parentIndex,
    restX,
    restY,
    dx: parent.dx,
    dy: parent.dy,
    vx: parent.vx * 0.8,
    vy: parent.vy * 0.8,
    x: restX + parent.dx,
    y: restY + parent.dy,
    segLen: len,
    curveBulge,
    depth,
    distFromRoot: parent.distFromRoot + len,
    progress: 0,
  };

  colony.nodes.push(node);
  return colony.nodes.length - 1;
}

function createColony(
  zone: Zone,
  species: LeafSpecies,
  width: number,
  height: number,
  marginWidth: number,
  isCompact: boolean,
  startDelay = 0,
): Colony {
  const spawn = spawnInZone(zone, width, height, marginWidth);
  const scale = isCompact ? 0.78 : Math.min(1.5, Math.max(0.95, marginWidth / 380));
  const baseSegLen = rand(10.5, 13.5) * scale;
  const maxNodes = isCompact
    ? Math.round(rand(52, 82))
    : Math.round(rand(135, 205) * Math.min(scale, 1.3));
  const maxLeaves = isCompact ? Math.round(rand(2, 4)) : Math.round(rand(3, 6));

  const rootNode: BranchNode = {
    parentIndex: -1,
    restX: spawn.x,
    restY: spawn.y,
    dx: 0,
    dy: 0,
    vx: 0,
    vy: 0,
    x: spawn.x,
    y: spawn.y,
    segLen: 0,
    curveBulge: 0,
    depth: 0,
    distFromRoot: 0,
    progress: 1,
  };

  const colony: Colony = {
    zone,
    species,
    nodes: [rootNode],
    leaves: [],
    tips: [],
    maxNodes,
    maxLeaves,
    hadLeaves: false,
    detachedCount: 0,
    stripped: false,
    startDelay,
    done: false,
    restAge: 0,
    restDuration: rand(26, 42),
    fadeDuration: rand(10, 14),
  };

  const initCurvature = rand(-0.08, 0.08);
  const firstChildIndex = appendChildNode(colony, 0, spawn.angle, initCurvature, baseSegLen, 0);

  colony.tips.push({
    nodeIndex: firstChildIndex,
    angle: spawn.angle,
    curvature: initCurvature,
    depth: 0,
    stepsUntilFork: Math.round(rand(4, 7)),
    lifeSteps: Math.round(rand(22, 34)),
    segLen: baseSegLen,
    nextForkSign: Math.random() < 0.5 ? -1 : 1,
  });

  return colony;
}

function trySproutLeaf(
  colony: Colony,
  nodeIndex: number,
  twigAngle: number,
  depth: number,
  isTerminal: boolean,
) {
  if (
    depth < 2 ||
    colony.stripped ||
    colony.leaves.length + colony.detachedCount >= colony.maxLeaves
  ) {
    return;
  }

  const host = colony.nodes[nodeIndex];
  const minDistSq = 58 * 58;
  for (let i = colony.leaves.length - 1; i >= 0; i--) {
    const otherHost = colony.nodes[colony.leaves[i].nodeIndex];
    const dx = otherHost.restX - host.restX;
    const dy = otherHost.restY - host.restY;
    if (dx * dx + dy * dy < minDistSq) return;
  }

  const sideSign = Math.random() < 0.5 ? -1 : 1;
  const angleOffset = isTerminal ? rand(-0.35, 0.35) : sideSign * rand(0.42, 0.92);
  const baseSize = colony.species === "maple" ? rand(16.5, 24.5) : rand(16, 23);

  colony.hadLeaves = true;
  colony.leaves.push({
    nodeIndex,
    baseAngle: twigAngle + angleOffset,
    angleOffset: 0,
    angularVel: 0,
    size: baseSize * (depth >= 4 ? 0.88 : 1),
    progress: 0,
    tiltFrom: sideSign * rand(0.18, 0.3),
    depth,
    stress: 0,
    detachThreshold: rand(0.16, 0.36),
  });
}

function sampleWindAt(
  x: number,
  y: number,
  wind: PointerWind,
): { fx: number; fy: number; strength: number } {
  if (!wind.active) return { fx: 0, fy: 0, strength: 0 };

  const rx = x - wind.x;
  const ry = y - wind.y;
  const distSq = rx * rx + ry * ry;
  if (distSq >= WIND_RADIUS * WIND_RADIUS) {
    return { fx: 0, fy: 0, strength: 0 };
  }

  const dist = Math.sqrt(distSq);
  const norm = 1 - dist / WIND_RADIUS;
  const falloff = norm ** 1.55; // smooth broad aerodynamic falloff across expanded radius

  // 1. Directional wake force driven by mouse velocity
  const wakeFx = wind.vx * 1.18 * falloff;
  const wakeFy = wind.vy * 1.18 * falloff;

  // 2. Soft radial air-cushion parting twigs gently away from cursor
  const invDist = dist > 2 ? 1 / dist : 0;
  const cushion = (42 + Math.min(wind.speed, 1400) * 0.28) * falloff;
  const radFx = rx * invDist * cushion;
  const radFy = ry * invDist * cushion;

  const fx = wakeFx + radFx;
  const fy = wakeFy + radFy;
  // Normalized gust strength for leaf rustle & detachment threshold
  const strength = falloff * (wind.speed / 280 + 0.12);
  return { fx, fy, strength };
}

function drawBranchSegment(ctx: CanvasRenderingContext2D, parent: BranchNode, node: BranchNode) {
  const x1 = parent.x;
  const y1 = parent.y;
  const x2 = node.x;
  const y2 = node.y;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const liveLen = Math.hypot(dx, dy);
  if (liveLen < 0.05) return;

  // Compute curved control point perpendicular to live segment vector
  const nx = -dy / liveLen;
  const ny = dx / liveLen;
  const cx = (x1 + x2) * 0.5 + nx * node.curveBulge;
  const cy = (y1 + y2) * 0.5 + ny * node.curveBulge;

  const t = node.progress;
  ctx.beginPath();
  ctx.moveTo(x1, y1);

  if (t >= 0.999) {
    ctx.quadraticCurveTo(cx, cy, x2, y2);
  } else {
    const qx = x1 + (cx - x1) * t;
    const qy = y1 + (cy - y1) * t;
    const rx = cx + (x2 - cx) * t;
    const ry = cy + (y2 - cy) * t;
    const ex = qx + (rx - qx) * t;
    const ey = qy + (ry - qy) * t;
    ctx.quadraticCurveTo(qx, qy, ex, ey);
  }
  ctx.stroke();
}

function drawGinkgoLeaf(
  ctx: CanvasRenderingContext2D,
  s: number,
  strokeStyle: string,
  fillStyle: string,
  veinStyle: string,
) {
  // Slender arched petiole flowing seamlessly into the cuneate base
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(s * 0.21, s * 0.075, s * 0.42, 0);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = Math.max(0.56, s * 0.027);
  ctx.stroke();

  // Wide fan-shaped ginkgo biloba blade: sweeping concave flanks, softly scalloped crest, crisp narrow cleft
  ctx.beginPath();
  ctx.moveTo(s * 0.42, 0);
  ctx.bezierCurveTo(s * 0.54, -s * 0.04, s * 0.63, -s * 0.34, s * 0.72, -s * 0.56);
  ctx.bezierCurveTo(s * 0.78, -s * 0.65, s * 0.89, -s * 0.64, s * 0.94, -s * 0.53);
  ctx.bezierCurveTo(s * 1.0, -s * 0.46, s * 1.05, -s * 0.36, s * 1.02, -s * 0.27);
  ctx.bezierCurveTo(s * 1.06, -s * 0.19, s * 1.05, -s * 0.09, s * 0.99, -s * 0.05);
  ctx.bezierCurveTo(s * 0.94, -s * 0.032, s * 0.86, -s * 0.02, s * 0.77, -s * 0.005);
  ctx.bezierCurveTo(s * 0.86, s * 0.015, s * 0.95, s * 0.032, s * 1.0, s * 0.07);
  ctx.bezierCurveTo(s * 1.07, s * 0.13, s * 1.07, s * 0.24, s * 1.02, s * 0.32);
  ctx.bezierCurveTo(s * 1.03, s * 0.42, s * 0.97, s * 0.53, s * 0.89, s * 0.58);
  ctx.bezierCurveTo(s * 0.82, s * 0.63, s * 0.74, s * 0.6, s * 0.69, s * 0.52);
  ctx.bezierCurveTo(s * 0.61, s * 0.32, s * 0.54, s * 0.045, s * 0.42, 0);
  ctx.closePath();

  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.lineWidth = Math.max(0.55, s * 0.024);
  ctx.strokeStyle = strokeStyle;
  ctx.stroke();

  // Whisper-delicate radiating fan veins
  ctx.beginPath();
  for (const [ex, ey, cx, cy] of [
    [0.83, -0.45, 0.65, -0.19],
    [0.95, -0.23, 0.71, -0.1],
    [0.95, 0.24, 0.71, 0.11],
    [0.82, 0.44, 0.64, 0.19],
  ]) {
    ctx.moveTo(s * 0.45, 0);
    ctx.quadraticCurveTo(s * cx, s * cy, s * ex, s * ey);
  }
  ctx.strokeStyle = veinStyle;
  ctx.lineWidth = Math.max(0.35, s * 0.013);
  ctx.stroke();
}

function drawMapleLeaf(
  ctx: CanvasRenderingContext2D,
  s: number,
  strokeStyle: string,
  fillStyle: string,
  veinStyle: string,
) {
  // Gently curved slender petiole
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(s * 0.17, s * 0.045, s * 0.34, 0);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = Math.max(0.56, s * 0.027);
  ctx.stroke();

  // 5-lobed palmate maple blade with cordate base, flanking sub-teeth, curved U-sinuses & sharp tips
  ctx.beginPath();
  ctx.moveTo(s * 0.34, 0);
  ctx.quadraticCurveTo(s * 0.24, -s * 0.1, s * 0.2, -s * 0.21);
  ctx.quadraticCurveTo(s * 0.24, -s * 0.23, s * 0.25, -s * 0.28);
  ctx.quadraticCurveTo(s * 0.25, -s * 0.38, s * 0.31, -s * 0.49);
  ctx.quadraticCurveTo(s * 0.39, -s * 0.4, s * 0.46, -s * 0.33);
  ctx.quadraticCurveTo(s * 0.5, -s * 0.47, s * 0.52, -s * 0.58);
  ctx.quadraticCurveTo(s * 0.58, -s * 0.52, s * 0.62, -s * 0.5);
  ctx.quadraticCurveTo(s * 0.74, -s * 0.62, s * 0.89, -s * 0.69);
  ctx.quadraticCurveTo(s * 0.81, -s * 0.51, s * 0.77, -s * 0.42);
  ctx.quadraticCurveTo(s * 0.83, -s * 0.41, s * 0.88, -s * 0.4);
  ctx.bezierCurveTo(s * 0.75, -s * 0.3, s * 0.67, -s * 0.22, s * 0.63, -s * 0.16);
  ctx.quadraticCurveTo(s * 0.78, -s * 0.26, s * 0.91, -s * 0.28);
  ctx.quadraticCurveTo(s * 0.87, -s * 0.2, s * 0.87, -s * 0.14);
  ctx.quadraticCurveTo(s * 1.02, -s * 0.08, s * 1.18, 0);
  ctx.quadraticCurveTo(s * 1.02, s * 0.08, s * 0.87, s * 0.14);
  ctx.quadraticCurveTo(s * 0.87, s * 0.2, s * 0.91, s * 0.28);
  ctx.quadraticCurveTo(s * 0.78, s * 0.26, s * 0.63, s * 0.16);
  ctx.bezierCurveTo(s * 0.67, s * 0.22, s * 0.75, s * 0.3, s * 0.88, s * 0.4);
  ctx.quadraticCurveTo(s * 0.83, s * 0.41, s * 0.77, s * 0.42);
  ctx.quadraticCurveTo(s * 0.81, s * 0.51, s * 0.89, s * 0.69);
  ctx.quadraticCurveTo(s * 0.74, s * 0.62, s * 0.62, s * 0.5);
  ctx.quadraticCurveTo(s * 0.58, s * 0.52, s * 0.52, s * 0.58);
  ctx.quadraticCurveTo(s * 0.5, s * 0.47, s * 0.46, s * 0.33);
  ctx.quadraticCurveTo(s * 0.39, s * 0.4, s * 0.31, s * 0.49);
  ctx.quadraticCurveTo(s * 0.25, s * 0.38, s * 0.25, s * 0.28);
  ctx.quadraticCurveTo(s * 0.24, s * 0.23, s * 0.2, s * 0.21);
  ctx.quadraticCurveTo(s * 0.24, s * 0.1, s * 0.34, 0);
  ctx.closePath();

  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.lineWidth = Math.max(0.55, s * 0.024);
  ctx.strokeStyle = strokeStyle;
  ctx.stroke();

  // 5-ray palmate primary veins centered cleanly inside each lobe
  ctx.beginPath();
  for (const [ex, ey] of [
    [1.0, 0],
    [0.77, -0.56],
    [0.77, 0.56],
    [0.32, -0.37],
    [0.32, 0.37],
  ]) {
    ctx.moveTo(s * 0.36, 0);
    ctx.lineTo(s * ex, s * ey);
  }
  ctx.strokeStyle = veinStyle;
  ctx.lineWidth = Math.max(0.35, s * 0.013);
  ctx.stroke();
}

export function OrganicBackdrop() {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const darkRef = useRef(false);
  const redrawRef = useRef<(() => void) | null>(null);

  const isDashboard = pathname.startsWith("/dashboard");

  useEffect(() => {
    darkRef.current = resolvedTheme === "dark";
    redrawRef.current?.();
  }, [resolvedTheme]);

  useEffect(() => {
    if (isDashboard) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    darkRef.current = document.documentElement.classList.contains("dark");

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let colonies: Colony[] = [];
    let fallingLeaves: FallingLeaf[] = [];
    let rafId = 0;
    let lastTs = 0;
    let elapsedSec = 0;
    let spawnCooldown = 0;

    const wind: PointerWind = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      speed: 0,
      lastMoveTs: 0,
    };

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const getMarginWidth = () => Math.max(140, (width - 704) / 2);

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

    const pickBalancedSpecies = (): LeafSpecies => {
      let mapleCount = 0;
      let ginkgoCount = 0;
      for (const c of colonies) {
        const dying = c.stripped || (c.done && c.restAge > c.restDuration + c.fadeDuration * 0.4);
        if (dying) continue;
        if (c.species === "maple") mapleCount++;
        else ginkgoCount++;
      }
      if (mapleCount < ginkgoCount) return "maple";
      if (ginkgoCount < mapleCount) return "ginkgo";
      return Math.random() < 0.5 ? "maple" : "ginkgo";
    };

    const pickQuietestZone = (): Zone => {
      const counts = new Map<Zone, number>();
      for (const z of ALL_ZONES) counts.set(z, 0);
      for (const c of colonies) {
        const dying = c.stripped || (c.done && c.restAge > c.restDuration + c.fadeDuration * 0.4);
        if (!dying) {
          counts.set(c.zone, (counts.get(c.zone) ?? 0) + 1);
        }
      }
      let minCount = Infinity;
      let candidates: Zone[] = [];
      for (const [zone, count] of counts.entries()) {
        if (count < minCount) {
          minCount = count;
          candidates = [zone];
        } else if (count === minCount) {
          candidates.push(zone);
        }
      }
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    const advanceTip = (colony: Colony, tip: Tip, nextTips: Tip[], dtSec: number) => {
      const node = colony.nodes[tip.nodeIndex];
      if (!node) return;

      const speed = 1.65 + (MAX_DEPTH - tip.depth) * 0.14;
      node.progress = Math.min(1, node.progress + dtSec * speed);

      if (node.progress < 1) {
        nextTips.push(tip);
        return;
      }

      const endX = node.restX;
      const endY = node.restY;
      const endAngle = tip.angle + tip.curvature;
      const outPad = 40;
      const insideViewport = endX >= 0 && endX <= width && endY >= 0 && endY <= height;

      if (
        endX < -outPad ||
        endX > width + outPad ||
        endY < -outPad ||
        endY > height + outPad ||
        colony.nodes.length >= colony.maxNodes
      ) {
        if (insideViewport && tip.depth >= 2 && Math.random() < 0.45) {
          trySproutLeaf(colony, tip.nodeIndex, endAngle, tip.depth, true);
        }
        return;
      }

      const lifeSteps = tip.lifeSteps - 1;
      const stepsUntilFork = tip.stepsUntilFork - 1;

      if (lifeSteps <= 0) {
        if (insideViewport && tip.depth >= 2 && Math.random() < 0.5) {
          trySproutLeaf(colony, tip.nodeIndex, endAngle, tip.depth, true);
        }
        return;
      }

      // Sparse, poetic leaf placement on secondary & terminal twigs
      if (insideViewport && tip.depth >= 2) {
        const leafChance = tip.depth === 2 ? 0.045 : tip.depth === 3 ? 0.08 : 0.12;
        if (Math.random() < leafChance) {
          trySproutLeaf(colony, tip.nodeIndex, endAngle, tip.depth, false);
        }
      }

      const canFork = tip.depth < MAX_DEPTH && colony.nodes.length + 2 <= colony.maxNodes;

      if (canFork && stepsUntilFork <= 0) {
        const nextDepth = tip.depth + 1;
        const forkSign = tip.nextForkSign;
        const flippedSign: -1 | 1 = forkSign === 1 ? -1 : 1;

        if (lifeSteps > 5 && Math.random() < 0.58) {
          const mainAngle = endAngle - forkSign * rand(0.06, 0.15);
          const mainCurv = Math.max(
            -0.14,
            Math.min(0.14, tip.curvature * 0.55 + rand(-0.06, 0.06)),
          );
          const mainSegLen = tip.segLen * 0.985;
          const mainIdx = appendChildNode(
            colony,
            tip.nodeIndex,
            mainAngle,
            mainCurv,
            mainSegLen,
            tip.depth,
          );
          nextTips.push({
            nodeIndex: mainIdx,
            angle: mainAngle,
            curvature: mainCurv,
            depth: tip.depth,
            stepsUntilFork: Math.round(rand(5, 9)),
            lifeSteps,
            segLen: mainSegLen,
            nextForkSign: flippedSign,
          });

          const branchAngle = endAngle + forkSign * rand(0.36, 0.68);
          const branchCurv = forkSign * rand(0.015, 0.07) + rand(-0.04, 0.04);
          const branchSegLen = tip.segLen * rand(0.88, 0.96);
          const branchIdx = appendChildNode(
            colony,
            tip.nodeIndex,
            branchAngle,
            branchCurv,
            branchSegLen,
            nextDepth,
          );
          nextTips.push({
            nodeIndex: branchIdx,
            angle: branchAngle,
            curvature: branchCurv,
            depth: nextDepth,
            stepsUntilFork: Math.round(rand(4, 8)),
            lifeSteps: Math.max(4, Math.round(lifeSteps * rand(0.58, 0.84))),
            segLen: branchSegLen,
            nextForkSign: flippedSign,
          });
          return;
        }

        const leftAngle = endAngle - rand(0.24, 0.46);
        const leftCurv = rand(-0.09, 0.04);
        const leftLen = tip.segLen * rand(0.88, 0.96);
        const childLife = Math.max(4, Math.round(lifeSteps * rand(0.65, 0.9)));
        const leftIdx = appendChildNode(
          colony,
          tip.nodeIndex,
          leftAngle,
          leftCurv,
          leftLen,
          nextDepth,
        );
        nextTips.push({
          nodeIndex: leftIdx,
          angle: leftAngle,
          curvature: leftCurv,
          depth: nextDepth,
          stepsUntilFork: Math.round(rand(5, 9)),
          lifeSteps: childLife,
          segLen: leftLen,
          nextForkSign: 1,
        });

        if (colony.nodes.length < colony.maxNodes) {
          const rightAngle = endAngle + rand(0.24, 0.46);
          const rightCurv = rand(-0.04, 0.09);
          const rightLen = tip.segLen * rand(0.88, 0.96);
          const rightIdx = appendChildNode(
            colony,
            tip.nodeIndex,
            rightAngle,
            rightCurv,
            rightLen,
            nextDepth,
          );
          nextTips.push({
            nodeIndex: rightIdx,
            angle: rightAngle,
            curvature: rightCurv,
            depth: nextDepth,
            stepsUntilFork: Math.round(rand(5, 9)),
            lifeSteps: Math.max(4, Math.round(childLife * rand(0.8, 1.05))),
            segLen: rightLen,
            nextForkSign: -1,
          });
        }
        return;
      }

      const nextCurvature = Math.max(
        -0.15,
        Math.min(0.15, tip.curvature * 0.72 + rand(-0.065, 0.065)),
      );
      const nextLen = tip.segLen * 0.99;
      const nextIdx = appendChildNode(
        colony,
        tip.nodeIndex,
        endAngle,
        nextCurvature,
        nextLen,
        tip.depth,
      );
      nextTips.push({
        nodeIndex: nextIdx,
        angle: endAngle,
        curvature: nextCurvature,
        depth: tip.depth,
        stepsUntilFork,
        lifeSteps,
        segLen: nextLen,
        nextForkSign: tip.nextForkSign,
      });
    };

    const updateColonyPhysics = (colony: Colony, dtSec: number) => {
      const nodes = colony.nodes;
      if (nodes.length <= 1) return;

      // Forward topological pass: parent sways smoothly carry children, wind flexes outer twigs naturally
      for (let i = 1; i < nodes.length; i++) {
        const node = nodes[i];
        const parent = nodes[node.parentIndex];

        // Flexibility scales smoothly from 0 at root to 1 on outer twigs
        const flex = Math.min(1, node.distFromRoot / 95);

        // Whisper-gentle ambient breathing breeze so twigs feel organically alive
        const breezePhase = elapsedSec * 0.85 + node.restX * 0.008 + node.restY * 0.006;
        const ambientFx = Math.sin(breezePhase) * 2.6 * flex;
        const ambientFy = Math.cos(breezePhase * 0.7) * 1.6 * flex;

        // Local mouse wind field at live node coordinates
        const w = sampleWindAt(node.x, node.y, wind);
        const windGain = (0.65 + node.depth * 0.28) * flex;

        // Coupled spring-damper: supple elastic sway with 1–2 silky natural rebounds
        const kParent = 46;
        const kRest = 8.5 + (MAX_DEPTH - node.depth) * 2.1;
        const damping = 3.7;

        const ax =
          w.fx * windGain +
          ambientFx +
          (parent.dx - node.dx) * kParent -
          node.dx * kRest -
          node.vx * damping;
        const ay =
          w.fy * windGain +
          ambientFy +
          (parent.dy - node.dy) * kParent -
          node.dy * kRest -
          node.vy * damping;

        node.vx += ax * dtSec;
        node.vy += ay * dtSec;
        node.dx += node.vx * dtSec;
        node.dy += node.vy * dtSec;

        // Gently bound relative joint stretch so twigs bend cleanly without distorting length
        const relDx = node.dx - parent.dx;
        const relDy = node.dy - parent.dy;
        const maxRel = Math.max(5.5, node.segLen * 0.62);
        const relSq = relDx * relDx + relDy * relDy;
        if (relSq > maxRel * maxRel) {
          const scale = maxRel / Math.sqrt(relSq);
          node.dx = parent.dx + relDx * scale;
          node.dy = parent.dy + relDy * scale;
          node.vx *= 0.86;
          node.vy *= 0.86;
        }

        // Clamp total displacement smoothly
        const maxTotal = 88 * flex;
        const dispSq = node.dx * node.dx + node.dy * node.dy;
        if (dispSq > maxTotal * maxTotal && maxTotal > 0.1) {
          const scale = maxTotal / Math.sqrt(dispSq);
          node.dx *= scale;
          node.dy *= scale;
        }

        node.x = node.restX + node.dx;
        node.y = node.restY + node.dy;
      }

      // Subtle backward elastic tug so pushing an outer tip smoothly bends the stem behind it
      for (let i = nodes.length - 1; i >= 2; i--) {
        const node = nodes[i];
        const parent = nodes[node.parentIndex];
        if (parent.parentIndex === -1) continue;
        parent.vx += (node.dx - parent.dx) * 14 * dtSec;
        parent.vy += (node.dy - parent.dy) * 14 * dtSec;
      }

      // Update attached leaves: spring flutter + wind stress accumulation + detachment
      const isDark = darkRef.current;
      const depthAlphas = isDark
        ? [0.18, 0.145, 0.115, 0.09, 0.07, 0.055]
        : [0.165, 0.132, 0.105, 0.082, 0.064, 0.05];

      let colonyLifeAlpha = 1;
      if (colony.done && colony.restAge > colony.restDuration) {
        const p = Math.min(1, (colony.restAge - colony.restDuration) / colony.fadeDuration);
        colonyLifeAlpha = (1 - p) * (1 - p);
      }

      const remainingLeaves: AttachedLeaf[] = [];

      for (const leaf of colony.leaves) {
        if (leaf.progress < 1) {
          leaf.progress = Math.min(1, leaf.progress + dtSec * 0.55);
        }

        const host = nodes[leaf.nodeIndex];
        const w = sampleWindAt(host.x, host.y, wind);

        // Torque on the leaf petiole from local wind + twig motion
        const leafDirX = Math.cos(leaf.baseAngle + leaf.angleOffset);
        const leafDirY = Math.sin(leaf.baseAngle + leaf.angleOffset);
        const crossTorque = (leafDirX * w.fy - leafDirY * w.fx) * 0.045;
        const hostShake = Math.hypot(host.vx, host.vy);
        const flutterTorque =
          Math.sin(elapsedSec * 2.2 + leaf.nodeIndex) * 0.45 +
          crossTorque +
          (host.vx * 0.025 - host.vy * 0.025);

        const angularAcc = flutterTorque - leaf.angleOffset * 28 - leaf.angularVel * 4.4;
        leaf.angularVel += angularAcc * dtSec;
        leaf.angleOffset = Math.max(
          -1.15,
          Math.min(1.15, leaf.angleOffset + leaf.angularVel * dtSec),
        );

        // Accumulate detachment stress on gentle-to-moderate gusts across leafy twigs
        const gustImpulse = w.strength + hostShake / 190;
        if (leaf.progress >= 0.5 && gustImpulse > 0.16) {
          leaf.stress += (gustImpulse - 0.12) * dtSec * 5.2;
        } else {
          leaf.stress = Math.max(0, leaf.stress - dtSec * 0.9);
        }

        if (leaf.stress >= leaf.detachThreshold && fallingLeaves.length < MAX_FALLING_LEAVES) {
          colony.detachedCount++;
          const d = Math.min(MAX_DEPTH, leaf.depth);
          const baseAlpha = Math.min(0.17, depthAlphas[d] * 1.15) * colonyLifeAlpha;
          fallingLeaves.push({
            species: colony.species,
            x: host.x,
            y: host.y,
            vx: host.vx * 0.45 + w.fx * 0.34 + rand(-14, 14),
            vy: host.vy * 0.35 + w.fy * 0.22 + rand(-12, 6),
            angle: leaf.baseAngle + leaf.angleOffset,
            angularVel: leaf.angularVel * 0.5 + rand(-1.6, 1.6),
            size: leaf.size,
            depth: leaf.depth,
            age: 0,
            maxAge: rand(5.5, 8.8),
            swayPhase: rand(0, Math.PI * 2),
            swayFreq: rand(1.6, 2.7),
            swayAmp: rand(22, 42),
            tumblePhase: rand(0, Math.PI * 2),
            tumbleSpeed: rand(1.2, 2.4),
            baseAlpha: Math.max(0.06, baseAlpha),
          });
          continue;
        }

        remainingLeaves.push(leaf);
      }

      colony.leaves = remainingLeaves;

      // Once all leaves on a tree have been shaken off, smoothly accelerate its fade-out
      // and invite a fresh tree to sprout (detached fallingLeaves stay completely independent).
      const bareAfterShedding =
        !colony.stripped &&
        colony.hadLeaves &&
        colony.leaves.length === 0 &&
        (colony.done ||
          colony.detachedCount >= colony.maxLeaves ||
          colony.nodes.length >= colony.maxNodes * 0.6);

      if (bareAfterShedding) {
        const fastFade = 2.4;
        const alreadyFading = colony.done && colony.restAge > colony.restDuration;
        const fadeProgress = alreadyFading
          ? Math.min(1, (colony.restAge - colony.restDuration) / colony.fadeDuration)
          : 0;

        colony.stripped = true;
        colony.done = true;
        colony.tips = [];
        colony.fadeDuration = fastFade;
        colony.restDuration = alreadyFading ? 0 : 0.4;
        colony.restAge = alreadyFading ? fadeProgress * fastFade : 0;
        spawnCooldown = Math.min(spawnCooldown, 0.55);
      }
    };

    const updateFallingLeaves = (dtSec: number) => {
      if (fallingLeaves.length === 0) return;

      const alive: FallingLeaf[] = [];

      for (const leaf of fallingLeaves) {
        leaf.age += dtSec;
        if (leaf.age >= leaf.maxAge || leaf.y > height + 48) continue;

        leaf.swayPhase += dtSec * leaf.swayFreq;
        leaf.tumblePhase += dtSec * leaf.tumbleSpeed;

        // Detached leaves continue reacting playfully to live mouse wind in mid-air!
        const w = sampleWindAt(leaf.x, leaf.y, wind);

        // Gentle gravity + rhythmic aerodynamic side-to-side flutter + viscous air drag
        const flutterAx = Math.cos(leaf.swayPhase) * leaf.swayAmp;
        const flutterAy = Math.abs(Math.sin(leaf.swayPhase)) * 6;
        const gravity = 30;
        const drag = 1.65;

        const ax = flutterAx + w.fx * 0.85 - leaf.vx * drag;
        const ay = gravity - flutterAy + w.fy * 0.72 - leaf.vy * drag;

        leaf.vx += ax * dtSec;
        leaf.vy += ay * dtSec;
        leaf.x += leaf.vx * dtSec;
        leaf.y += leaf.vy * dtSec;

        // Couple rotation smoothly to lateral glide & gust spin
        const targetSpin = Math.sin(leaf.swayPhase) * 1.15 + w.fx * 0.008;
        leaf.angularVel += (targetSpin - leaf.angularVel) * 2.5 * dtSec;
        leaf.angle += leaf.angularVel * dtSec;

        alive.push(leaf);
      }

      fallingLeaves = alive;
    };

    const stepSimulation = (dtSec: number) => {
      elapsedSec += dtSec;

      // Exponentially decay mouse wind velocity when pointer slows or stops
      const decay = Math.exp(-dtSec * 7.5);
      wind.vx *= decay;
      wind.vy *= decay;
      wind.speed = Math.hypot(wind.vx, wind.vy);
      if (wind.active && performance.now() - wind.lastMoveTs > 900 && wind.speed < 2) {
        wind.vx = 0;
        wind.vy = 0;
        wind.speed = 0;
      }

      const isCompact = width < 768;
      const marginWidth = getMarginWidth();
      const targetColonies = isCompact ? 3 : 6;
      const minActiveColonies = isCompact ? 1 : 3;

      let activeColonies = 0;

      for (const colony of colonies) {
        if (colony.startDelay > 0) {
          colony.startDelay = Math.max(0, colony.startDelay - dtSec);
          activeColonies++;
          continue;
        }

        if (!colony.done) {
          const nextTips: Tip[] = [];
          for (const tip of colony.tips) {
            advanceTip(colony, tip, nextTips, dtSec);
          }
          colony.tips = nextTips;
          if (colony.tips.length === 0) {
            colony.done = true;
          } else {
            activeColonies++;
          }
        } else {
          colony.restAge += dtSec;
        }

        updateColonyPhysics(colony, dtSec);
      }

      updateFallingLeaves(dtSec);

      colonies = colonies.filter((c) => !c.done || c.restAge < c.restDuration + c.fadeDuration);

      let liveColonies = 0;
      for (const c of colonies) {
        if (!c.stripped) liveColonies++;
      }

      spawnCooldown -= dtSec;
      const needMore =
        (liveColonies < targetColonies && spawnCooldown <= 0) || activeColonies < minActiveColonies;

      if (needMore && colonies.length < targetColonies + 4) {
        const zone = pickQuietestZone();
        const species = pickBalancedSpecies();
        colonies.push(createColony(zone, species, width, height, marginWidth, isCompact));
        spawnCooldown = liveColonies < targetColonies ? rand(0.9, 1.8) : rand(2.5, 5.0);
      }
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const isDark = darkRef.current;
      const rgb = isDark ? "238, 238, 238" : "20, 20, 20";
      const depthAlphas = isDark
        ? [0.18, 0.145, 0.115, 0.09, 0.07, 0.055]
        : [0.165, 0.132, 0.105, 0.082, 0.064, 0.05];
      const depthWidths = [1.15, 0.95, 0.78, 0.64, 0.52, 0.42];

      for (const colony of colonies) {
        let lifeAlpha = 1;
        if (colony.done && colony.restAge > colony.restDuration) {
          const p = Math.min(1, (colony.restAge - colony.restDuration) / colony.fadeDuration);
          lifeAlpha = (1 - p) * (1 - p);
        }
        if (lifeAlpha <= 0.004) continue;

        const nodes = colony.nodes;
        for (let i = 1; i < nodes.length; i++) {
          const node = nodes[i];
          if (node.progress <= 0.01) continue;
          const parent = nodes[node.parentIndex];
          const d = Math.min(MAX_DEPTH, node.depth);
          const alpha = depthAlphas[d] * lifeAlpha;
          ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(4)})`;
          ctx.lineWidth = depthWidths[d];
          drawBranchSegment(ctx, parent, node);
        }

        for (const leaf of colony.leaves) {
          if (leaf.progress <= 0.01) continue;
          const host = nodes[leaf.nodeIndex];
          const eased = easeOutCubic(leaf.progress);
          const scale = 0.15 + 0.85 * eased;
          const d = Math.min(MAX_DEPTH, leaf.depth);
          const leafStrokeAlpha = Math.min(0.16, depthAlphas[d] * 1.12) * eased * lifeAlpha;
          const leafFillAlpha = leafStrokeAlpha * 0.2;

          ctx.save();
          ctx.translate(host.x, host.y);
          ctx.rotate(leaf.baseAngle + leaf.angleOffset + leaf.tiltFrom * (1 - eased));
          ctx.scale(scale, scale);

          const strokeStyle = `rgba(${rgb}, ${leafStrokeAlpha.toFixed(4)})`;
          const fillStyle = `rgba(${rgb}, ${leafFillAlpha.toFixed(4)})`;
          const veinStyle = `rgba(${rgb}, ${(leafStrokeAlpha * 0.48).toFixed(4)})`;

          if (colony.species === "ginkgo") {
            drawGinkgoLeaf(ctx, leaf.size, strokeStyle, fillStyle, veinStyle);
          } else {
            drawMapleLeaf(ctx, leaf.size, strokeStyle, fillStyle, veinStyle);
          }

          ctx.restore();
        }
      }

      // Render free-drifting fallen maple & ginkgo leaves with gentle 3D tumble & soft fade-out
      for (const leaf of fallingLeaves) {
        const lifeProgress = leaf.age / leaf.maxAge;
        const fadeOut = lifeProgress > 0.55 ? Math.max(0, 1 - (lifeProgress - 0.55) / 0.45) : 1;
        const smoothFade = fadeOut * fadeOut;
        const strokeAlpha = leaf.baseAlpha * smoothFade;
        if (strokeAlpha <= 0.003) continue;

        const fillAlpha = strokeAlpha * 0.24;
        const tumbleY = 0.46 + 0.54 * Math.abs(Math.cos(leaf.tumblePhase));

        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.angle);
        ctx.scale(1, tumbleY);

        const strokeStyle = `rgba(${rgb}, ${strokeAlpha.toFixed(4)})`;
        const fillStyle = `rgba(${rgb}, ${fillAlpha.toFixed(4)})`;
        const veinStyle = `rgba(${rgb}, ${(strokeAlpha * 0.48).toFixed(4)})`;

        if (leaf.species === "ginkgo") {
          drawGinkgoLeaf(ctx, leaf.size, strokeStyle, fillStyle, veinStyle);
        } else {
          drawMapleLeaf(ctx, leaf.size, strokeStyle, fillStyle, veinStyle);
        }

        ctx.restore();
      }
    };

    redrawRef.current = render;

    const initScene = () => {
      resize();
      colonies = [];
      fallingLeaves = [];
      const isCompact = width < 768;
      const marginWidth = getMarginWidth();

      const initialZones: Zone[] = isCompact
        ? ["top-left", "bottom-right", "top-right"]
        : ["top-left", "bottom-right", "mid-right", "bottom-left", "top-right", "mid-left"];

      const startSpeciesOffset = Math.random() < 0.5 ? 0 : 1;

      initialZones.forEach((zone, index) => {
        const species: LeafSpecies = (index + startSpeciesOffset) % 2 === 0 ? "maple" : "ginkgo";
        const delay = reducedMotionQuery.matches
          ? 0
          : Math.floor(index / 2) * 0.75 + (index % 2) * 0.25;
        const colony = createColony(zone, species, width, height, marginWidth, isCompact, delay);

        if (reducedMotionQuery.matches) {
          for (let t = 0; t < 380; t++) {
            for (const leaf of colony.leaves) {
              leaf.progress = Math.min(1, leaf.progress + 0.018);
            }
            const nextTips: Tip[] = [];
            for (const tip of colony.tips) {
              advanceTip(colony, tip, nextTips, 0.033);
            }
            colony.tips = nextTips;
            if (colony.tips.length === 0) {
              colony.done = true;
              break;
            }
          }
          for (const leaf of colony.leaves) leaf.progress = 1;
        }

        colonies.push(colony);
      });

      spawnCooldown = 3.0;
      render();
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

    const handlePointerMove = (event: PointerEvent) => {
      if (reducedMotionQuery.matches) return;
      const now = performance.now();
      const nx = event.clientX;
      const ny = event.clientY;

      if (wind.active) {
        const dt = Math.max(0.008, Math.min(0.1, (now - wind.lastMoveTs) / 1000));
        const rawVx = (nx - wind.x) / dt;
        const rawVy = (ny - wind.y) / dt;
        // Clamp extreme jump velocities & low-pass filter for silky aerodynamic wake
        const maxSpeed = 1600;
        const rawSpeed = Math.hypot(rawVx, rawVy);
        const clampScale = rawSpeed > maxSpeed ? maxSpeed / rawSpeed : 1;
        const targetVx = rawVx * clampScale;
        const targetVy = rawVy * clampScale;

        wind.vx = wind.vx * 0.45 + targetVx * 0.55;
        wind.vy = wind.vy * 0.45 + targetVy * 0.55;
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
        const prevWidth = width;
        resize();
        if (Math.abs(width - prevWidth) > 120) {
          initScene();
        } else {
          render();
        }
      }, 180);
    };

    const handleMotionChange = () => {
      if (reducedMotionQuery.matches) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        lastTs = 0;
      }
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
  }, [isDashboard]);

  if (isDashboard) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="organic-backdrop pointer-events-none fixed inset-0 -z-10 select-none"
    />
  );
}
