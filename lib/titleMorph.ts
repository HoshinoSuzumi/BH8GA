export type FlightOwner = "to-header" | "to-hero";

export type TitleRectSnapshot = {
  left: number;
  centerY: number;
  visualFontPx: number;
  baseFontPx: number;
  fontWeight: string;
  letterSpacing: string;
  lineHeight: string;
  docked: boolean;
};

type ActiveFlight = {
  owner: FlightOwner;
  ghost: HTMLSpanElement;
  animation: Animation;
  baseFontPx: number;
  onCleanup: () => void;
};

let headerTitleEl: HTMLElement | null = null;
let lastHomeSnapshot: TitleRectSnapshot | null = null;
let activeFlight: ActiveFlight | null = null;
let hasCommittedRoute = false;
let lastRouteWasHome = false;
let pendingReturnToHome = false;

export function registerHeaderTitle(el: HTMLElement | null) {
  headerTitleEl = el;
}

export function getHeaderTitle(): HTMLElement | null {
  return headerTitleEl;
}

export function recordHomeTitleSnapshot(snapshot: TitleRectSnapshot | null) {
  lastHomeSnapshot = snapshot;
}

export function consumeHomeTitleSnapshot(): TitleRectSnapshot | null {
  const snap = lastHomeSnapshot;
  lastHomeSnapshot = null;
  return snap;
}

export function noteRouteCommit(isHome: boolean): { isInitial: boolean; wasHome: boolean } {
  const isInitial = !hasCommittedRoute;
  const wasHome = lastRouteWasHome;
  hasCommittedRoute = true;
  lastRouteWasHome = isHome;
  pendingReturnToHome = !isInitial && !wasHome && isHome;
  return { isInitial, wasHome };
}

export function consumeReturnToHome(): boolean {
  if (pendingReturnToHome) {
    pendingReturnToHome = false;
    return true;
  }
  return false;
}

export function restoreReturnToHome() {
  pendingReturnToHome = true;
}

export function isFlightActive(owner?: FlightOwner): boolean {
  if (!activeFlight) return false;
  return owner ? activeFlight.owner === owner : true;
}

/**
 * If a matching flight is currently running, capture its current mid-air position & scale
 * and cancel it cleanly so a reverse flight or user scroll can take over seamlessly.
 */
export function interruptActiveFlight(onlyOwner?: FlightOwner): {
  left: number;
  centerY: number;
  visualFontPx: number;
} | null {
  if (!activeFlight) return null;
  if (onlyOwner && activeFlight.owner !== onlyOwner) return null;
  const { ghost, animation, baseFontPx, onCleanup } = activeFlight;
  const rect = ghost.getBoundingClientRect();
  const baseHeight = ghost.offsetHeight || 1;
  const currentScale = rect.height > 0 ? rect.height / baseHeight : 1;
  const snapshot =
    rect.width > 0
      ? {
          left: rect.left,
          centerY: rect.top + rect.height / 2,
          visualFontPx: baseFontPx * currentScale,
        }
      : null;

  activeFlight = null;
  animation.cancel();
  ghost.remove();
  onCleanup();
  return snapshot;
}

export type FlightOptions = {
  owner: FlightOwner;
  fromLeft: number;
  fromCenterY: number;
  fromFontPx: number;
  toLeft: number;
  toCenterY: number;
  toFontPx: number;
  baseFontPx: number;
  fontWeight?: string;
  letterSpacing?: string;
  lineHeight?: string;
  durationMs?: number;
  targetEl: HTMLElement;
};

/**
 * Smoothly flies a crisp high-resolution overlay of "Timothy Yin" from one
 * screen rect/size to another, hiding `targetEl` until landing.
 */
export function launchTitleFlight(options: FlightOptions): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  const {
    owner,
    fromLeft,
    fromCenterY,
    fromFontPx,
    toLeft,
    toCenterY,
    toFontPx,
    baseFontPx,
    fontWeight = "600",
    letterSpacing = "-0.025em",
    lineHeight = "1.2",
    durationMs = 420,
    targetEl,
  } = options;

  const dist = Math.hypot(toLeft - fromLeft, toCenterY - fromCenterY);
  const scaleDelta = Math.abs(toFontPx - fromFontPx);
  if (dist < 2 && scaleDelta < 1) return false;

  const ghost = document.createElement("span");
  ghost.textContent = "Timothy Yin";
  ghost.setAttribute("aria-hidden", "true");
  ghost.dataset.titleFlight = "true";
  Object.assign(ghost.style, {
    position: "fixed",
    top: "0",
    left: "0",
    margin: "0",
    padding: "0",
    zIndex: "60",
    pointerEvents: "none",
    userSelect: "none",
    whiteSpace: "nowrap",
    fontFamily: "var(--font-sans)",
    fontSize: `${baseFontPx}px`,
    fontWeight,
    letterSpacing,
    lineHeight,
    color: "var(--bh-ink)",
    transformOrigin: "left center",
    willChange: "transform",
  });

  document.body.appendChild(ghost);
  const ghostHeight = ghost.offsetHeight || baseFontPx * 1.2;

  const fromScale = fromFontPx / baseFontPx;
  const toScale = toFontPx / baseFontPx;
  const fromY = fromCenterY - ghostHeight / 2;
  const toY = toCenterY - ghostHeight / 2;

  targetEl.style.visibility = "hidden";

  const restoreTarget = () => {
    targetEl.style.visibility = "";
  };

  const animation = ghost.animate(
    [
      {
        transform: `translate3d(${fromLeft.toFixed(2)}px, ${fromY.toFixed(2)}px, 0) scale(${fromScale.toFixed(4)})`,
      },
      {
        transform: `translate3d(${toLeft.toFixed(2)}px, ${toY.toFixed(2)}px, 0) scale(${toScale.toFixed(4)})`,
      },
    ],
    {
      duration: durationMs,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "both",
    },
  );

  const entry: ActiveFlight = {
    owner,
    ghost,
    animation,
    baseFontPx,
    onCleanup: restoreTarget,
  };
  activeFlight = entry;

  animation.onfinish = () => {
    if (activeFlight === entry) {
      activeFlight = null;
      ghost.remove();
      restoreTarget();
    }
  };

  return true;
}
