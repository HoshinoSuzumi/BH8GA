"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { type LightboxItem, PostLightbox } from "@/components/blog/PostLightbox";

type LightboxState = {
  isOpen: boolean;
  items: LightboxItem[];
  index: number;
};

function isLightboxEligibleImage(img: HTMLImageElement): boolean {
  return (
    !img.closest("a") && img.dataset.noLightbox !== "true" && !img.closest(".post-inline-badge")
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function detectCodeLanguage(pre: HTMLPreElement): string {
  const fromAttr = pre.dataset.language?.trim();
  if (fromAttr) return fromAttr;

  const code = pre.querySelector("code");
  const match = code?.className.match(/language-([\w-]+)/);
  if (match?.[1]) return match[1];

  return "text";
}

export function PostContentEnhancer({
  children,
  revision,
  externalLinksNewTab = false,
}: {
  children: ReactNode;
  revision?: string | number;
  externalLinksNewTab?: boolean;
}) {
  const t = useTranslations("home.blog");
  const containerRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState>({
    isOpen: false,
    items: [],
    index: 0,
  });

  const handleLightboxIndexChange = useCallback((nextIndex: number) => {
    setLightbox((prev) => {
      if (prev.items.length === 0) return prev;
      const len = prev.items.length;
      const normalized = ((nextIndex % len) + len) % len;
      if (normalized === prev.index) return prev;
      return { ...prev, index: normalized };
    });
  }, []);

  const handleLightboxClose = useCallback(() => {
    setLightbox((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
  }, []);

  const copyCodeLabel = t("copy_code");
  const copiedLabel = t("copied");
  const copyLinkLabel = t("copy_link");

  // Idempotent DOM enhancement + delegated event handling (Strict Mode safe).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    const activeTimers = new Set<number>();

    // 1. Enhance code blocks with slim language header & Copy button.
    const preElements = container.querySelectorAll<HTMLPreElement>(".post-prose pre");
    for (const pre of preElements) {
      const existingFrame = pre.parentElement?.classList.contains("code-frame")
        ? pre.parentElement
        : null;

      if (pre.dataset.enhanced === "true" || existingFrame) {
        const existingBtn = existingFrame?.querySelector<HTMLButtonElement>(".code-frame__copy");
        if (existingBtn && existingBtn.dataset.copied !== "true") {
          existingBtn.textContent = copyCodeLabel;
          existingBtn.setAttribute("aria-label", copyCodeLabel);
        }
        continue;
      }

      pre.dataset.enhanced = "true";
      const language = detectCodeLanguage(pre);

      const frame = document.createElement("div");
      frame.className = "code-frame";

      const bar = document.createElement("div");
      bar.className = "code-frame__bar";

      const langLabel = document.createElement("span");
      langLabel.className = "code-frame__lang";
      langLabel.textContent = language.toLowerCase();

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.className = "code-frame__copy";
      copyButton.textContent = copyCodeLabel;
      copyButton.setAttribute("aria-label", copyCodeLabel);

      bar.appendChild(langLabel);
      bar.appendChild(copyButton);

      pre.parentNode?.insertBefore(frame, pre);
      frame.appendChild(bar);
      frame.appendChild(pre);
    }

    // 2. Enhance headings with subtle hover-revealed `#` permalink copy button.
    const headings = container.querySelectorAll<HTMLHeadingElement>(
      ".post-prose h1[id], .post-prose h2[id], .post-prose h3[id], .post-prose h4[id]",
    );
    for (const heading of headings) {
      const existingAnchor = heading.querySelector<HTMLButtonElement>(".heading-anchor");
      if (heading.dataset.enhanced === "true" || existingAnchor) {
        if (existingAnchor) {
          existingAnchor.setAttribute("aria-label", copyLinkLabel);
          existingAnchor.dataset.copiedLabel = copiedLabel;
        }
        continue;
      }

      heading.dataset.enhanced = "true";
      const anchorButton = document.createElement("button");
      anchorButton.type = "button";
      anchorButton.className = "heading-anchor";
      anchorButton.setAttribute("aria-label", copyLinkLabel);
      anchorButton.dataset.headingId = heading.id;
      anchorButton.dataset.copiedLabel = copiedLabel;
      anchorButton.textContent = "#";
      heading.appendChild(anchorButton);
    }

    // 3. Mark non-linked, lightbox-eligible images as keyboard-focusable, and attach fallback on inline badge images.
    const images = container.querySelectorAll<HTMLImageElement>(".post-prose img");
    const badgeImgListeners: Array<{
      img: HTMLImageElement;
      event: "error" | "load";
      listener: () => void;
    }> = [];

    for (const img of images) {
      if (img.dataset.noLightbox === "true" || img.closest(".post-inline-badge")) {
        const media = img.closest<HTMLElement>(".post-inline-badge__media");
        if (media) {
          const markError = () => {
            const rawSrc = img.getAttribute("src") ?? "";
            if (
              img.dataset.retryDone !== "true" &&
              (rawSrc.startsWith("/api/steam/icon") ||
                rawSrc.startsWith("/api/music/cover") ||
                rawSrc.startsWith("/api/movie/cover") ||
                rawSrc.startsWith("/api/book/cover") ||
                rawSrc.startsWith("/api/favicon"))
            ) {
              img.dataset.retryDone = "true";
              media.dataset.imgError = "true";
              const timerId = window.setTimeout(() => {
                activeTimers.delete(timerId);
                const sep = rawSrc.includes("?") ? "&" : "?";
                img.src = `${rawSrc}${sep}r=1`;
              }, 2200);
              activeTimers.add(timerId);
              return;
            }
            media.dataset.imgError = "true";
          };
          const clearError = () => {
            delete media.dataset.imgError;
          };
          if (img.complete) {
            if (img.naturalWidth === 0) {
              markError();
            } else {
              clearError();
            }
          }
          img.addEventListener("error", markError);
          img.addEventListener("load", clearError);
          badgeImgListeners.push(
            { img, event: "error", listener: markError },
            { img, event: "load", listener: clearError },
          );
        }
        continue;
      }
      if (img.dataset.enhanced === "true" || img.closest("a")) continue;
      img.dataset.enhanced = "true";
      img.tabIndex = 0;
    }

    // 4. Hydrate progressive ThumbHash content-image frames (decode before reveal).
    const thumbFrames = container.querySelectorAll<HTMLElement>(
      '.post-prose [data-thumb-frame="true"]',
    );
    const thumbImgListeners: Array<{
      img: HTMLImageElement;
      event: "error" | "load";
      listener: () => void;
    }> = [];

    for (const frame of thumbFrames) {
      if (frame.dataset.ready === "true") continue;

      const img = frame.querySelector<HTMLImageElement>("img.post-thumb-original");
      if (!img) {
        frame.dataset.ready = "true";
        continue;
      }

      const revealAfterDecode = () => {
        const finish = () => {
          if (!cancelled) {
            frame.dataset.ready = "true";
          }
        };
        if (typeof img.decode === "function") {
          img.decode().then(finish, finish);
        } else {
          finish();
        }
      };

      if (img.complete) {
        if (img.naturalWidth > 0) {
          revealAfterDecode();
        } else {
          frame.dataset.ready = "true";
        }
      } else {
        const handleLoad = () => {
          revealAfterDecode();
        };
        const handleError = () => {
          if (!cancelled) {
            frame.dataset.ready = "true";
          }
        };
        img.addEventListener("load", handleLoad);
        img.addEventListener("error", handleError);
        thumbImgListeners.push(
          { img, event: "load", listener: handleLoad },
          { img, event: "error", listener: handleError },
        );
      }
    }

    // 5. Optionally ensure external links open safely in a new tab (e.g. homepage bio).
    if (externalLinksNewTab) {
      const externalLinks = container.querySelectorAll<HTMLAnchorElement>(
        '.post-prose a[href^="http://"], .post-prose a[href^="https://"]',
      );
      for (const link of externalLinks) {
        if (!link.getAttribute("target")) {
          link.target = "_blank";
        }
        const relTokens = new Set((link.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean));
        relTokens.add("noopener");
        relTokens.add("noreferrer");
        link.rel = Array.from(relTokens).join(" ");
      }
    }

    const openImageLightbox = (img: HTMLImageElement) => {
      const clickedSrc = img.currentSrc || img.src;
      if (!clickedSrc) return;

      const eligibleImages = Array.from(
        container.querySelectorAll<HTMLImageElement>(".post-prose img"),
      ).filter((el) => isLightboxEligibleImage(el) && Boolean(el.currentSrc || el.src));

      const items: LightboxItem[] = eligibleImages.map((el) => ({
        src: el.currentSrc || el.src,
        alt: el.alt || "",
        caption: el.dataset.caption?.trim() || el.getAttribute("title")?.trim() || "",
        sourceEl: el,
      }));

      if (items.length === 0) return;

      const foundIndex = eligibleImages.indexOf(img);
      const index = foundIndex >= 0 ? foundIndex : 0;

      lastFocusedRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setLightbox({ isOpen: true, items, index });
    };

    const handleClick = async (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      const copyButton = target.closest<HTMLButtonElement>(".code-frame__copy");
      if (copyButton && container.contains(copyButton)) {
        const frame = copyButton.closest(".code-frame");
        const codeElement = frame?.querySelector("pre code") ?? frame?.querySelector("pre");
        const text = codeElement?.textContent ?? "";
        const ok = await copyText(text);
        if (!ok) return;

        copyButton.dataset.copied = "true";
        copyButton.textContent = copiedLabel;

        const timerId = window.setTimeout(() => {
          activeTimers.delete(timerId);
          delete copyButton.dataset.copied;
          copyButton.textContent = copyCodeLabel;
        }, 1600);
        activeTimers.add(timerId);
        return;
      }

      const anchorButton = target.closest<HTMLButtonElement>(".heading-anchor");
      if (anchorButton && container.contains(anchorButton)) {
        const headingId =
          anchorButton.dataset.headingId ?? anchorButton.closest<HTMLElement>("[id]")?.id;
        if (!headingId) return;

        const permalink = `${window.location.origin}${window.location.pathname}#${headingId}`;
        window.history.replaceState(null, "", `#${headingId}`);
        const ok = await copyText(permalink);
        if (!ok) return;

        anchorButton.dataset.copied = "true";
        const timerId = window.setTimeout(() => {
          activeTimers.delete(timerId);
          delete anchorButton.dataset.copied;
        }, 1400);
        activeTimers.add(timerId);
        return;
      }

      const image = target.closest<HTMLImageElement>(".post-prose img");
      if (image && container.contains(image) && isLightboxEligibleImage(image)) {
        openImageLightbox(image);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      if (!target.closest(".post-prose") || !isLightboxEligibleImage(target)) {
        return;
      }

      event.preventDefault();
      openImageLightbox(target);
    };

    container.addEventListener("click", handleClick);
    container.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelled = true;
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeyDown);
      for (const { img, event, listener } of badgeImgListeners) {
        img.removeEventListener(event, listener);
      }
      for (const { img, event, listener } of thumbImgListeners) {
        img.removeEventListener(event, listener);
      }
      for (const timerId of activeTimers) {
        window.clearTimeout(timerId);
      }
      activeTimers.clear();
    };
  }, [copyCodeLabel, copiedLabel, copyLinkLabel, externalLinksNewTab, revision]);

  return (
    <div ref={containerRef}>
      {children}

      <PostLightbox
        isOpen={lightbox.isOpen}
        items={lightbox.items}
        index={lightbox.index}
        onIndexChange={handleLightboxIndexChange}
        onClose={handleLightboxClose}
        restoreFocusRef={lastFocusedRef}
      />
    </div>
  );
}
