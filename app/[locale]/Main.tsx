"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Suspense, use, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import type { Post } from "@/app/actions/posts";
import type { CardDesignWithImageUrl } from "@/app/actions/types";
import { Footer } from "@/components/Footer";
import TablerCards from "@/components/Icons/TablerCards";
import { Link } from "@/navigation";
import HomeHero from "./HomeHero";
import { saira } from "./fonts";
import styles from "./Home.module.scss";

const projects = [
  ["chronoframe", "https://chronoframe.bh8.ga/"],
  ["ctfever", "https://c5r.app/"],
  ["hamset", "https://ham-dev.c5r.app/"],
] as const;

function Arrow({ external = false }: { external?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      <path d={external ? "M5 19 19 5M6 5h13v13" : "M3 12h17m-7-7 7 7-7 7"} />
    </svg>
  );
}

function CardShelf() {
  const t = useTranslations();
  const { data } = useSWR<CardDesignWithImageUrl[]>("/api/card/design", async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.statusText);
    return response.json();
  });
  const cards = data?.filter((card) => card.status !== "disabled");

  return (
    <Link href="/gallery" className={styles.shelf}>
      <div className={styles.heading}>
        <h2>{t("gallery.title")}</h2>
      </div>
      <div className={styles.stack}>
        {cards?.length ? (
          cards
            .slice(-2)
            .map((card) => (
              <Image
                key={card.id}
                className={styles.card}
                src={card.image_url}
                alt={card.name || ""}
                width={280}
                height={180}
                unoptimized
              />
            ))
        ) : (
          <Image src="/assets/hero-plane.svg" alt="" width={84} height={72} />
        )}
      </div>
      <div className={styles.cardInfo}>
        <span>
          <TablerCards aria-hidden="true" />
          {cards && t("home.my_qsl_count", { count: cards.length })}
        </span>
        <span>
          {t("gallery.viewAll")} <Arrow />
        </span>
      </div>
    </Link>
  );
}

function Playlist() {
  const t = useTranslations("home");
  const [loaded, setLoaded] = useState(false);
  return (
    <details
      className={styles.playlist}
      onToggle={(event) => {
        if (event.currentTarget.open) setLoaded(true);
      }}
    >
      <summary>
        <span className={styles.record} aria-hidden="true" />
        <span>
          {t("recently_songs")}
          <small className={saira.className}>Apple Music</small>
        </span>
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      {loaded && (
        <iframe
          title={t("recently_songs")}
          allow="autoplay *; encrypted-media *;"
          height="420"
          sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
          src="https://embed.music.apple.com/cn/playlist/%E5%96%9C%E7%88%B1%E7%9A%84%E6%AD%8C%E6%9B%B2/pl.u-m6UzgB883a"
        />
      )}
      <a
        href="https://music.apple.com/cn/playlist/喜爱的歌曲/pl.u-m6UzgB883a"
        target="_blank"
        rel="noreferrer"
      >
        Apple Music <Arrow external />
      </a>
    </details>
  );
}

type RecentPost = Pick<Post, "slug" | "title" | "date"> & { minutes: number };

function RecentArticles({ data }: { data: Promise<RecentPost[]> }) {
  const t = useTranslations("home");
  const posts = use(data);
  return (
    <>
      <ul className={styles.articles}>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/posts/${post.slug}`}>
              <time className={saira.className} dateTime={post.date.slice(0, 10)}>
                {post.date.slice(0, 10).replaceAll("-", ".")}
              </time>
              <span>{post.title}</span>
              <small className={styles.duration}>
                <svg
                  aria-hidden="true"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {t("readingTime", { minutes: post.minutes })}
              </small>
              <Arrow />
            </Link>
          </li>
        ))}
      </ul>
      {!posts.length && <p>{t("blog.empty")}</p>}
    </>
  );
}

export default function Main({ posts }: { posts: Promise<RecentPost[]> }) {
  const t = useTranslations("home");
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (motion.matches && !entry.target.matches(":focus-within")) {
          entry.target.animate(
            [
              { opacity: 0, transform: "translateY(20px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
        }
      }
    });
    content.current
      ?.querySelectorAll("section, aside")
      .forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  return (
    <main className="home relative py-16">
      <HomeHero />
      <div ref={content} id="home-content" tabIndex={-1} className={styles.content}>
        <div className={styles.overview}>
          <section>
            <div className={styles.heading}>
              <h2>{t("latest")}</h2>
              <Link href="/posts">
                {t("all_posts")} <Arrow />
              </Link>
            </div>
            <Suspense fallback={null}>
              <RecentArticles data={posts} />
            </Suspense>
          </section>
          <aside>
            <CardShelf />
            <Playlist />
          </aside>
        </div>
        <section>
          <div className={styles.heading}>
            <h2>{t("works")}</h2>
            <a href="https://github.com/HoshinoSuzumi" target="_blank" rel="noreferrer">
              GitHub <Arrow external />
            </a>
          </div>
          <div className={styles.projects}>
            {projects.map(([key, href]) => (
              <a key={key} href={href} target="_blank" rel="noreferrer">
                <div className={styles[key]}>
                  <Image src={`/works/${key}.svg`} alt="" width={360} height={180} />
                </div>
                <h3 className={saira.className}>
                  {t(`proj.${key}.name`)} <Arrow external />
                </h3>
                <p>{t(`proj.${key}.desc`)}</p>
              </a>
            ))}
          </div>
        </section>
        <Footer />
      </div>
    </main>
  );
}
