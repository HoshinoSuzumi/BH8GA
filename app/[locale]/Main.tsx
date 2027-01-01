"use client";

import TablerBrandGithub from "@/components/Icons/TablerBrandGithub";
import TablerBrandBilibili from "@/components/Icons/TablerBrandBilibili";
import TablerBrandSteam from "@/components/Icons/TablerBrandSteam";
import TablerLivePhoto from "@/components/Icons/TablerLivePhoto";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import type { Post } from "@/app/actions/posts";
import { Footer } from "@/components/Footer";
import { Tooltip } from "@/components/Tooltip";
import { formatPostDate } from "@/lib/formatDate";
import { routeEnterProps } from "@/lib/routeParallax";
import { Link } from "@/navigation";
import HomeHero from "./HomeHero";
import styles from "./Home.module.scss";

export type RecentPost = Pick<Post, "slug" | "title" | "date"> & {
  minutes: number;
  tags: string[];
};

function MusicNoteIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
      <path d="M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
      <path d="M9 17v-13h10v13" />
      <path d="M9 8h10" />
    </svg>
  );
}

function FindMeSection() {
  const t = useTranslations("home");
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicMounted, setMusicMounted] = useState(false);

  // Preload Apple Music embed shortly after initial paint so opening is instant.
  useEffect(() => {
    const mount = () => setMusicMounted(true);
    if ("requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(mount, { timeout: 800 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = globalThis.setTimeout(mount, 250);
    return () => globalThis.clearTimeout(timer);
  }, []);

  const socials = [
    {
      label: "GitHub",
      href: "https://github.com/HoshinoSuzumi",
      Icon: TablerBrandGithub,
    },
    {
      label: t("bilibili"),
      href: "https://space.bilibili.com/158985588",
      Icon: TablerBrandBilibili,
    },
    {
      label: "Steam",
      href: "https://steamcommunity.com/id/Hoshino_suzumi/",
      Icon: TablerBrandSteam,
    },
    {
      label: t("photos"),
      href: "https://lens.bh8.ga",
      Icon: TablerLivePhoto,
    },
  ] as const;

  const toggleMusic = () => {
    setMusicMounted(true);
    setMusicOpen((prev) => !prev);
  };

  return (
    <section aria-labelledby="find-me-heading" className={styles.section}>
      <h2 id="find-me-heading" {...routeEnterProps("meta", 1)} className={styles.sectionTitle}>
        {t("find_me")}
      </h2>

      <nav aria-label={t("find_me")} {...routeEnterProps("item", 2)} className={styles.socialRow}>
        {socials.map(({ label, href, Icon }) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.socialLink}
          >
            <Icon aria-hidden="true" className={styles.socialIcon} />
            <span>{label}</span>
          </a>
        ))}

        <button
          type="button"
          onClick={toggleMusic}
          aria-expanded={musicOpen}
          aria-controls="home-music-drawer"
          className={styles.socialLink}
        >
          <MusicNoteIcon className={styles.socialIcon} />
          <span>{t("recently_songs")}</span>
          <svg
            aria-hidden="true"
            className={styles.inlineChevron}
            data-open={musicOpen}
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </nav>

      <div
        id="home-music-drawer"
        className={styles.playlistDrawer}
        data-open={musicOpen}
        aria-hidden={!musicOpen}
        inert={!musicOpen || undefined}
      >
        <div className={styles.playlistInner}>
          <div className={styles.playlistEmbed}>
            {musicMounted && (
              <iframe
                title={t("recently_songs")}
                allow="autoplay *; encrypted-media *;"
                height="450"
                loading="eager"
                sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
                src="https://embed.music.apple.com/cn/playlist/%E5%96%9C%E7%88%B1%E7%9A%84%E6%AD%8C%E6%9B%B2/pl.u-m6UzgB883a"
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function RecentArticles({ posts, currentYear }: { posts: RecentPost[]; currentYear: number }) {
  const t = useTranslations("home");

  if (!posts.length) {
    return (
      <p {...routeEnterProps("meta", 4)} className={styles.empty}>
        {t("blog.empty")}
      </p>
    );
  }

  return (
    <ul className={styles.articles}>
      {posts.map((post, index) => {
        const isoDate = post.date.slice(0, 10);
        const shortDate = formatPostDate(isoDate, currentYear);
        return (
          <li key={post.slug} {...routeEnterProps("item", 4 + index)}>
            <Link href={`/posts/${post.slug}`} className={styles.articleRow}>
              <span className={styles.articleTitle}>{post.title}</span>
              <Tooltip content={isoDate}>
                <time className={styles.articleDate} dateTime={isoDate}>
                  {shortDate}
                </time>
              </Tooltip>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function Main({
  bioHtml,
  posts,
  portfolio,
  currentYear,
}: {
  bioHtml: string;
  posts: RecentPost[];
  portfolio: ReactNode;
  currentYear: number;
}) {
  const t = useTranslations("home");

  return (
    <main className={styles.page}>
      <HomeHero bioHtml={bioHtml} />

      <FindMeSection />

      <section aria-labelledby="recent-posts-heading" className={styles.section}>
        <div {...routeEnterProps("meta", 3)} className={styles.sectionHeader}>
          <h2 id="recent-posts-heading" className={styles.sectionTitle}>
            {t("latest")}
          </h2>
          <Link href="/posts" className={styles.sectionAction}>
            <span>{t("all_posts")}</span>
            <TablerArrowRight aria-hidden="true" className={styles.actionArrow} />
          </Link>
        </div>
        <RecentArticles posts={posts} currentYear={currentYear} />
      </section>

      {portfolio}

      <Footer />
    </main>
  );
}
