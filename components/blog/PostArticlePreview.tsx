"use client";

import "./post-prose.scss";
import { type RefObject, useMemo } from "react";
import { Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { PostToc } from "@/components/blog/PostToc";
import { Tooltip } from "@/components/Tooltip";
import { isDistinctExcerpt } from "@/components/blog/post-helpers";
import { estimateReadingTime } from "@/lib/estimateReadingTime";
import { formatPostDate } from "@/lib/formatDate";
import type { TocHeading } from "@/lib/md2html";

export type PostArticlePreviewProps = {
  title: string;
  excerpt?: string;
  tags?: string[];
  date: Date | string;
  content: string;
  html: string;
  headings: TocHeading[];
  revision: number;
  isRendering?: boolean;
  /** Render the desktop right-margin floating TOC (true in full Preview, false in Split). */
  showDesktopToc?: boolean;
  /** Render the compact collapsible TOC on narrower viewports. */
  showMobileToc?: boolean;
  scrollContainerRef?: RefObject<HTMLElement | null>;
};

export function PostArticlePreview({
  title,
  excerpt,
  tags = [],
  date,
  content,
  html,
  headings,
  revision,
  isRendering = false,
  showDesktopToc = true,
  showMobileToc = true,
  scrollContainerRef,
}: PostArticlePreviewProps) {
  const tBlog = useTranslations("home.blog");
  const tHome = useTranslations("home");
  const tEditor = useTranslations("postEditor");

  const readingTime = useMemo(() => Math.max(1, estimateReadingTime(content)), [content]);

  const { isoDate, formattedDate, fullDateTitle } = useMemo(() => {
    const parsed = dayjs(date).tz(DEFAULT_TIME_ZONE);
    const valid = parsed.isValid() ? parsed : dayjs().tz(DEFAULT_TIME_ZONE);
    const iso = valid.format("YYYY-MM-DD");
    return {
      isoDate: iso,
      formattedDate: formatPostDate(iso, dayjs().tz().year()),
      fullDateTitle: valid.locale("en").format("dddd, MMMM D, YYYY"),
    };
  }, [date]);

  const hasToc = headings.length >= 2;
  const useDesktopGrid = showDesktopToc && hasToc;
  const showExcerpt = isDistinctExcerpt(excerpt, content);
  const displayTitle = title.trim() || tEditor("header.untitled");
  const hasContent = content.trim().length > 0;

  return (
    <div className="relative py-10 sm:py-12">
      {isRendering && (
        <div
          aria-live="polite"
          className="pointer-events-none sticky top-3 z-20 flex h-0 justify-end pr-4"
        >
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-bg)]/90 px-2.5 text-[11px] text-[var(--bh-muted)] backdrop-blur-sm">
            <Spinner size="sm" />
            <span>{tEditor("status.rendering_preview")}</span>
          </span>
        </div>
      )}

      <div
        className={
          useDesktopGrid
            ? "xl:grid xl:grid-cols-[1fr_minmax(0,44rem)_1fr]"
            : "mx-auto max-w-[44rem]"
        }
      >
        <div
          className={`min-w-0 px-5 sm:px-6 ${
            useDesktopGrid ? "mx-auto w-full max-w-[44rem] xl:col-start-2 xl:max-w-none" : ""
          }`}
        >
          <header>
            <nav aria-label="Breadcrumb" className="text-xs text-[var(--bh-muted)]">
              <ol className="flex flex-wrap items-center gap-y-1">
                <li className="inline-flex min-w-0 items-center">
                  <span>{tBlog("home")}</span>
                </li>
                <li className="inline-flex min-w-0 items-center">
                  <span
                    aria-hidden="true"
                    className="mx-1.5 text-[var(--bh-line-strong)] select-none"
                  >
                    /
                  </span>
                  <span className="truncate text-[var(--bh-ink-2)]">{tBlog("title")}</span>
                </li>
              </ol>
            </nav>

            <h1 className="mt-4 text-[1.7rem] leading-[1.3] font-semibold tracking-[-0.025em] text-[var(--bh-ink)] sm:text-[1.95rem]">
              {displayTitle}
            </h1>

            {showExcerpt && (
              <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--bh-muted)]">
                {excerpt?.trim()}
              </p>
            )}

            <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--bh-muted)]">
              <Tooltip content={fullDateTitle}>
                <time dateTime={isoDate} className="tabular-nums">
                  {formattedDate}
                </time>
              </Tooltip>
              <span aria-hidden="true" className="opacity-50">
                ·
              </span>
              <span className="tabular-nums">{tHome("readingTime", { minutes: readingTime })}</span>
              {tags.length > 0 && (
                <>
                  <span aria-hidden="true" className="opacity-50">
                    ·
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {tags.map((tag) => (
                      <span key={tag} className="font-mono text-[11px] text-[var(--bh-muted)]">
                        #{tag}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </div>
          </header>

          {showMobileToc && hasToc && (
            <div className={useDesktopGrid ? "mt-6 xl:hidden" : "mt-6"}>
              <PostToc
                headings={headings}
                variant="mobile"
                scrollContainerRef={scrollContainerRef}
                syncUrlHash={false}
              />
            </div>
          )}

          {hasContent ? (
            <PostContentEnhancer revision={revision}>
              <article
                className="post-prose mt-8 sm:mt-10"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </PostContentEnhancer>
          ) : (
            <p className="mt-10 border-t border-[var(--bh-line)] pt-8 text-sm text-[var(--bh-muted)]">
              {tEditor("canvas.empty_preview")}
            </p>
          )}
        </div>

        {useDesktopGrid && (
          <aside className="hidden xl:col-start-3 xl:block xl:pr-6 xl:pl-10">
            <div className="sticky top-10 max-w-[13.5rem]">
              <PostToc
                headings={headings}
                variant="desktop"
                scrollContainerRef={scrollContainerRef}
                syncUrlHash={false}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

export default PostArticlePreview;
