"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { Post } from "@/app/actions/posts";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import TablerExternalLink from "@/components/Icons/TablerExternalLink";
import { Tooltip } from "@/components/Tooltip";
import { formatMonthDay } from "@/lib/formatDate";
import { routeEnterProps } from "@/lib/routeParallax";
import { Link } from "@/navigation";

export type PostItemProps = {
  post: Omit<Post, "content"> & { minutes: number };
  isExternal?: boolean;
  classNames?: string;
  style?: CSSProperties;
  enterStep?: number;
};

export const PostItem = ({
  post,
  isExternal = false,
  classNames,
  style,
  enterStep = 0,
}: PostItemProps) => {
  const t = useTranslations("home");
  const readingTime = Math.max(1, post.minutes);
  const parsedDate = dayjs(post.date).tz(DEFAULT_TIME_ZONE);
  const isoDate = parsedDate.format("YYYY-MM-DD");
  const formattedDate = formatMonthDay(isoDate);

  return (
    <li {...routeEnterProps("item", enterStep, style)} className={classNames}>
      <Link
        href={`/posts/${post.slug}`}
        className="group block py-2 focus-visible:outline-1 focus-visible:outline-offset-3 focus-visible:outline-[var(--bh-item-hover)]"
      >
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h3 className="inline-flex items-center gap-1.5 text-[16px] leading-snug font-medium text-[var(--bh-item)] transition-colors group-hover:text-[var(--bh-item-hover)]">
            <span>{post.title}</span>
            {isExternal && (
              <TablerExternalLink
                className="size-3.5 shrink-0 text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-item-hover)]"
                aria-hidden="true"
              />
            )}
          </h3>

          <span className="inline-flex items-baseline gap-1.5 text-[13px] whitespace-nowrap tabular-nums text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-muted-hover)]">
            <Tooltip content={isoDate}>
              <time dateTime={isoDate}>{formattedDate}</time>
            </Tooltip>
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
            <span>{t("readingTime", { minutes: readingTime })}</span>
          </span>
        </div>

        {post.excerpt?.trim() && (
          <p className="mt-0.5 line-clamp-1 text-[13px] leading-[1.4] text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-muted-hover)]">
            {post.excerpt}
          </p>
        )}
      </Link>
    </li>
  );
};
