import type { CSSProperties } from "react";

export type RouteEnterRole =
  | "header"
  | "meta"
  | "item"
  | "body"
  | "backdrop"
  | "aside"
  | "media"
  | "rail"
  | "footer";

const INITIAL_STEP_LIMIT = 14;

export type RouteEnterProps = {
  "data-route-enter": RouteEnterRole;
  "data-route-initial"?: "skip";
  style?: CSSProperties;
};

/**
 * Declarative props for both zero-flicker CSS initial-load parallax and WAAPI route-transition
 * parallax. Elements past `INITIAL_STEP_LIMIT` skip initial CSS animation (offscreen below fold)
 * while still participating in viewport-aware WAAPI transitions on route navigation.
 */
export function routeEnterProps(
  role: RouteEnterRole,
  step = 0,
  style?: CSSProperties,
): RouteEnterProps {
  const normalizedStep = Math.max(0, Math.round(step));
  if (normalizedStep > INITIAL_STEP_LIMIT) {
    return style
      ? { "data-route-enter": role, "data-route-initial": "skip", style }
      : { "data-route-enter": role, "data-route-initial": "skip" };
  }

  if (normalizedStep === 0 && !style) {
    return { "data-route-enter": role };
  }

  return {
    "data-route-enter": role,
    style: {
      ...style,
      "--re-step": normalizedStep,
    } as CSSProperties,
  };
}

const VALID_ROLES = new Set<string>([
  "header",
  "meta",
  "item",
  "body",
  "backdrop",
  "aside",
  "media",
  "rail",
  "footer",
]);

const MOTION_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const OPACITY_EASE = "cubic-bezier(0.25, 0.1, 0.25, 1)";

const VIEWPORT_TOP_CUTOFF = -48;
const VIEWPORT_BOTTOM_BUFFER = 160;
const STAGGER_BASE_MS = 42;
const STAGGER_DECAY = 0.89;
const STAGGER_MAX_MS = 310;

type MeasuredTarget = {
  el: HTMLElement;
  role: RouteEnterRole;
  rect: DOMRect;
  parentItem: HTMLElement | null;
};

