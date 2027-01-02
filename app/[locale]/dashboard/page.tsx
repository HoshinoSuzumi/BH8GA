import { getTranslations } from "next-intl/server";
import { Link } from "@/navigation";
import { getAllPosts } from "@/app/actions/posts";
import { fetchAllCardDesigns } from "@/app/actions/card";
import { requireAdminPage } from "@/lib/auth-guards";
import { adminProjects } from "@/lib/project-store";
import { getAdminAtmosphere } from "@/lib/atmosphere-store";
import { getAdminCommunitySummary } from "@/lib/admin-community-store";
import { getAdminNowSummary } from "@/lib/now-store";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { Tooltip } from "@/components/Tooltip";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerId from "@/components/Icons/TablerId";
import TablerClock from "@/components/Icons/TablerClock";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import TablerCards from "@/components/Icons/TablerCards";
import TablerArrowsExchange from "@/components/Icons/TablerArrowsExchange";
import TablerSnowflake from "@/components/Icons/TablerSnowflake";
import TablerMessageCircle from "@/components/Icons/TablerMessageCircle";
import TablerUsers from "@/components/Icons/TablerUsers";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.overview"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");

  const [t, tPosts, postsRes, projectsRes, cardsRes, atmosphereRes, communityRes, nowRes] =
    await Promise.all([
      getTranslations("dash.overview"),
      getTranslations("dash.posts"),
      getAllPosts().catch(() => null),
      adminProjects().catch(() => null),
      fetchAllCardDesigns().catch(() => null),
      getAdminAtmosphere().catch(() => null),
      getAdminCommunitySummary().catch(() => null),
      getAdminNowSummary().catch(() => null),
    ]);

  const posts = postsRes ?? [];
  const publishedPosts = posts.filter((p) => p.status === "published").length;
  const draftPosts = posts.length - publishedPosts;
  const recentPosts = posts.slice(0, 5);

  const projects = projectsRes ?? [];
  const visibleProjects = projects.filter((p) => !p.hidden).length;

  const cards = cardsRes ?? [];
  const enabledCards = cards.filter((c) => c.status === "enabled").length;

  const snowOn = Boolean(atmosphereRes?.snowfall.enabled);
  const rainOn = Boolean(atmosphereRes?.rain.enabled);
  const atmosphereActive = snowOn || rainOn;
  const atmosphereSummary =
    snowOn && rainOn
      ? t("stats.atmosphere_both")
      : snowOn
        ? t("stats.atmosphere_snow")
        : rainOn
          ? t("stats.atmosphere_rain")
          : t("stats.atmosphere_clear");

  const modules = [
    {
      href: "/dashboard/posts",
      title: t("posts.title"),
      description: t("posts.description"),
      badge: postsRes ? String(posts.length) : undefined,
      icon: TablerArticle,
    },
    {
      href: "/dashboard/comments",
      title: t("comments.title"),
      description: t("comments.description"),
      badge: communityRes ? String(communityRes.totalComments) : undefined,
      icon: TablerMessageCircle,
    },
    {
      href: "/dashboard/users",
      title: t("users.title"),
      description: t("users.description"),
      badge: communityRes ? String(communityRes.totalUsers) : undefined,
      icon: TablerUsers,
    },
    {
      href: "/dashboard/now",
      title: t("now.title"),
      description: t("now.description"),
      badge: nowRes ? String(nowRes.total) : undefined,
      icon: TablerClock,
    },
    {
      href: "/dashboard/projects",
      title: t("projects.title"),
      description: t("projects.description"),
      badge: projectsRes ? String(projects.length) : undefined,
      icon: TablerBoxSeam,
    },
    {
      href: "/dashboard/bio",
      title: t("bio.title"),
      description: t("bio.description"),
      badge: "ZH · EN",
      icon: TablerId,
    },
    {
      href: "/dashboard/send-card",
      title: t("send_card.title"),
      description: t("send_card.description"),
      icon: TablerMailFast,
    },
    {
      href: "/dashboard/card-designs",
      title: t("card_designs.title"),
      description: t("card_designs.description"),
      badge: cardsRes ? String(cards.length) : undefined,
      icon: TablerCards,
    },
    {
      href: "/dashboard/exchanges",
      title: t("exchanges.title"),
      description: t("exchanges.description"),
      icon: TablerArrowsExchange,
    },
    {
      href: "/dashboard/atmosphere",
      title: t("atmosphere.title"),
      description: t("atmosphere.description"),
      activeDot: atmosphereActive,
      icon: TablerSnowflake,
    },
  ];

  return (
    <div className="space-y-8">
      <DashboardPageHeader
        eyebrow={t("eyebrow")}
        title={t("page_title")}
        description={t("subtitle")}
        actions={
          <>
            <Link
              href="/"
              prefetch
              className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] px-3 text-[13px] font-medium text-[var(--bh-item)] transition-colors hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
            >
              <span>{t("visit_site")}</span>
              <TablerArrowUpRight
                aria-hidden="true"
                className="size-[14px] text-[var(--bh-muted)] transition-transform duration-150 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] group-hover:text-[var(--bh-item-hover)]"
              />
            </Link>
            <Link
              href="/dashboard/posts/new"
              prefetch
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--bh-signal)] px-3.5 text-[13px] font-medium text-[var(--bh-bg)] transition-opacity hover:opacity-88 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
            >
              <TablerPlus aria-hidden="true" className="size-[15px]" />
              <span>{t("new_post")}</span>
            </Link>
          </>
        }
      />

      {/* Live Pulse Strip */}
      <section aria-label={t("page_title")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link
          href="/dashboard/posts"
          prefetch
          className="group flex flex-col justify-between rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 transition-colors hover:border-[var(--bh-line-strong)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">{t("stats.posts")}</span>
            <TablerArticle
              aria-hidden="true"
              className="size-[15px] text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-ink)]"
            />
          </div>
          <div className="mt-3">
            <p className="text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
              {postsRes ? posts.length : "—"}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-[var(--bh-muted)]">
              {t("stats.posts_meta", { published: publishedPosts, draft: draftPosts })}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard/projects"
          prefetch
          className="group flex flex-col justify-between rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 transition-colors hover:border-[var(--bh-line-strong)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">
              {t("stats.projects")}
            </span>
            <TablerBoxSeam
              aria-hidden="true"
              className="size-[15px] text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-ink)]"
            />
          </div>
          <div className="mt-3">
            <p className="text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
              {projectsRes ? projects.length : "—"}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-[var(--bh-muted)]">
              {t("stats.projects_meta", { visible: visibleProjects })}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard/card-designs"
          prefetch
          className="group flex flex-col justify-between rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 transition-colors hover:border-[var(--bh-line-strong)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">{t("stats.cards")}</span>
            <TablerCards
              aria-hidden="true"
              className="size-[15px] text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-ink)]"
            />
          </div>
          <div className="mt-3">
            <p className="text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-[var(--bh-ink)]">
              {cardsRes ? cards.length : "—"}
            </p>
            <p className="mt-1.5 text-xs tabular-nums text-[var(--bh-muted)]">
              {t("stats.cards_meta", { enabled: enabledCards })}
            </p>
          </div>
        </Link>

        <Link
          href="/dashboard/atmosphere"
          prefetch
          className="group flex flex-col justify-between rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 transition-colors hover:border-[var(--bh-line-strong)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--bh-muted)]">
              {t("stats.atmosphere")}
            </span>
            <TablerSnowflake
              aria-hidden="true"
              className="size-[15px] text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-ink)]"
            />
          </div>
          <div className="mt-3">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${
                  atmosphereActive ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
                }`}
              />
              <p className="truncate text-[15px] leading-snug font-semibold text-[var(--bh-ink)]">
                {atmosphereActive ? "ON" : "OFF"}
              </p>
            </div>
            <p className="mt-1.5 truncate text-xs text-[var(--bh-muted)]">{atmosphereSummary}</p>
          </div>
        </Link>
      </section>

      {/* Modules Grid */}
      <section aria-labelledby="dash-modules-heading" className="space-y-3.5">
        <h2
          id="dash-modules-heading"
          className="font-mono text-[11px] font-medium tracking-[0.06em] uppercase text-[var(--bh-muted)]"
        >
          {t("modules_heading")}
        </h2>
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                prefetch
                className="dash-module-card flex h-full flex-col justify-between p-4.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="dash-module-card__icon flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] text-[var(--bh-ink-2)]">
                    <Icon aria-hidden="true" className="size-[18px]" />
                  </span>
                  <div className="flex items-center gap-2">
                    {mod.activeDot && (
                      <span aria-hidden="true" className="size-2 rounded-full bg-[var(--bh-rx)]" />
                    )}
                    {mod.badge !== undefined && (
                      <span className="rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-[var(--bh-muted)]">
                        {mod.badge}
                      </span>
                    )}
                    <TablerArrowUpRight
                      aria-hidden="true"
                      className="dash-module-card__arrow size-[15px] text-[var(--bh-muted)]"
                    />
                  </div>
                </div>
                <div className="mt-4">
                  <h3 className="dash-module-card__title text-[15px] font-semibold tracking-[-0.01em] text-[var(--bh-ink)]">
                    {mod.title}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-[var(--bh-muted)]">
                    {mod.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Writing */}
      {recentPosts.length > 0 && (
        <section aria-labelledby="dash-recent-posts-heading" className="space-y-3.5">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="dash-recent-posts-heading"
              className="font-mono text-[11px] font-medium tracking-[0.06em] uppercase text-[var(--bh-muted)]"
            >
              {t("recent_posts")}
            </h2>
            <Link
              href="/dashboard/posts"
              prefetch
              className="group inline-flex items-center gap-1 text-xs text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-item-hover)]"
            >
              <span>{t("view_all_posts")}</span>
              <TablerArrowRight
                aria-hidden="true"
                className="size-[13px] transition-transform duration-150 group-hover:translate-x-[2px]"
              />
            </Link>
          </div>

          <ul className="divide-y divide-[var(--bh-line)] overflow-hidden rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)]">
            {recentPosts.map((post) => {
              const isPublished = post.status === "published";
              return (
                <li key={post.id}>
                  <Link
                    href={`/dashboard/posts/${post.id}`}
                    prefetch
                    className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[var(--bh-subtle)]/70 focus-visible:outline-1 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--bh-ink)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Tooltip content={isPublished ? tPosts("published") : tPosts("draft")}>
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            isPublished ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
                          }`}
                        />
                      </Tooltip>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-[var(--bh-ink)] transition-colors group-hover:text-[var(--bh-item-hover)]">
                          {post.title}
                        </p>
                        <p className="truncate font-mono text-[11.5px] text-[var(--bh-muted)]">
                          /{post.slug}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 py-0.5 text-[11px] text-[var(--bh-ink-2)] sm:inline-block">
                        {isPublished ? tPosts("published") : tPosts("draft")}
                      </span>
                      <time
                        dateTime={new Date(post.update_at).toISOString()}
                        className="text-xs tabular-nums text-[var(--bh-muted)]"
                      >
                        {dayjs(post.update_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
                      </time>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
