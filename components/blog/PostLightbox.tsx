"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SVGProps,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  type Transition,
  type Variants,
  animate,
  motion,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import Lenis from "lenis";
import { useTranslations } from "next-intl";
import TablerArrowLeft from "@/components/Icons/TablerArrowLeft";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";
import TablerExternalLink from "@/components/Icons/TablerExternalLink";
import TablerX from "@/components/Icons/TablerX";

export type LightboxItem = {
  src: string;
  alt: string;
  caption: string;
  sourceEl?: HTMLImageElement | null;
};

export type PostLightboxProps = {
  isOpen: boolean;
  items: LightboxItem[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
  restoreFocusRef?: RefObject<HTMLElement | null>;
};

type DismissMode = "origin" | "drag";

type OriginTransform = {
  x: number;
  y: number;
  scale: number;
};

type GestureMode = "idle" | "pending" | "pan" | "dismiss" | "swipe" | "pinch";

type GestureState = {
  mode: GestureMode;
  primaryPointerId: number | null;
  startedOnImage: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  velocityY: number;
  maxMoveDist: number;
  panStartX: number;
  panStartY: number;
  pinchStartDist: number;
  pinchStartMidX: number;
  pinchStartMidY: number;
  pinchStartScale: number;
  pinchStartX: number;
  pinchStartY: number;
  didPinch: boolean;
};

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const CLICK_ZOOM_SCALE = 2;
const ZOOM_STEP = 0.5;
const ZOOM_EPSILON = 1.01;
const CLICK_DRAG_THRESHOLD = 5;
const DISMISS_ACTIVATE_THRESHOLD = 12;
const DISMISS_DISTANCE_THRESHOLD = 95;
const DISMISS_VELOCITY_THRESHOLD = 0.65;
const SWIPE_DISTANCE_THRESHOLD = 48;

const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

const ORIGIN_SPRING: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 34,
  mass: 0.85,
};

const ZOOM_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 36,
  mass: 0.8,
};

const SNAP_SPRING = {
  type: "spring" as const,
  stiffness: 460,
  damping: 36,
  mass: 0.8,
};

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createIdleGesture(): GestureState {
  return {
    mode: "idle",
    primaryPointerId: null,
    startedOnImage: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    maxMoveDist: 0,
    panStartX: 0,
    panStartY: 0,
    pinchStartDist: 1,
    pinchStartMidX: 0,
    pinchStartMidY: 0,
    pinchStartScale: 1,
    pinchStartX: 0,
    pinchStartY: 0,
    didPinch: false,
  };
}

function computeOriginTransform(
  sourceEl?: HTMLImageElement | null,
  hasMultipleImages = false,
  hasCaption = false,
): OriginTransform | null {
  if (!sourceEl || typeof window === "undefined" || !sourceEl.isConnected) {
    return null;
  }

  const rect = sourceEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw <= 0 || vh <= 0) {
    return null;
  }

  const isVisible = rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
  if (!isVisible) {
    return null;
  }

  const naturalW = sourceEl.naturalWidth || rect.width;
  const naturalH = sourceEl.naturalHeight || rect.height;
  const maxStageW =
    hasMultipleImages && vw >= 640 ? Math.max(120, vw - 128) : Math.max(120, vw * 0.92);
  const verticalReserve = hasMultipleImages ? (vw >= 640 ? 176 : 168) : hasCaption ? 136 : 104;
  const maxStageH = Math.max(120, vh - verticalReserve);
  const fitRatio = Math.min(maxStageW / naturalW, maxStageH / naturalH, 1);
  const targetW = Math.max(1, naturalW * fitRatio);
  const targetH = Math.max(1, naturalH * fitRatio);

  const sourceCenterX = rect.left + rect.width / 2;
  const sourceCenterY = rect.top + rect.height / 2;
  const dx = sourceCenterX - vw / 2;
  const dy = sourceCenterY - vh / 2;

  const rawScale = Math.min(rect.width / targetW, rect.height / targetH);
  const scale = clamp(rawScale, 0.28, 1);

  return { x: dx, y: dy, scale };
}

function ZoomInIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M7 10h6M10 7v6M21 21l-6 -6"
      />
    </svg>
  );
}

function ZoomOutIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M7 10h6M21 21l-6 -6"
      />
    </svg>
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
  );
  return Array.from(nodes).filter((el) => {
    if (el.getClientRects().length === 0) return false;
    if (el.closest('[aria-hidden="true"]')) return false;
    return true;
  });
}

type LightboxSlideImageProps = {
  item: LightboxItem;
  slideKey: string;
  hasMultipleImages: boolean;
  hasCaption: boolean;
  isZoomed: boolean;
  isDragging: boolean;
  reducedMotion: boolean;
  onRegisterImg: (slideKey: string, node: HTMLImageElement | null) => void;
};

function LightboxSlideImage({
  item,
  slideKey,
  hasMultipleImages,
  hasCaption,
  isZoomed,
  isDragging,
  reducedMotion,
  onRegisterImg,
}: LightboxSlideImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState<boolean>(() =>
    Boolean(
      item.sourceEl?.complete &&
      item.sourceEl.naturalWidth > 0 &&
      (item.sourceEl.currentSrc || item.sourceEl.src) === item.src,
    ),
  );

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [item.src]);

  const setRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      onRegisterImg(slideKey, node);
    },
    [onRegisterImg, slideKey],
  );

  const stageSizeClass = hasMultipleImages
    ? "max-h-[calc(100dvh-10.5rem)] max-w-[92vw] sm:max-h-[calc(100dvh-11rem)] sm:max-w-[calc(100vw-8rem)]"
    : hasCaption
      ? "max-h-[calc(100dvh-8.5rem)] max-w-[92vw] sm:max-w-[90vw]"
      : "max-h-[calc(100dvh-6.5rem)] max-w-[92vw] sm:max-w-[90vw]";

  const cursorClass = isDragging ? "cursor-grabbing" : isZoomed ? "cursor-grab" : "cursor-zoom-in";

  return (
    <div className="relative flex items-center justify-center">
      {!loaded && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span
            className={`size-6 shrink-0 rounded-full border-[1.5px] border-white/15 border-t-white/75 ${
              reducedMotion ? "opacity-60" : "animate-spin"
            }`}
          />
        </div>
      )}

      <img
        ref={setRef}
        data-lightbox-image=""
        src={item.src}
        alt={item.alt}
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`${stageSizeClass} ${cursorClass} block select-none object-contain shadow-2xl shadow-black/50 ${
          isZoomed ? "rounded-none ring-0" : "rounded-md ring-1 ring-white/10"
        } ${
          reducedMotion
            ? loaded
              ? "opacity-100"
              : "opacity-0"
            : loaded
              ? "opacity-100 transition-[opacity,border-radius] duration-200"
              : "opacity-0 transition-[opacity,border-radius] duration-200"
        }`}
      />
    </div>
  );
}