function isRouteEnterRole(value: string | undefined): value is RouteEnterRole {
  return Boolean(value && VALID_ROLES.has(value));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Decelerating stagger cadence: crisp separation for leading items, tightening gently down the
 * page and hard-capped so dense pages still feel immediate.
 */
function computeStaggerMs(step: number): number {
  if (step <= 0) return 0;
  const raw = STAGGER_BASE_MS * ((1 - STAGGER_DECAY ** step) / (1 - STAGGER_DECAY));
  return Math.round(Math.min(raw, STAGGER_MAX_MS));
}

function pushAnimation(
  animations: Animation[],
  el: HTMLElement,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  if (typeof el.animate !== "function") return;
  animations.push(el.animate(keyframes, options));
}

/**
 * Orchestrates layered parallax entrance animations for annotated public pages on client-side
 * route navigation.
 *
 * - Runs synchronously inside `useLayoutEffect` with `fill: "backwards"` so delayed items start
 *   hidden before paint and leave zero residual `transform`/`opacity` once finished.
 * - Batches all `getBoundingClientRect()` reads before starting animations to avoid forced reflows.
 * - Varies vertical travel and settling speed across depth planes (anchor header, foreground
 *   items, slower background watermarks, framed media, and marginalia) to create optical parallax.
 */
export function animateRouteParallax(container: HTMLElement): (() => void) | null {
  if (container.querySelector("[data-dashboard-content]")) {
    return null;
  }

  const rawNodes = Array.from(container.querySelectorAll<HTMLElement>("[data-route-enter]"));
  if (rawNodes.length === 0) {
    return null;
  }

  const viewportHeight = window.innerHeight || 800;
  const viewportWidth = window.innerWidth || 1280;
  const motionScale = viewportWidth < 640 ? 0.78 : 1;
  const depthSpan = Math.max(viewportHeight - 80, 320);

  // Pass 1: single batched layout-read pass before starting any animations.
  const measured: MeasuredTarget[] = [];
  const includedItems = new Set<HTMLElement>();

  for (const el of rawNodes) {
    const role = el.dataset.routeEnter;
    if (!isRouteEnterRole(role)) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    if (role === "media") {
      const parentItem =
        el.parentElement?.closest<HTMLElement>('[data-route-enter="item"]') ?? null;
      if (!parentItem || !includedItems.has(parentItem)) continue;
      measured.push({ el, role, rect, parentItem });
      continue;
    }

    if (rect.bottom < VIEWPORT_TOP_CUTOFF || rect.top > viewportHeight + VIEWPORT_BOTTOM_BUFFER) {
      continue;
    }

    if (role === "item") {
      includedItems.add(el);
    }

    measured.push({ el, role, rect, parentItem: null });
  }

  if (measured.length === 0) {
    return null;
  }

  // Pass 2: launch compositor-only WAAPI animations (`transform` + `opacity` disjointly so text
  // turns crisp early while depth layers continue their silky parallax deceleration).
  const animations: Animation[] = [];
  const itemTimings = new Map<HTMLElement, { delay: number; duration: number }>();
  let step = 0;

  for (const { el, role, rect, parentItem } of measured) {
    const normY = clamp((rect.top - 80) / depthSpan, 0, 1);

    if (role === "media") {
      const parentTiming = parentItem ? itemTimings.get(parentItem) : undefined;
      if (!parentTiming) continue;

      const offsetY = Math.round(14 * motionScale);
      pushAnimation(
        animations,
        el,
        [
          { transform: `translate3d(0, ${offsetY}px, 0) scale(1.055)` },
          { transform: "translate3d(0, 0, 0) scale(1)" },
        ],
        {
          delay: parentTiming.delay,
          duration: parentTiming.duration + 180,
          easing: MOTION_EASE,
          fill: "backwards",
        },
      );
      continue;
    }

    if (role === "rail") {
      const delay = computeStaggerMs(step);
      pushAnimation(animations, el, [{ opacity: 0 }, { opacity: 1 }], {
        delay,
        duration: 340,
        easing: OPACITY_EASE,
        fill: "backwards",
      });
      continue;
    }

    if (role === "backdrop") {
      // Launch in tandem with the foreground items right in front of it, with roughly 2x deeper
      // displacement and longer deceleration so foreground rows visibly glide past the watermark.
      const delay = computeStaggerMs(step);
      const offsetY = Math.round((54 + normY * 24) * motionScale);
      const transformDuration = Math.round(740 + normY * 120);

      pushAnimation(
        animations,
        el,
        [{ transform: `translate3d(0, ${offsetY}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
        {
          delay,
          duration: transformDuration,
          easing: MOTION_EASE,
          fill: "backwards",
        },
      );
      pushAnimation(animations, el, [{ opacity: 0 }, { opacity: 1 }], {
        delay,
        duration: 380,
        easing: OPACITY_EASE,
        fill: "backwards",
      });
      continue;
    }

    if (role === "aside") {
      const delay = computeStaggerMs(Math.min(step, 3));
      const offsetY = Math.round((34 + normY * 14) * motionScale);
      const transformDuration = Math.round(640 + normY * 80);

      pushAnimation(
        animations,
        el,
        [{ transform: `translate3d(0, ${offsetY}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
        {
          delay,
          duration: transformDuration,
          easing: MOTION_EASE,
          fill: "backwards",
        },
      );
      pushAnimation(animations, el, [{ opacity: 0 }, { opacity: 1 }], {
        delay,
        duration: 340,
        easing: OPACITY_EASE,
        fill: "backwards",
      });
      continue;
    }

    const delay = computeStaggerMs(step);
    step += 1;

    let offsetY: number;
    let transformDuration: number;
    let opacityDuration: number;

    switch (role) {
      case "header":
        offsetY = Math.round(14 * motionScale);
        transformDuration = 440;
        opacityDuration = 240;
        break;
      case "meta":
        offsetY = Math.round((18 + normY * 10) * motionScale);
        transformDuration = Math.round(460 + normY * 60);
        opacityDuration = 250;
        break;
      case "body":
        // Keep mid-article history-restored views calm when the block starts far above the fold.
        offsetY =
          rect.top < -240
            ? Math.round(10 * motionScale)
            : Math.round((24 + normY * 14) * motionScale);
        transformDuration = Math.round(540 + normY * 80);
        opacityDuration = 300;
        break;
      case "footer":
        offsetY = Math.round(12 * motionScale);
        transformDuration = 460;
        opacityDuration = 260;
        break;
      case "item":
      default:
        offsetY = Math.round((22 + normY * 26) * motionScale);
        transformDuration = Math.round(500 + normY * 140);
        opacityDuration = Math.round(280 + normY * 60);
        itemTimings.set(el, { delay, duration: transformDuration });
        break;
    }

    pushAnimation(
      animations,
      el,
      [{ transform: `translate3d(0, ${offsetY}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
      {
        delay,
        duration: transformDuration,
        easing: MOTION_EASE,
        fill: "backwards",
      },
    );
    pushAnimation(animations, el, [{ opacity: 0 }, { opacity: 1 }], {
      delay,
      duration: opacityDuration,
      easing: OPACITY_EASE,
      fill: "backwards",
    });
  }

  if (animations.length === 0) {
    return null;
  }

  return () => {
    for (const animation of animations) {
      animation.cancel();
    }
  };
}
