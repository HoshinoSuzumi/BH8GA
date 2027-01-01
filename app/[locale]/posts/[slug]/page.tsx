import "@/components/blog/post-prose.scss";
import { cache } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getPublishedPostBySlug, getPublishedPosts, getPublishedSlugs } from "@/app/actions/posts";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { Breads } from "@/components/Breads";
import { Footer } from "@/components/Footer";
import TablerArrowLeft from "@/components/Icons/TablerArrowLeft";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";
import { MiniLink } from "@/components/MiniLink";
import { Tooltip } from "@/components/Tooltip";
import { PostComments } from "@/components/blog/PostComments";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { PostReactions } from "@/components/blog/PostReactions";
import { PostReadingProgress } from "@/components/blog/PostReadingProgress";
import { PostToc } from "@/components/blog/PostToc";
import { isDistinctExcerpt } from "@/components/blog/post-helpers";
import { estimateReadingTime } from "@/lib/estimateReadingTime";
import { formatPostDate } from "@/lib/formatDate";
import { renderPostMarkdown } from "@/lib/md2html";
import { routeEnterProps } from "@/lib/routeParallax";
import { Link } from "@/navigation";

export const revalidate = 3600;

type Params = {
  params: Promise<{
    locale: string;
    slug: string;
  }>;
};

export async function generateStaticParams() {
  if (!process.env.POSTGRES_URL) return [];
  return getPublishedSlugs();
}

const getArticle = cache(async (slug: string) => {
  const post = await getPublishedPostBySlug(slug);
  if (!post) return null;
  const rendered = await renderPostMarkdown(post.content);
  return { ...post, ...rendered };
});

