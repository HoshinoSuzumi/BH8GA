"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";
import {
  Dropdown as HeroUIDropdown,
  type DropdownPopoverProps,
  type DropdownRootProps,
  type DropdownTriggerProps,
} from "@heroui/react";

type SiteDropdownContextValue = {
  isOpen: boolean;
  close: () => void;
  suppressNextOpen: () => void;
  triggerRef: RefObject<HTMLElement | null>;
};

const SiteDropdownContext = createContext<SiteDropdownContextValue | null>(null);

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
  } else {
    (ref as RefObject<T | null>).current = value;
  }
}

function DropdownRoot({
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: DropdownRootProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLElement | null>(null);
  const suppressOpenUntilRef = useRef(0);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const suppressNextOpen = useCallback(() => {
    suppressOpenUntilRef.current = performance.now() + 180;
  }, []);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next && performance.now() < suppressOpenUntilRef.current) {
        return;
      }
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const close = useCallback(() => {
    handleOpenChange(false);
  }, [handleOpenChange]);

  const contextValue = useMemo(
    () => ({ isOpen, close, suppressNextOpen, triggerRef }),
    [isOpen, close, suppressNextOpen],
  );

  return (
    <SiteDropdownContext value={contextValue}>
      <HeroUIDropdown {...props} isOpen={isOpen} onOpenChange={handleOpenChange}>
        {children}
      </HeroUIDropdown>
    </SiteDropdownContext>
  );
}

function DropdownTrigger({ ref, ...props }: DropdownTriggerProps) {
  const ctx = use(SiteDropdownContext);
  const mergedRef = useCallback(
    (node: HTMLButtonElement | null) => {
      if (ctx) {
        ctx.triggerRef.current = node;
      }
      assignRef(ref, node);
    },
    [ctx, ref],
  );

  return <HeroUIDropdown.Trigger {...props} ref={mergedRef} />;
}

function DropdownPopover({ isNonModal = true, offset = 8, ref, ...props }: DropdownPopoverProps) {
  const ctx = use(SiteDropdownContext);
  const localPopoverRef = useRef<HTMLElement | null>(null);

  const mergedRef = useCallback(
    (node: HTMLElement | null) => {
      localPopoverRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  const isOpen = ctx?.isOpen ?? false;
  const close = ctx?.close;
  const suppressNextOpen = ctx?.suppressNextOpen;
  const triggerRef = ctx?.triggerRef;

  // Non-modal popovers avoid React Aria's scroll-lock (preventing Windows scrollbar flicker),
  // but React Aria disables `isDismissable` for non-modal popovers and only closes on blur —
  // clicking non-focusable blank page whitespace otherwise leaves the menu open.
  // Explicitly dismiss on any outside pointerdown, and suppress the immediate blur->press
  // reopen race when clicking the already-open trigger button to toggle it closed.
  useEffect(() => {
    if (!isNonModal || !isOpen || !close) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (localPopoverRef.current?.contains(target)) return;

      const isOwnTrigger = Boolean(triggerRef?.current?.contains(target));
      let isExpandedOwnTrigger = isOwnTrigger;
      if (!isExpandedOwnTrigger) {
        const expandedTrigger = target.closest?.('[aria-expanded="true"][aria-haspopup="menu"]');
        if (expandedTrigger) {
          const controlledId = expandedTrigger.getAttribute("aria-controls");
          if (
            !controlledId ||
            (typeof CSS !== "undefined" &&
              localPopoverRef.current?.querySelector(`#${CSS.escape(controlledId)}`))
          ) {
            isExpandedOwnTrigger = true;
          }
        }
      }

      if (isExpandedOwnTrigger) {
        suppressNextOpen?.();
      }

      close();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [isNonModal, isOpen, close, suppressNextOpen, triggerRef]);

  return (
    <HeroUIDropdown.Popover {...props} isNonModal={isNonModal} offset={offset} ref={mergedRef} />
  );
}

export const Dropdown = Object.assign(DropdownRoot, {
  Root: DropdownRoot,
  Trigger: DropdownTrigger,
  Popover: DropdownPopover,
  Menu: HeroUIDropdown.Menu,
  Section: HeroUIDropdown.Section,
  Item: HeroUIDropdown.Item,
  ItemIndicator: HeroUIDropdown.ItemIndicator,
  SubmenuTrigger: HeroUIDropdown.SubmenuTrigger,
  SubmenuIndicator: HeroUIDropdown.SubmenuIndicator,
});
