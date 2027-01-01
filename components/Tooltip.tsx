"use client";

import {
  cloneElement,
  isValidElement,
  useCallback,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { Tooltip as HeroUITooltip, type TooltipContentProps } from "@heroui/react";
import { mergeProps, useFocusable } from "react-aria";

type Breakpoint = "sm" | "md" | "lg";

const BREAKPOINT_QUERIES: Record<Breakpoint, string> = {
  sm: "(min-width: 640px)",
  md: "(min-width: 768px)",
  lg: "(min-width: 1024px)",
};

function useMatchesMinWidth(breakpoint?: Breakpoint): boolean {
  const query = breakpoint ? BREAKPOINT_QUERIES[breakpoint] : null;

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!query || typeof window === "undefined") return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onStoreChange);
      return () => mql.removeEventListener("change", onStoreChange);
    },
    [query],
  );

  const getSnapshot = useCallback(() => {
    if (!query || typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  }, [query]);

  const getServerSnapshot = useCallback(() => false, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

type TriggerChildProps = Record<string, unknown> & {
  ref?: Ref<HTMLElement>;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
  } else {
    (ref as RefObject<T | null>).current = value;
  }
}

function TooltipTriggerSlot({ children }: { children: ReactElement<TriggerChildProps> }) {
  const localRef = useRef<HTMLElement | null>(null);
  const { focusableProps } = useFocusable({}, localRef);
  const childRef = children.props.ref;

  const mergedRef = useCallback(
    (node: HTMLElement | null) => {
      localRef.current = node;
      assignRef(childRef, node);
    },
    [childRef],
  );

  // Strip forced tabIndex so native interactive controls keep natural tab order
  // and non-interactive inline elements (<time>, <span>) do not become extra tab stops.
  const triggerDomProps: Record<string, unknown> = { ...focusableProps };
  delete triggerDomProps.tabIndex;

  const childProps: Record<string, unknown> = { ...children.props };
  delete childProps.ref;

  return cloneElement(children, {
    ...mergeProps(triggerDomProps, childProps),
    ref: mergedRef,
  });
}

export type TooltipProps = {
  /** Tooltip label/content. When empty or nullish, children render without a tooltip. */
  content?: ReactNode;
  /** Single React element acting as the trigger (button, link, time, span, etc.). */
  children: ReactElement<TriggerChildProps>;
  /** Preferred overlay placement; automatically flips near viewport edges. */
  placement?: TooltipContentProps["placement"];
  /** Distance in pixels between trigger and tooltip bubble. */
  offset?: number;
  /** Hover open delay in milliseconds. */
  delay?: number;
  /** Close delay in milliseconds (also controls warmup window between adjacent tooltips). */
  closeDelay?: number;
  /** Disable tooltip opening without unmounting the trigger element. */
  isDisabled?: boolean;
  /** Disable tooltip at and above the given Tailwind breakpoint (for responsive icon+text controls). */
  hideAbove?: Breakpoint;
  /** Extra classes merged onto the tooltip bubble. */
  contentClassName?: string;
};

export function Tooltip({
  content,
  children,
  placement = "top",
  offset = 6,
  delay = 300,
  closeDelay = 120,
  isDisabled = false,
  hideAbove,
  contentClassName,
}: TooltipProps) {
  const hiddenByViewport = useMatchesMinWidth(hideAbove);

  const hasContent =
    content !== null &&
    content !== undefined &&
    content !== false &&
    (typeof content !== "string" || content.trim().length > 0);

  if (!hasContent || !isValidElement(children)) {
    return children;
  }

  return (
    <HeroUITooltip
      delay={delay}
      closeDelay={closeDelay}
      isDisabled={isDisabled || hiddenByViewport}
    >
      <TooltipTriggerSlot>{children}</TooltipTriggerSlot>
      <HeroUITooltip.Content
        placement={placement}
        offset={offset}
        shouldFlip
        className={`pointer-events-none z-[100] max-w-[260px] rounded-md border border-transparent bg-[var(--bh-ink)] px-2 py-1 font-sans text-[11.5px] leading-snug font-normal text-[var(--bh-bg)] shadow-sm select-none dark:border-[var(--bh-line-strong)] dark:bg-[#242424] dark:text-[#ededed] ${contentClassName ?? ""}`}
      >
        {content}
      </HeroUITooltip.Content>
    </HeroUITooltip>
  );
}
