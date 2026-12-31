"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { Post } from "@/app/actions/posts";
import { PostItem } from "@/components/PostItem";

export type PostSummary = Omit<Post, "content"> & {
  minutes: number;
  year: number;
};

export function PostsIndex({ posts }: { posts: PostSummary[] }) {
  const t = useTranslations("home.blog");

  const groupedByYear = useMemo(() => {
    const groups = new Map<number, PostSummary[]>();
    for (const post of posts) {
      const bucket = groups.get(post.year);
      if (bucket) {
        bucket.push(post);
      } else {
        groups.set(post.year, [post]);
      }
    }
    return Array.from(groups.entries()).sort(([yearA], [yearB]) => yearB - yearA);
  }, [posts]);

  if (posts.length === 0) {
    return <p className="py-12 text-sm text-[var(--bh-muted)]">{t("empty")}</p>;
  }

  return (
    <div className="space-y-10 pt-1 sm:space-y-12">
      {groupedByYear.map(([year, yearPosts]) => (
        <section
          key={year}
          aria-labelledby={`archive-year-${year}`}
          className="relative pt-9 sm:pt-12"
        >
          <h2
            id={`archive-year-${year}`}
            className="pointer-events-none absolute -top-1 -left-1 -z-10 select-none text-[5.75rem] leading-none font-bold tracking-[-0.04em] tabular-nums text-[var(--bh-year-watermark)] sm:-top-2 sm:-left-3 sm:text-[7.5rem]"
          >
            {year}
          </h2>
          <ul className="relative z-0 flex flex-col">
            {yearPosts.map((post) => (
              <PostItem key={post.slug} post={post} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
