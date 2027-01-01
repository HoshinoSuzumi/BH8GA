"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import { useTranslations } from "next-intl";

type LightboxState = {
  src: string;
  alt: string;
};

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
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const copyCodeLabel = t("copy_code");
  const copiedLabel = t("copied");
  const copyLinkLabel = t("copy_link");

  // Idempotent DOM enhancement + delegated event handling (Strict Mode safe).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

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

    // 4. Optionally ensure external links open safely in a new tab (e.g. homepage bio).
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
      const src = img.currentSrc || img.src;
      if (!src) return;
      lastFocusedRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setLightbox({ src, alt: img.alt || "" });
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
      if (
        image &&
        container.contains(image) &&
        !image.closest("a") &&
        image.dataset.noLightbox !== "true" &&
        !image.closest(".post-inline-badge")
      ) {
        openImageLightbox(image);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      if (
        !target.closest(".post-prose") ||
        target.closest("a") ||
        target.dataset.noLightbox === "true" ||
        target.closest(".post-inline-badge")
      ) {
        return;
      }

      event.preventDefault();
      openImageLightbox(target);
    };

    container.addEventListener("click", handleClick);
    container.addEventListener("keydown", handleKeyDown);

    return () => {
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keydown", handleKeyDown);
      for (const { img, event, listener } of badgeImgListeners) {
        img.removeEventListener(event, listener);
      }
      for (const timerId of activeTimers) {
        window.clearTimeout(timerId);
      }
      activeTimers.clear();
    };
  }, [copyCodeLabel, copiedLabel, copyLinkLabel, externalLinksNewTab, revision]);

  // Lightbox Esc close, scroll lock (with Lenis sync), and focus management.
  useEffect(() => {
    if (!lightbox) return;

    const lenis = Lenis.get(document.documentElement);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    lenis?.stop();
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLightbox(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      lenis?.start();
      lastFocusedRef.current?.focus();
    };
  }, [lightbox]);

  return (
    <div ref={containerRef}>
      {children}

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.alt || t("close_lightbox")}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-black/85 p-4 backdrop-blur-xs sm:p-8"
        >
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => setLightbox(null)}
            className="fixed top-4 right-4 cursor-pointer rounded-sm px-2.5 py-1 text-xs text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-1 focus-visible:outline-white"
          >
            {t("close_lightbox")}
          </button>

          <img
            src={lightbox.src}
            alt={lightbox.alt}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[84vh] max-w-[92vw] rounded-sm object-contain"
          />

          {lightbox.alt && (
            <p
              onClick={(event) => event.stopPropagation()}
              className="max-w-[70ch] text-center text-xs text-white/75"
            >
              {lightbox.alt}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