export default async function Post({ params }: Params) {
  const { slug, locale } = await params;
  setRequestLocale(locale);

  const [post, t, tHome] = await Promise.all([
    getArticle(slug),
    getTranslations("home.blog"),
    getTranslations("home"),
  ]);

  if (!post) {
    return (
      <main className="mx-auto flex min-h-screen max-w-[44rem] flex-col items-start justify-center gap-4 px-5 pt-24 pb-16 sm:px-6">
        <p {...routeEnterProps("meta", 0)} className="text-xs tabular-nums text-[var(--bh-muted)]">
          404
        </p>
        <h1
          {...routeEnterProps("header", 1)}
          className="text-2xl font-semibold tracking-tight text-[var(--bh-ink)]"
        >
          {t("post_not_found")}
        </h1>
        <div {...routeEnterProps("item", 2)}>
          <MiniLink href="/posts">
            <TablerArrowLeft aria-hidden="true" className="size-[13px] shrink-0" />
            <span>{t("back_to_posts")}</span>
          </MiniLink>
        </div>
      </main>
    );
  }

  const allPosts = await getPublishedPosts();
  const currentIndex = allPosts.findIndex((item) => item.slug === post.slug);
  const newerPost = currentIndex > 0 ? allPosts[currentIndex - 1] : null;
  const olderPost =
    currentIndex >= 0 && currentIndex < allPosts.length - 1 ? allPosts[currentIndex + 1] : null;

  const readingTime = Math.max(1, estimateReadingTime(post.content));
  const parsedDate = dayjs(post.date).tz(DEFAULT_TIME_ZONE);
  const isoDate = parsedDate.format("YYYY-MM-DD");
  const formattedDate = formatPostDate(isoDate, dayjs().tz().year());
  const fullDateTitle = parsedDate.locale("en").format("dddd, MMMM D, YYYY");
  const hasToc = post.headings.length >= 2;
  const showExcerpt = isDistinctExcerpt(post.excerpt, post.content);
  const metaStep = showExcerpt ? 3 : 2;
  const mobileTocStep = metaStep + 1;
  const bodyStep = hasToc ? mobileTocStep + 1 : mobileTocStep;

  return (
    <div className="min-h-screen">
      <PostReadingProgress />

      <div className="pt-24 pb-16 sm:pt-28">
        <div
          className={
            hasToc ? "xl:grid xl:grid-cols-[1fr_minmax(0,44rem)_1fr]" : "mx-auto max-w-[44rem]"
          }
        >
          {/* Main centered reading column — aligns cleanly with header max-w-[44rem] */}
          <main
            className={`min-w-0 px-5 sm:px-6 ${
              hasToc ? "mx-auto w-full max-w-[44rem] xl:col-start-2 xl:max-w-none" : ""
            }`}
          >
            <header>
              <div {...routeEnterProps("meta", 0)}>
                <Breads
                  breadcrumbs={[
                    { name: t("home"), href: "/" },
                    { name: t("title"), href: "/posts" },
                  ]}
                />
              </div>

              <h1
                {...routeEnterProps("header", 1)}
                className="mt-4 text-[1.7rem] leading-[1.3] font-semibold tracking-[-0.025em] text-[var(--bh-ink)] sm:text-[1.95rem]"
              >
                {post.title}
              </h1>

              {showExcerpt && (
                <p
                  {...routeEnterProps("meta", 2)}
                  className="mt-2.5 text-[15px] leading-relaxed text-[var(--bh-muted)]"
                >
                  {post.excerpt}
                </p>
              )}

              <div
                {...routeEnterProps("meta", metaStep)}
                className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--bh-muted)]"
              >
                <Tooltip content={fullDateTitle}>
                  <time dateTime={isoDate} className="tabular-nums">
                    {formattedDate}
                  </time>
                </Tooltip>
                <span aria-hidden="true" className="opacity-50">
                  ·
                </span>
                <span className="tabular-nums">
                  {tHome("readingTime", { minutes: readingTime })}
                </span>
              </div>
            </header>

            {/* Mobile / tablet collapsible TOC */}
            {hasToc && (
              <div {...routeEnterProps("meta", mobileTocStep)} className="mt-6 xl:hidden">
                <PostToc headings={post.headings} variant="mobile" />
              </div>
            )}

            {/* Enhanced prose body */}
            <PostContentEnhancer>
              <article
                {...routeEnterProps("body", bodyStep)}
                className="post-prose mt-8 sm:mt-10"
                dangerouslySetInnerHTML={{ __html: post.html }}
              />
            </PostContentEnhancer>

            {/* Minimalist post reactions & comments (client-hydrated to preserve ISR) */}
            {post.reactionsEnabled && <PostReactions slug={post.slug} />}
            {post.commentsEnabled && (
              <PostComments slug={post.slug} withTopDivider={!post.reactionsEnabled} />
            )}

            {/* Clean borderless adjacent post navigation */}
            <nav
              {...routeEnterProps("item", bodyStep + 1)}
              aria-label={t("posts_archive")}
              className="mt-12 border-t border-[var(--bh-line)] pt-7"
            >
              {(olderPost || newerPost) && (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {olderPost ? (
                    <Link
                      href={`/posts/${olderPost.slug}`}
                      className="group flex flex-col gap-1 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-[var(--bh-ink)]"
                    >
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--bh-muted)]">
                        <TablerArrowLeft aria-hidden="true" className="size-[13px] shrink-0" />
                        <span>{t("prev_post")}</span>
                      </span>
                      <span className="line-clamp-2 text-sm font-medium text-[var(--bh-ink)] group-hover:underline decoration-[var(--bh-line-strong)] underline-offset-4">
                        {olderPost.title}
                      </span>
                    </Link>
                  ) : (
                    <div className="hidden sm:block" />
                  )}

                  {newerPost && (
                    <Link
                      href={`/posts/${newerPost.slug}`}
                      className="group flex flex-col gap-1 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-[var(--bh-ink)] sm:items-end sm:text-right"
                    >
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--bh-muted)]">
                        <span>{t("next_post")}</span>
                        <TablerArrowRight aria-hidden="true" className="size-[13px] shrink-0" />
                      </span>
                      <span className="line-clamp-2 text-sm font-medium text-[var(--bh-ink)] group-hover:underline decoration-[var(--bh-line-strong)] underline-offset-4">
                        {newerPost.title}
                      </span>
                    </Link>
                  )}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-5">
                <MiniLink href="/posts">
                  <TablerArrowLeft aria-hidden="true" className="size-[13px] shrink-0" />
                  <span>{t("back_to_posts")}</span>
                </MiniLink>
              </div>
            </nav>

            <Footer />
          </main>

          {/* Quiet floating right-margin TOC on xl+ */}
          {hasToc && (
            <aside className="hidden xl:col-start-3 xl:block xl:pr-6 xl:pl-10">
              <div className="sticky top-28 max-w-[13.5rem]">
                <div {...routeEnterProps("aside", 3)}>
                  <PostToc headings={post.headings} variant="desktop" />
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, locale } = await params;
  setRequestLocale(locale);
  const [post, t] = await Promise.all([getArticle(slug), getTranslations("home.blog")]);

  if (!post) {
    return {
      title: t("post_not_found"),
    };
  }

  const title = post.title || t("post_not_found");

  return {
    title,
    metadataBase: new URL("https://bh8.ga"),
    openGraph: {
      title: `${title} - Timothy Yin`,
      description: post.excerpt || post.html.replace(/<[^>]*>/g, "").slice(0, 200),
      type: "article",
      publishedTime: post.date,
      modifiedTime: post.date,
      tags: post.tags,
    },
    other: {
      "fediverse:creator": "@HoshinoSuzumi@uniiem.com",
    },
  };
}