type LightboxOverlayProps = {
  items: LightboxItem[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onRequestClose: (mode: DismissMode) => void;
};

function LightboxOverlay({ items, index, onIndexChange, onRequestClose }: LightboxOverlayProps) {
  const t = useTranslations("home.blog");
  const reducedMotion = Boolean(useReducedMotion());
  const isPresent = useIsPresent();

  const currentItem = items[index] ?? items[0];
  const hasMultipleImages = items.length > 1;
  const currentCaption = currentItem ? currentItem.caption || currentItem.alt : "";
  const slideKey = `${index}-${currentItem?.src ?? ""}`;

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const slideImgRefs = useRef<Map<string, HTMLImageElement>>(new Map());
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<GestureState>(createIdleGesture());

  // Compute origin transform once on client mount for smooth open glide from thumbnail.
  const [openOrigin] = useState<OriginTransform | null>(() =>
    reducedMotion
      ? null
      : computeOriginTransform(currentItem?.sourceEl, hasMultipleImages, Boolean(currentCaption)),
  );

  const [direction, setDirection] = useState<-1 | 1>(1);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isDragging, setIsDragging] = useState(false);
  const [isDismissDragging, setIsDismissDragging] = useState(false);

  const isZoomed = zoomPercent > 101;
  const canZoomOut = zoomPercent > 101;
  const canZoomIn = zoomPercent < 399;

  // MotionValues drive 60/120fps pan, zoom, swipe, and drag-to-dismiss without React re-renders.
  const mvScale = useMotionValue(1);
  const mvX = useMotionValue(0);
  const mvY = useMotionValue(0);
  const mvDragY = useMotionValue(0);
  const mvSwipeX = useMotionValue(0);

  // Math.max(0.25, 1 - Math.abs(dragY) / 360) === clamped piecewise linear on [-270, 0, 270]
  const dragBackdropOpacity = useTransform(mvDragY, [-270, 0, 270], [0.25, 1, 0.25], {
    clamp: true,
  });
  const dragStageScale = useTransform(mvDragY, [-360, 0, 360], [0.92, 1, 0.92], {
    clamp: true,
  });

  // Live refs for variant callbacks and event listeners without stale closures.
  const activeSlideKeyRef = useRef(slideKey);
  const currentSourceElRef = useRef<HTMLImageElement | null | undefined>(currentItem?.sourceEl);
  const hasMultipleRef = useRef(hasMultipleImages);
  const hasCaptionRef = useRef(Boolean(currentCaption));
  const isZoomedRef = useRef(isZoomed);
  const reducedMotionRef = useRef(reducedMotion);
  const targetScaleRef = useRef(MIN_SCALE);

  useLayoutEffect(() => {
    activeSlideKeyRef.current = slideKey;
    currentSourceElRef.current = currentItem?.sourceEl;
    hasMultipleRef.current = hasMultipleImages;
    hasCaptionRef.current = Boolean(currentCaption);
    isZoomedRef.current = isZoomed;
    reducedMotionRef.current = reducedMotion;
  }, [currentCaption, currentItem?.sourceEl, hasMultipleImages, isZoomed, reducedMotion, slideKey]);

  const registerSlideImg = useCallback((key: string, node: HTMLImageElement | null) => {
    if (node) {
      slideImgRefs.current.set(key, node);
    } else {
      slideImgRefs.current.delete(key);
    }
  }, []);

  const syncZoomPercent = useCallback((scaleValue: number) => {
    const nextPercent = Math.round(scaleValue * 100);
    setZoomPercent((prev) => (prev === nextPercent ? prev : nextPercent));
  }, []);

  const stopMotionAnimations = useCallback(() => {
    mvScale.stop();
    mvX.stop();
    mvY.stop();
    targetScaleRef.current = mvScale.get();
  }, [mvScale, mvX, mvY]);

  const clampPan = useCallback((x: number, y: number, scaleValue: number) => {
    if (scaleValue <= MIN_SCALE) {
      return { x: 0, y: 0 };
    }
    const stage = stageRef.current;
    const img = slideImgRefs.current.get(activeSlideKeyRef.current);
    if (!stage || !img) {
      return { x: 0, y: 0 };
    }

    const baseW = img.offsetWidth;
    const baseH = img.offsetHeight;
    if (baseW <= 0 || baseH <= 0) {
      return { x: 0, y: 0 };
    }

    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const maxX = Math.max(0, (baseW * scaleValue - stageW) / 2);
    const maxY = Math.max(0, (baseH * scaleValue - stageH) / 2);

    return {
      x: clamp(x, -maxX, maxX),
      y: clamp(y, -maxY, maxY),
    };
  }, []);

  const animateZoomAndPan = useCallback(
    (targetScale: number, targetX: number, targetY: number) => {
      const clampedScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      const finalScale = clampedScale <= ZOOM_EPSILON ? MIN_SCALE : clampedScale;
      const clamped =
        finalScale <= ZOOM_EPSILON ? { x: 0, y: 0 } : clampPan(targetX, targetY, finalScale);

      targetScaleRef.current = finalScale;
      syncZoomPercent(finalScale);

      if (reducedMotionRef.current) {
        stopMotionAnimations();
        mvScale.set(finalScale);
        mvX.set(clamped.x);
        mvY.set(clamped.y);
        targetScaleRef.current = finalScale;
        return;
      }

      animate(mvScale, finalScale, ZOOM_SPRING);
      animate(mvX, clamped.x, ZOOM_SPRING);
      animate(mvY, clamped.y, ZOOM_SPRING);
    },
    [clampPan, mvScale, mvX, mvY, stopMotionAnimations, syncZoomPercent],
  );

  const resetZoom = useCallback(() => {
    animateZoomAndPan(MIN_SCALE, 0, 0);
  }, [animateZoomAndPan]);

  const resetTransformsImmediate = useCallback(() => {
    stopMotionAnimations();
    mvDragY.stop();
    mvSwipeX.stop();
    mvScale.set(MIN_SCALE);
    mvX.set(0);
    mvY.set(0);
    mvDragY.set(0);
    mvSwipeX.set(0);
    targetScaleRef.current = MIN_SCALE;
    activePointersRef.current.clear();
    gestureRef.current = createIdleGesture();
    setZoomPercent(100);
    setIsDragging(false);
    setIsDismissDragging(false);
  }, [mvDragY, mvScale, mvSwipeX, mvX, mvY, stopMotionAnimations]);

  const zoomToPoint = useCallback(
    (targetScale: number, clientX?: number, clientY?: number, immediate = false) => {
      const clampedScale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
      const currentScale = mvScale.get();
      const currentX = mvX.get();
      const currentY = mvY.get();

      const shouldSnapToMin =
        clampedScale <= MIN_SCALE ||
        (clampedScale <= ZOOM_EPSILON && (!immediate || targetScale <= currentScale));

      if (shouldSnapToMin) {
        if (immediate || reducedMotionRef.current) {
          stopMotionAnimations();
          mvScale.set(MIN_SCALE);
          mvX.set(0);
          mvY.set(0);
          targetScaleRef.current = MIN_SCALE;
          syncZoomPercent(MIN_SCALE);
        } else {
          animateZoomAndPan(MIN_SCALE, 0, 0);
        }
        return;
      }

      let fx = 0;
      let fy = 0;
      const stage = stageRef.current;
      if (stage && clientX !== undefined && clientY !== undefined) {
        const rect = stage.getBoundingClientRect();
        fx = clientX - (rect.left + rect.width / 2);
        fy = clientY - (rect.top + rect.height / 2);
      }

      const ratio = clampedScale / Math.max(currentScale, 0.01);
      const rawX = fx - (fx - currentX) * ratio;
      const rawY = fy - (fy - currentY) * ratio;
      const clamped = clampPan(rawX, rawY, clampedScale);

      if (immediate || reducedMotionRef.current) {
        stopMotionAnimations();
        mvScale.set(clampedScale);
        mvX.set(clamped.x);
        mvY.set(clamped.y);
        targetScaleRef.current = clampedScale;
        syncZoomPercent(clampedScale);
      } else {
        animateZoomAndPan(clampedScale, clamped.x, clamped.y);
      }
    },
    [animateZoomAndPan, clampPan, mvScale, mvX, mvY, stopMotionAnimations, syncZoomPercent],
  );

  const zoomByStep = useCallback(
    (delta: number) => {
      const baseScale = targetScaleRef.current;
      // Snap cleanly to 0.5x increments when stepping via toolbar or keyboard
      const nextScale = clamp(Math.round((baseScale + delta) * 10) / 10, MIN_SCALE, MAX_SCALE);
      zoomToPoint(nextScale);
    },
    [zoomToPoint],
  );

  const goPrev = useCallback(() => {
    if (items.length <= 1) return;
    resetTransformsImmediate();
    setDirection(-1);
    onIndexChange((index - 1 + items.length) % items.length);
  }, [index, items.length, onIndexChange, resetTransformsImmediate]);

  const goNext = useCallback(() => {
    if (items.length <= 1) return;
    resetTransformsImmediate();
    setDirection(1);
    onIndexChange((index + 1) % items.length);
  }, [index, items.length, onIndexChange, resetTransformsImmediate]);

  const goToIndex = useCallback(
    (targetIndex: number) => {
      if (targetIndex === index || targetIndex < 0 || targetIndex >= items.length) return;
      resetTransformsImmediate();
      setDirection(targetIndex > index ? 1 : -1);
      onIndexChange(targetIndex);
    },
    [index, items.length, onIndexChange, resetTransformsImmediate],
  );

  // Move keyboard focus into the dialog immediately on mount.
  useEffect(() => {
    closeButtonRef.current?.focus({ preventScroll: true });
  }, []);

  // Reset zoom/pan if index changes externally.
  useEffect(() => {
    resetTransformsImmediate();
  }, [index, resetTransformsImmediate]);

  // If zooming hides the element that currently has focus (edge arrow or thumbnail), redirect focus safely.
  useEffect(() => {
    if (!isPresent || !isZoomed) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      dialogRef.current?.contains(active) &&
      (active.tabIndex === -1 || Boolean(active.closest('[aria-hidden="true"]')))
    ) {
      closeButtonRef.current?.focus({ preventScroll: true });
    }
  }, [isPresent, isZoomed]);

  // Auto-scroll active thumbnail into center of the thumbnail rail.
  useEffect(() => {
    if (!hasMultipleImages) return;
    const activeThumb = thumbRefs.current[index];
    activeThumb?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [hasMultipleImages, index, reducedMotion]);

  // Preload previous and next images for instant navigation.
  useEffect(() => {
    if (!isPresent || items.length <= 1) return;
    const len = items.length;
    const currentSrc = items[index]?.src;
    const candidates = [items[(index - 1 + len) % len]?.src, items[(index + 1) % len]?.src];
    const uniqueUrls = new Set(
      candidates.filter((src): src is string => Boolean(src) && src !== currentSrc),
    );
    for (const url of uniqueUrls) {
      const preloader = new window.Image();
      preloader.decoding = "async";
      preloader.src = url;
    }
  }, [index, isPresent, items]);

  // Clear any stuck pointer/drag state if the window loses focus mid-gesture.
  useEffect(() => {
    if (!isPresent) return;
    const handleWindowBlur = () => {
      if (activePointersRef.current.size === 0 && gestureRef.current.mode === "idle") return;
      activePointersRef.current.clear();
      gestureRef.current = createIdleGesture();
      setIsDragging(false);
      setIsDismissDragging(false);
      if (mvDragY.get() !== 0) {
        mvDragY.set(0);
      }
      if (mvSwipeX.get() !== 0) {
        mvSwipeX.set(0);
      }
    };
    window.addEventListener("blur", handleWindowBlur);
    return () => window.removeEventListener("blur", handleWindowBlur);
  }, [isPresent, mvDragY, mvSwipeX]);

  // Re-clamp pan bounds when the viewport resizes while zoomed.
  useEffect(() => {
    if (!isPresent) return;
    const handleResize = () => {
      const currentScale = mvScale.get();
      if (currentScale <= ZOOM_EPSILON) return;
      const clamped = clampPan(mvX.get(), mvY.get(), currentScale);
      mvX.set(clamped.x);
      mvY.set(clamped.y);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [clampPan, isPresent, mvScale, mvX, mvY]);

  // Non-passive wheel zoom listener on the stage so the background page never scrolls.
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || !isPresent) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();

      const rawDelta =
        event.deltaMode === 1
          ? event.deltaY * 16
          : event.deltaMode === 2
            ? event.deltaY * 240
            : event.deltaY;
      const clampedDelta = clamp(rawDelta, -180, 180);
      if (clampedDelta === 0) return;

      const currentScale = mvScale.get();
      const intensity = event.ctrlKey ? 0.008 : 0.0028;
      const factor = Math.exp(-clampedDelta * intensity);
      const rawNextScale = currentScale * factor;

      if (clampedDelta > 0 && rawNextScale <= 1.03) {
        if (currentScale > MIN_SCALE) {
          animateZoomAndPan(MIN_SCALE, 0, 0);
        }
        return;
      }

      if (clampedDelta > 0 && currentScale <= MIN_SCALE) {
        return;
      }

      zoomToPoint(rawNextScale, event.clientX, event.clientY, true);
    };

    stageEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      stageEl.removeEventListener("wheel", handleWheel);
    };
  }, [animateZoomAndPan, isPresent, mvScale, zoomToPoint]);

  // Keyboard shortcuts & Tab focus trap.
  useEffect(() => {
    if (!isPresent) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onRequestClose("origin");
        return;
      }

      if (event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey) {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = getFocusableElements(dialog);
        if (focusables.length === 0) {
          event.preventDefault();
          closeButtonRef.current?.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;

        if (event.shiftKey) {
          if (!active || active === first || !dialog.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialog.contains(active)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }

      // Respect browser/OS modifier shortcuts (Cmd/Ctrl/Alt + keys).
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      if (hasMultipleImages) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          goPrev();
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          goNext();
          return;
        }
        if (event.key === "Home") {
          event.preventDefault();
          goToIndex(0);
          return;
        }
        if (event.key === "End") {
          event.preventDefault();
          goToIndex(items.length - 1);
          return;
        }
      }

      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomByStep(ZOOM_STEP);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomByStep(-ZOOM_STEP);
      } else if (event.key === "0") {
        event.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    goNext,
    goPrev,
    goToIndex,
    hasMultipleImages,
    isPresent,
    items.length,
    onRequestClose,
    resetZoom,
    zoomByStep,
  ]);

  // Unified pointer/multi-touch gesture handlers on the stage.
  const getStageRelativePoint = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    return {
      x: clientX - (rect.left + rect.width / 2),
      y: clientY - (rect.top + rect.height / 2),
    };
  }, []);

  const beginPinchFromActivePointers = useCallback(() => {
    const points = Array.from(activePointersRef.current.values());
    if (points.length < 2) return;
    const [p1, p2] = points;
    const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const midClientX = (p1.x + p2.x) / 2;
    const midClientY = (p1.y + p2.y) / 2;
    const midRel = getStageRelativePoint(midClientX, midClientY);

    stopMotionAnimations();
    mvDragY.stop();
    mvSwipeX.stop();
    mvDragY.set(0);
    mvSwipeX.set(0);
    setIsDismissDragging(false);

    const g = gestureRef.current;
    g.mode = "pinch";
    g.didPinch = true;
    g.pinchStartDist = dist;
    g.pinchStartMidX = midRel.x;
    g.pinchStartMidY = midRel.y;
    g.pinchStartScale = mvScale.get();
    g.pinchStartX = mvX.get();
    g.pinchStartY = mvY.get();
    setIsDragging(true);
  }, [getStageRelativePoint, mvDragY, mvScale, mvSwipeX, mvX, mvY, stopMotionAnimations]);

  const handleStagePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isPresent) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic or uncapturable pointer events can safely continue without capture.
      }

      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (activePointersRef.current.size === 1) {
        const target = event.target instanceof HTMLElement ? event.target : null;
        const startedOnImage = Boolean(target?.closest("[data-lightbox-image]"));
        const now = performance.now();

        gestureRef.current = {
          ...createIdleGesture(),
          mode: "pending",
          primaryPointerId: event.pointerId,
          startedOnImage,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          lastTime: now,
          panStartX: mvX.get(),
          panStartY: mvY.get(),
        };
      } else if (activePointersRef.current.size === 2) {
        beginPinchFromActivePointers();
      }
    },
    [beginPinchFromActivePointers, isPresent, mvX, mvY],
  );

  const handleStagePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!isPresent || !activePointersRef.current.has(event.pointerId)) return;

      activePointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const g = gestureRef.current;

      if (g.mode === "pinch" && activePointersRef.current.size >= 2) {
        const [p1, p2] = Array.from(activePointersRef.current.values());
        const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const midClientX = (p1.x + p2.x) / 2;
        const midClientY = (p1.y + p2.y) / 2;
        const midRel = getStageRelativePoint(midClientX, midClientY);

        const nextScale = clamp(
          g.pinchStartScale * (dist / g.pinchStartDist),
          MIN_SCALE,
          MAX_SCALE,
        );
        const imgU = (g.pinchStartMidX - g.pinchStartX) / Math.max(g.pinchStartScale, 0.01);
        const imgV = (g.pinchStartMidY - g.pinchStartY) / Math.max(g.pinchStartScale, 0.01);
        const rawX = midRel.x - imgU * nextScale;
        const rawY = midRel.y - imgV * nextScale;
        const clamped = clampPan(rawX, rawY, nextScale);

        mvScale.set(nextScale);
        mvX.set(clamped.x);
        mvY.set(clamped.y);
        targetScaleRef.current = nextScale;
        syncZoomPercent(nextScale);
        return;
      }

      if (event.pointerId !== g.primaryPointerId) return;

      const dx = event.clientX - g.startX;
      const dy = event.clientY - g.startY;
      const dist = Math.hypot(dx, dy);
      if (dist > g.maxMoveDist) {
        g.maxMoveDist = dist;
      }

      const now = performance.now();
      const dt = Math.max(1, now - g.lastTime);
      const instantVy = (event.clientY - g.lastY) / dt;
      g.velocityY = g.velocityY * 0.4 + instantVy * 0.6;
      g.lastX = event.clientX;
      g.lastY = event.clientY;
      g.lastTime = now;

      const currentScale = mvScale.get();

      if (g.mode === "pending") {
        if (currentScale > ZOOM_EPSILON) {
          if (dist > CLICK_DRAG_THRESHOLD) {
            stopMotionAnimations();
            g.mode = "pan";
            g.panStartX = mvX.get();
            g.panStartY = mvY.get();
            g.startX = event.clientX;
            g.startY = event.clientY;
            setIsDragging(true);
          }
          return;
        }

        // At 1x: classify vertical drag-to-dismiss vs horizontal touch swipe
        if (Math.abs(dy) > DISMISS_ACTIVATE_THRESHOLD && Math.abs(dy) > Math.abs(dx) * 1.15) {
          mvDragY.stop();
          g.mode = "dismiss";
          setIsDragging(true);
          setIsDismissDragging(true);
        } else if (
          event.pointerType !== "mouse" &&
          hasMultipleImages &&
          Math.abs(dx) > 14 &&
          Math.abs(dx) > Math.abs(dy) * 1.2
        ) {
          mvSwipeX.stop();
          g.mode = "swipe";
          setIsDragging(true);
        } else {
          return;
        }
      }

      if (g.mode === "pan") {
        const panDx = event.clientX - g.startX;
        const panDy = event.clientY - g.startY;
        const clamped = clampPan(g.panStartX + panDx, g.panStartY + panDy, currentScale);
        mvX.set(clamped.x);
        mvY.set(clamped.y);
      } else if (g.mode === "dismiss") {
        mvDragY.set(dy);
      } else if (g.mode === "swipe") {
        if (!reducedMotionRef.current) {
          mvSwipeX.set(dx * 0.35);
        }
      }
    },
    [
      clampPan,
      getStageRelativePoint,
      hasMultipleImages,
      isPresent,
      mvDragY,
      mvScale,
      mvSwipeX,
      mvX,
      mvY,
      stopMotionAnimations,
      syncZoomPercent,
    ],
  );

  const finalizeSinglePointerRelease = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      activePointersRef.current.delete(event.pointerId);

      const g = gestureRef.current;

      // If 2+ fingers were pinching and 1 finger remains, seamlessly transition to pan when zoomed.
      if (g.mode === "pinch" && activePointersRef.current.size === 1) {
        const remainingEntry = activePointersRef.current.entries().next().value as
          | [number, { x: number; y: number }]
          | undefined;
        if (remainingEntry) {
          const [remainingId, pos] = remainingEntry;
          g.primaryPointerId = remainingId;
          g.startX = pos.x;
          g.startY = pos.y;
          g.lastX = pos.x;
          g.lastY = pos.y;
          g.lastTime = performance.now();
          g.panStartX = mvX.get();
          g.panStartY = mvY.get();
          g.mode = mvScale.get() > ZOOM_EPSILON ? "pan" : "idle";
          return;
        }
      }

      // If multiple fingers still remain, stay in pinch mode.
      if (activePointersRef.current.size >= 2) {
        beginPinchFromActivePointers();
        return;
      }

      const modeAtRelease = g.mode;
      const dx = event.clientX - g.startX;
      const dy = event.clientY - g.startY;
      const velocityY = g.velocityY;
      const lastMoveTime = g.lastTime;
      const maxMoveDist = g.maxMoveDist;
      const startedOnImage = g.startedOnImage;
      const didPinch = g.didPinch;

      gestureRef.current = createIdleGesture();
      setIsDragging(false);
      setIsDismissDragging(false);

      if (cancelled) {
        if (mvDragY.get() !== 0) {
          if (reducedMotionRef.current) {
            mvDragY.set(0);
          } else {
            animate(mvDragY, 0, SNAP_SPRING);
          }
        }
        if (mvSwipeX.get() !== 0) {
          if (reducedMotionRef.current) {
            mvSwipeX.set(0);
          } else {
            animate(mvSwipeX, 0, SNAP_SPRING);
          }
        }
        if (mvScale.get() <= 1.04 && mvScale.get() !== MIN_SCALE) {
          animateZoomAndPan(MIN_SCALE, 0, 0);
        }
        return;
      }

      if (modeAtRelease === "dismiss") {
        const isFreshDirectionalFlick =
          performance.now() - lastMoveTime < 100 &&
          dy * velocityY > 0 &&
          Math.abs(velocityY) >= DISMISS_VELOCITY_THRESHOLD;
        const shouldDismiss =
          Math.abs(dy) >= DISMISS_DISTANCE_THRESHOLD ||
          (Math.abs(dy) >= 40 && isFreshDirectionalFlick);

        if (shouldDismiss) {
          if (!reducedMotionRef.current) {
            const sign = dy >= 0 ? 1 : -1;
            animate(mvDragY, dy + sign * 88, {
              duration: 0.2,
              ease: EDITORIAL_EASE,
            });
          }
          onRequestClose("drag");
        } else if (reducedMotionRef.current) {
          mvDragY.set(0);
        } else {
          animate(mvDragY, 0, SNAP_SPRING);
        }
        return;
      }

      if (modeAtRelease === "swipe") {
        if (
          hasMultipleImages &&
          Math.abs(dx) >= SWIPE_DISTANCE_THRESHOLD &&
          Math.abs(dx) > Math.abs(dy)
        ) {
          mvSwipeX.set(0);
          if (dx < 0) {
            goNext();
          } else {
            goPrev();
          }
        } else if (reducedMotionRef.current) {
          mvSwipeX.set(0);
        } else {
          animate(mvSwipeX, 0, SNAP_SPRING);
        }
        return;
      }

      if (modeAtRelease === "pinch" || modeAtRelease === "pan" || didPinch) {
        const currentScale = mvScale.get();
        if (currentScale <= 1.04) {
          animateZoomAndPan(MIN_SCALE, 0, 0);
        } else {
          const clamped = clampPan(mvX.get(), mvY.get(), currentScale);
          if (clamped.x !== mvX.get() || clamped.y !== mvY.get()) {
            animateZoomAndPan(currentScale, clamped.x, clamped.y);
          }
        }
        return;
      }

      // Clean click/tap (movement <= 5px, no pinch)
      if (modeAtRelease === "pending" && maxMoveDist <= CLICK_DRAG_THRESHOLD && !didPinch) {
        if (startedOnImage) {
          if (targetScaleRef.current > ZOOM_EPSILON) {
            resetZoom();
          } else {
            zoomToPoint(CLICK_ZOOM_SCALE, event.clientX, event.clientY, false);
          }
        } else {
          onRequestClose("origin");
        }
      }
    },
    [
      animateZoomAndPan,
      beginPinchFromActivePointers,
      clampPan,
      goNext,
      goPrev,
      hasMultipleImages,
      mvDragY,
      mvScale,
      mvSwipeX,
      mvX,
      mvY,
      onRequestClose,
      resetZoom,
      zoomToPoint,
    ],
  );

  const handleStagePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!activePointersRef.current.has(event.pointerId)) return;
      finalizeSinglePointerRelease(event, false);
    },
    [finalizeSinglePointerRelease],
  );

  const handleStagePointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!activePointersRef.current.has(event.pointerId)) return;
      finalizeSinglePointerRelease(event, true);
    },
    [finalizeSinglePointerRelease],
  );

  const handleStageLostPointerCapture = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!activePointersRef.current.has(event.pointerId)) return;
      finalizeSinglePointerRelease(event, true);
    },
    [finalizeSinglePointerRelease],
  );

  // Framer Motion variants for origin-aware stage open/close.
  const stageShellVariants = useMemo<Variants>(
    () => ({
      initial: () => {
        if (reducedMotion) {
          return { opacity: 0, x: 0, y: 0, scale: 1 };
        }
        if (openOrigin) {
          return {
            opacity: 0.25,
            x: openOrigin.x,
            y: openOrigin.y,
            scale: openOrigin.scale,
          };
        }
        return { opacity: 0, x: 0, y: 0, scale: 0.94 };
      },
      animate: {
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
        transition: reducedMotion ? { duration: 0.14, ease: "easeOut" } : ORIGIN_SPRING,
      },
      exit: (mode: DismissMode) => {
        if (reducedMotion) {
          return {
            opacity: 0,
            transition: { duration: 0.14, ease: "easeOut" },
          };
        }
        if (mode === "drag" || isZoomedRef.current) {
          return {
            opacity: 0,
            scale: 0.93,
            transition: { duration: 0.2, ease: EDITORIAL_EASE },
          };
        }
        const targetOrigin = computeOriginTransform(
          currentSourceElRef.current,
          hasMultipleRef.current,
          hasCaptionRef.current,
        );
        if (targetOrigin) {
          return {
            opacity: 0,
            x: targetOrigin.x,
            y: targetOrigin.y,
            scale: targetOrigin.scale,
            transition: { duration: 0.22, ease: EDITORIAL_EASE },
          };
        }
        return {
          opacity: 0,
          scale: 0.94,
          transition: { duration: 0.18, ease: EDITORIAL_EASE },
        };
      },
    }),
    [openOrigin, reducedMotion],
  );

  // Directional slide + crossfade variants when switching slides.
  const slideVariants = useMemo<Variants>(
    () => ({
      enter: (dir: -1 | 1) =>
        reducedMotion
          ? { opacity: 0 }
          : {
              opacity: 0,
              x: dir * 36,
              scale: 0.985,
            },
      center: {
        opacity: 1,
        x: 0,
        scale: 1,
        transition: reducedMotion
          ? { duration: 0.14, ease: "easeOut" }
          : { duration: 0.22, ease: EDITORIAL_EASE },
      },
      exit: (dir: -1 | 1) =>
        reducedMotion
          ? {
              opacity: 0,
              transition: { duration: 0.14, ease: "easeOut" },
            }
          : {
              opacity: 0,
              x: -dir * 36,
              scale: 0.985,
              transition: { duration: 0.22, ease: EDITORIAL_EASE },
            },
    }),
    [reducedMotion],
  );

  const hudExitTransition: Transition = {
    duration: reducedMotion ? 0.1 : 0.12,
    ease: "easeOut",
  };

  const toolbarBtnClass =
    "flex size-8 cursor-pointer items-center justify-center rounded-full text-white/80 transition-[background-color,color,transform,opacity] duration-150 hover:bg-white/15 hover:text-white active:scale-95 focus-visible:outline-1 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-white/80 disabled:active:scale-100";

  if (!currentItem) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-hidden={!isPresent || undefined}
      aria-label={currentCaption || t("close_lightbox")}
      data-lenis-prevent=""
      className={`fixed inset-0 z-[90] select-none overflow-hidden ${
        isPresent ? "pointer-events-auto" : "pointer-events-none"
      }`}
    >
      {/* Frosted darkroom backdrop with dynamic drag-to-dismiss dimming */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0.14 : 0.22, ease: "easeOut" }}
        className="pointer-events-none fixed inset-0 z-0"
      >
        <motion.div
          style={{ opacity: dragBackdropOpacity }}
          className="h-full w-full bg-neutral-950/90 backdrop-blur-md"
        />
      </motion.div>

      {/* Interactive image stage */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
        onLostPointerCapture={handleStageLostPointerCapture}
        className="fixed inset-0 z-10 flex touch-none items-center justify-center overflow-hidden overscroll-contain"
      >
        <motion.div
          variants={stageShellVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="relative flex h-full w-full items-center justify-center"
        >
          <motion.div
            style={{
              y: mvDragY,
              x: mvSwipeX,
              scale: reducedMotion ? 1 : dragStageScale,
            }}
            className="relative flex h-full w-full items-center justify-center"
          >
            <AnimatePresence initial={false} custom={direction}>
              <motion.div
                key={slideKey}
                custom={direction}
                variants={slideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="absolute inset-0 flex items-center justify-center"
              >
                <motion.div
                  style={{
                    x: mvX,
                    y: mvY,
                    scale: mvScale,
                  }}
                  className="flex items-center justify-center will-change-transform"
                >
                  <LightboxSlideImage
                    item={currentItem}
                    slideKey={slideKey}
                    hasMultipleImages={hasMultipleImages}
                    hasCaption={Boolean(currentCaption)}
                    isZoomed={isZoomed}
                    isDragging={isDragging}
                    reducedMotion={reducedMotion}
                    onRegisterImg={registerSlideImg}
                  />
                </motion.div>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        </motion.div>
      </div>

      {/* Top floating monochrome editorial HUD */}
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
        animate={
          isDismissDragging ? { opacity: 0, y: reducedMotion ? 0 : -4 } : { opacity: 1, y: 0 }
        }
        exit={
          reducedMotion
            ? { opacity: 0, transition: hudExitTransition }
            : { opacity: 0, y: -6, transition: hudExitTransition }
        }
        transition={{
          duration: reducedMotion ? 0.12 : 0.18,
          ease: EDITORIAL_EASE,
        }}
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-3 py-3 sm:px-5 sm:py-4"
      >
        <div className="pointer-events-auto flex items-center gap-2">
          {hasMultipleImages && (
            <span
              aria-live="polite"
              className="inline-flex h-10 items-center rounded-full border border-white/12 bg-black/45 px-3.5 font-mono text-xs tabular-nums text-white/80 shadow-lg shadow-black/25 backdrop-blur-md"
            >
              {index + 1} / {items.length}
            </span>
          )}

          <AnimatePresence>
            {isZoomed && (
              <motion.button
                key="zoom-pill"
                type="button"
                onClick={resetZoom}
                aria-label={t("reset_zoom")}
                title={t("reset_zoom")}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
                transition={{ duration: reducedMotion ? 0.1 : 0.16, ease: EDITORIAL_EASE }}
                className="inline-flex h-10 cursor-pointer items-center rounded-full border border-white/12 bg-black/45 px-3 font-mono text-xs tabular-nums text-white/85 shadow-lg shadow-black/25 backdrop-blur-md transition-[background-color,color,transform] duration-150 hover:bg-white/15 hover:text-white active:scale-95 focus-visible:outline-1 focus-visible:outline-white"
              >
                {zoomPercent}%
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="pointer-events-auto inline-flex h-10 items-center gap-0.5 rounded-full border border-white/12 bg-black/45 p-1 shadow-lg shadow-black/25 backdrop-blur-md">
          <button
            type="button"
            disabled={!canZoomOut}
            onClick={() => zoomByStep(-ZOOM_STEP)}
            aria-label={t("zoom_out")}
            title={t("zoom_out")}
            className={toolbarBtnClass}
          >
            <ZoomOutIcon aria-hidden="true" className="size-4" />
          </button>

          <button
            type="button"
            disabled={!canZoomIn}
            onClick={() => zoomByStep(ZOOM_STEP)}
            aria-label={t("zoom_in")}
            title={t("zoom_in")}
            className={toolbarBtnClass}
          >
            <ZoomInIcon aria-hidden="true" className="size-4" />
          </button>

          <button
            type="button"
            disabled={!isZoomed}
            onClick={resetZoom}
            aria-label={t("reset_zoom")}
            title={t("reset_zoom")}
            className={`${toolbarBtnClass} font-mono text-[10.5px] font-medium tracking-tight`}
          >
            1:1
          </button>

          <a
            href={currentItem.src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("open_original")}
            title={t("open_original")}
            className={toolbarBtnClass}
          >
            <TablerExternalLink aria-hidden="true" className="size-4" />
          </a>

          <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-white/15" />

          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => onRequestClose("origin")}
            aria-label={t("close_lightbox")}
            title={t("close_lightbox")}
            className={toolbarBtnClass}
          >
            <TablerX aria-hidden="true" className="size-4" />
          </button>
        </div>
      </motion.div>

      {/* Floating edge prev/next arrows (fade cleanly out while zoomed or dismissing) */}
      {hasMultipleImages && (
        <>
          <div className="pointer-events-none fixed top-1/2 left-3 z-20 -translate-y-1/2 sm:left-5">
            <motion.button
              type="button"
              onClick={goPrev}
              aria-label={t("prev_image")}
              title={t("prev_image")}
              aria-hidden={isZoomed}
              tabIndex={isZoomed ? -1 : 0}
              initial={{ opacity: 0 }}
              animate={isZoomed || isDismissDragging ? { opacity: 0 } : { opacity: 1 }}
              exit={{ opacity: 0, transition: hudExitTransition }}
              transition={{ duration: reducedMotion ? 0.1 : 0.16, ease: "easeOut" }}
              className={`flex size-9 items-center justify-center rounded-full border border-white/12 bg-black/40 text-white/80 shadow-lg shadow-black/25 backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 hover:border-white/25 hover:bg-white/15 hover:text-white active:scale-95 focus-visible:outline-1 focus-visible:outline-white sm:size-10 ${
                isZoomed || isDismissDragging
                  ? "pointer-events-none"
                  : "pointer-events-auto cursor-pointer"
              }`}
            >
              <TablerArrowLeft aria-hidden="true" className="size-4 sm:size-[18px]" />
            </motion.button>
          </div>

          <div className="pointer-events-none fixed top-1/2 right-3 z-20 -translate-y-1/2 sm:right-5">
            <motion.button
              type="button"
              onClick={goNext}
              aria-label={t("next_image")}
              title={t("next_image")}
              aria-hidden={isZoomed}
              tabIndex={isZoomed ? -1 : 0}
              initial={{ opacity: 0 }}
              animate={isZoomed || isDismissDragging ? { opacity: 0 } : { opacity: 1 }}
              exit={{ opacity: 0, transition: hudExitTransition }}
              transition={{ duration: reducedMotion ? 0.1 : 0.16, ease: "easeOut" }}
              className={`flex size-9 items-center justify-center rounded-full border border-white/12 bg-black/40 text-white/80 shadow-lg shadow-black/25 backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 hover:border-white/25 hover:bg-white/15 hover:text-white active:scale-95 focus-visible:outline-1 focus-visible:outline-white sm:size-10 ${
                isZoomed || isDismissDragging
                  ? "pointer-events-none"
                  : "pointer-events-auto cursor-pointer"
              }`}
            >
              <TablerArrowRight aria-hidden="true" className="size-4 sm:size-[18px]" />
            </motion.button>
          </div>
        </>
      )}

      {/* Bottom footer: caption + thumbnail rail (fades down/out when zoomed) */}
      {(currentCaption || hasMultipleImages) && (
        <motion.div
          aria-hidden={isZoomed}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={
            isZoomed || isDismissDragging
              ? { opacity: 0, y: reducedMotion ? 0 : 12 }
              : { opacity: 1, y: 0 }
          }
          exit={
            reducedMotion
              ? { opacity: 0, transition: hudExitTransition }
              : { opacity: 0, y: 8, transition: hudExitTransition }
          }
          transition={{
            duration: reducedMotion ? 0.12 : 0.18,
            ease: EDITORIAL_EASE,
          }}
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2.5 px-4 pt-2 pb-3 sm:px-6 sm:pb-4"
        >
          {currentCaption && (
            <p
              className={`max-w-[64ch] rounded-xl border border-white/8 bg-black/45 px-3.5 py-1.5 text-center text-[13px] leading-relaxed text-white/80 shadow-md shadow-black/25 backdrop-blur-md ${
                isZoomed || isDismissDragging ? "pointer-events-none" : "pointer-events-auto"
              }`}
            >
              {currentCaption}
            </p>
          )}

          {hasMultipleImages && (
            <nav
              aria-label={t("lightbox_thumbnails")}
              data-lightbox-thumbs=""
              className={`flex max-w-[min(92vw,36rem)] touch-pan-x items-center gap-1.5 overflow-x-auto rounded-xl border border-white/10 bg-black/45 p-1.5 shadow-lg shadow-black/30 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                isZoomed || isDismissDragging ? "pointer-events-none" : "pointer-events-auto"
              }`}
            >
              {items.map((item, idx) => {
                const isActive = idx === index;
                const label = t("view_image_n", { index: idx + 1 });
                return (
                  <button
                    key={`${idx}-${item.src}`}
                    ref={(el) => {
                      thumbRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    aria-label={label}
                    aria-current={isActive ? "true" : undefined}
                    title={item.caption || item.alt || label}
                    tabIndex={isZoomed ? -1 : 0}
                    className={`relative size-10 shrink-0 cursor-pointer overflow-hidden rounded-[5px] transition-[opacity,box-shadow,transform] duration-150 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-white sm:size-11 ${
                      isActive
                        ? "opacity-100 ring-[1.5px] ring-white"
                        : "opacity-45 hover:opacity-80"
                    }`}
                  >
                    <img
                      src={item.src}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </nav>
          )}
        </motion.div>
      )}
    </div>
  );
}

export function PostLightbox({
  isOpen,
  items,
  index,
  onIndexChange,
  onClose,
  restoreFocusRef,
}: PostLightboxProps) {
  const isClient = useIsClient();
  const [dismissMode, setDismissMode] = useState<DismissMode>("origin");
  const [prevOverlayOpen, setPrevOverlayOpen] = useState(false);
  const [sessionId, setSessionId] = useState(0);

  const currentItem = items[index] ?? null;
  const isOverlayOpen = isOpen && currentItem !== null;

  if (isOverlayOpen !== prevOverlayOpen) {
    setPrevOverlayOpen(isOverlayOpen);
    if (isOverlayOpen) {
      setSessionId((prev) => prev + 1);
      setDismissMode("origin");
    }
  }

  // Scroll lock (synced with Lenis) and focus restoration on close or unmount.
  useEffect(() => {
    if (!isOverlayOpen) return;

    const lenis = Lenis.get(document.documentElement);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    lenis?.stop();

    return () => {
      document.body.style.overflow = previousOverflow;
      lenis?.start();
      const target = restoreFocusRef?.current;
      if (target && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    };
  }, [isOverlayOpen, restoreFocusRef]);

  const handleRequestClose = useCallback(
    (mode: DismissMode) => {
      setDismissMode(mode);
      onClose();
    },
    [onClose],
  );

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence custom={dismissMode}>
      {isOverlayOpen && (
        <LightboxOverlay
          key={`post-lightbox-${sessionId}`}
          items={items}
          index={index}
          onIndexChange={onIndexChange}
          onRequestClose={handleRequestClose}
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}

export default PostLightbox;
