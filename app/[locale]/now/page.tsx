import "@/components/blog/post-prose.scss";
import "./now.scss";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { PostContentEnhancer } from "@/components/blog/PostContentEnhancer";
import { Footer } from "@/components/Footer";
import { Tooltip } from "@/components/Tooltip";
import TablerMapPin from "@/components/Icons/TablerMapPin";
import { NowEntryEngagement } from "@/components/now/NowEntryEngagement";
import { NowStatusIcon } from "@/components/now/NowStatusIcon";
import { getSession } from "@/lib/auth-guards";
import { REACTION_TYPES, type NowEntryEngagementSummaryDTO } from "@/lib/engagement-types";
import { formatPostDate } from "@/lib/formatDate";
import { renderPostMarkdown } from "@/lib/md2html";
import { pickNowLocalized } from "@/lib/now";
import { getNowEntriesEngagementMap } from "@/lib/now-engagement-store";
import { getPublicNowData } from "@/lib/now-store";
import { resolveReactionActor, VISITOR_COOKIE_NAME } from "@/lib/reaction-store";
import { routeEnterProps } from "@/lib/routeParallax";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

async function renderInlineFragment(markdown: string): Promise<string> {
  if (!markdown.trim()) return "";
  const rendered = await renderPostMarkdown(markdown);
  return rendered.html;
}

function createEmptyEngagementSummary(entryId: string): NowEntryEngagementSummaryDTO {
  return {
    entryId,
    reactions: REACTION_TYPES.map((type) => ({ type, count: 0, reacted: false })),
    totalReactions: 0,
    commentCount: 0,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("now");
  return {
    title: t("title"),
    description: t("subtitle"),
  };
}

export default async function NowPage({ params }: Props) {
  await connection();
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, { metadata, entries }, session, cookieStore] = await Promise.all([
    getTranslations("now"),
    getPublicNowData(),
    getSession(),
    cookies(),
  ]);

  const { actorKey } = resolveReactionActor({
    sessionUserId: session?.user?.id ?? null,
    guestCookieId: cookieStore.get(VISITOR_COOKIE_NAME)?.value ?? null,
    createGuestIfMissing: false,
  });

  const customStatus = pickNowLocalized(metadata.statusText, locale);
  const statusMarkdown = customStatus || t(`presets.${metadata.statusPreset}`);
  const locationMarkdown = pickNowLocalized(metadata.location, locale);
  const focusMarkdown = pickNowLocalized(metadata.focus, locale);
  const readingMarkdown = pickNowLocalized(metadata.reading, locale);
  const playingMarkdown = pickNowLocalized(metadata.playing, locale);
  const listeningMarkdown = pickNowLocalized(metadata.listening, locale);

  const [
    statusHtml,
    locationHtml,
    focusHtml,
    readingHtml,
    playingHtml,
    listeningHtml,
    renderedEntries,
    engagementMap,
  ] = await Promise.all([
    renderInlineFragment(statusMarkdown),
    renderInlineFragment(locationMarkdown),
    renderInlineFragment(focusMarkdown),
    renderInlineFragment(readingMarkdown),
    renderInlineFragment(playingMarkdown),
    renderInlineFragment(listeningMarkdown),
    Promise.all(
      entries.map(async (entry) => {
        const rendered = await renderPostMarkdown(entry.content);
        return { ...entry, html: rendered.html };
      }),
    ),
    entries.length > 0
      ? getNowEntriesEngagementMap(
          entries.map((entry) => entry.id),
          actorKey,
        )
      : Promise.resolve<Record<string, NowEntryEngagementSummaryDTO>>({}),
  ]);

  const specItems = [
    focusHtml ? { key: "focus", label: t("meta.focus"), html: focusHtml } : null,
    readingHtml ? { key: "reading", label: t("meta.reading"), html: readingHtml } : null,
    playingHtml ? { key: "playing", label: t("meta.playing"), html: playingHtml } : null,
    listeningHtml ? { key: "listening", label: t("meta.listening"), html: listeningHtml } : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  // Pick the most recent timestamp between metadata update and latest timeline entry
  const latestTimestamp = [metadata.updatedAt, entries[0]?.createdAt]
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0];

  const currentYear = dayjs().tz(DEFAULT_TIME_ZONE).year();
  const updatedDisplay = latestTimestamp
    ? formatPostDate(dayjs(latestTimestamp).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD"), currentYear)
    : null;

  const entryYears = new Set(
    renderedEntries.map((entry) => dayjs(entry.createdAt).tz(DEFAULT_TIME_ZONE).year()),
  );
  const showYearHeaders = entryYears.size > 1;
  const timelineStartStep = 2 + specItems.length;

  let timelineStepCursor = timelineStartStep;
  const timelineItems = renderedEntries.map((entry, index) => {
    const parsed = dayjs(entry.createdAt).tz(DEFAULT_TIME_ZONE);
    const year = parsed.year();
    const prevYear =
      index > 0
        ? dayjs(renderedEntries[index - 1].createdAt)
            .tz(DEFAULT_TIME_ZONE)
            .year()
        : null;
    const isNewYear = showYearHeaders && year !== prevYear;
    const yearStep = timelineStepCursor;
    if (isNewYear) {
      timelineStepCursor += 1;
    }
    const entryStep = timelineStepCursor;
    timelineStepCursor += 1;
    return { entry, parsed, year, isNewYear, yearStep, entryStep };
  });

  return (
    <main className="mx-auto min-h-screen max-w-[44rem] px-5 pt-24 pb-16 sm:px-6 sm:pt-28">
      {/* Borderless Editorial Header — matches /gallery, /projects, and /posts */}
      <header className="space-y-2.5">
        <h1
          {...routeEnterProps("header", 0)}
          className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--bh-ink)] sm:text-[24px]"
        >
          {t("title")}
        </h1>

        <PostContentEnhancer externalLinksNewTab>
          <div
            {...routeEnterProps("meta", 1)}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-[13.5px] text-[var(--bh-muted)]"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5 text-[var(--bh-ink-2)]">
                {metadata.statusIcon !== "none" && (
                  <NowStatusIcon
                    icon={metadata.statusIcon}
                    aria-hidden="true"
                    className="size-[14px] shrink-0 text-[var(--bh-muted)]"
                  />
                )}
                <span
                  className="post-prose now-meta-prose"
                  dangerouslySetInnerHTML={{ __html: statusHtml }}
                />
              </span>

              {locationHtml && (
                <span className="inline-flex items-center gap-1">
                  <TablerMapPin aria-hidden="true" className="size-[13.5px] shrink-0 opacity-70" />
                  <span
                    className="post-prose now-meta-prose"
                    dangerouslySetInnerHTML={{ __html: locationHtml }}
                  />
                </span>
              )}
            </div>

            {updatedDisplay && latestTimestamp && (
              <Tooltip
                content={dayjs(latestTimestamp).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD HH:mm")}
              >
                <time
                  dateTime={latestTimestamp}
                  className="text-[12.5px] tabular-nums text-[var(--bh-muted)]"
                >
                  {t("updated_at", { date: updatedDisplay })}
                </time>
              </Tooltip>
            )}
          </div>
        </PostContentEnhancer>
      </header>

      {/* Borderless Editorial Colophon — pure ink-on-paper metadata rows with inline Markdown & badges */}
      {specItems.length > 0 && (
        <section aria-label={t("meta.section_label")} className="mt-9 sm:mt-10">
          <PostContentEnhancer externalLinksNewTab>
            <dl className="space-y-2.5">
              {specItems.map(({ key, label, html }, index) => (
                <div
                  key={key}
                  {...routeEnterProps("meta", 2 + index)}
                  className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-4 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
                >
                  <dt className="text-[13px] leading-[1.65] text-[var(--bh-muted)]">{label}</dt>
                  <dd className="text-[14px] leading-[1.65] text-[var(--bh-ink-2)]">
                    <span
                      className="post-prose now-meta-prose"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </PostContentEnhancer>
        </section>
      )}

      {/* Vertical Editorial Timeline Stream */}
      <section aria-label={t("timeline_label")} className="mt-11 sm:mt-12">
        {timelineItems.length === 0 ? (
          <p
            {...routeEnterProps("meta", timelineStartStep)}
            className="py-6 text-[13.5px] text-[var(--bh-muted)]"
          >
            {t("empty")}
          </p>
        ) : (
          <ol>
            {timelineItems.map(({ entry, parsed, year, isNewYear, yearStep, entryStep }, index) => {
              const isoDate = parsed.format("YYYY-MM-DD");
              const dateLabel = formatPostDate(isoDate, currentYear);
              const timeLabel = parsed.format("HH:mm");
              const hasNext = index < timelineItems.length - 1;
              const isLatest = index === 0;

              const engagement = engagementMap[entry.id] ?? createEmptyEngagementSummary(entry.id);

              return (
                <li key={entry.id} id={`now-${entry.id}`} className="group scroll-mt-24">
                  {isNewYear && (
                    <div className="mb-3 grid grid-cols-[14px_minmax(0,1fr)] items-center gap-x-4 sm:gap-x-5">
                      <span
                        aria-hidden="true"
                        {...routeEnterProps("rail", yearStep)}
                        className="relative flex h-full justify-center"
                      >
                        {index > 0 && (
                          <span className="absolute -top-3 bottom-[-12px] left-1/2 w-px -translate-x-1/2 bg-[var(--bh-line)]" />
                        )}
                      </span>
                      <span
                        {...routeEnterProps("meta", yearStep)}
                        className="font-mono text-[11px] font-medium tracking-[0.06em] tabular-nums text-[var(--bh-muted)]"
                      >
                        {year}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-[14px_minmax(0,1fr)] gap-x-4 sm:gap-x-5">
                    {/* Precision-centered editorial timeline axis */}
                    <div
                      aria-hidden="true"
                      {...routeEnterProps("rail", entryStep)}
                      className="relative flex justify-center"
                    >
                      {hasNext && (
                        <span className="absolute top-[9px] -bottom-[9px] left-1/2 w-px -translate-x-1/2 bg-[var(--bh-line)]" />
                      )}
                      <span className="relative z-10 flex h-[18px] items-center justify-center">
                        {isLatest ? (
                          <span className="flex size-[13px] items-center justify-center rounded-full bg-[var(--bh-bg)] ring-1 ring-[var(--bh-line-strong)]">
                            <span className="size-[5px] rounded-full bg-[var(--bh-ink)]" />
                          </span>
                        ) : (
                          <span className="size-[7px] rounded-full border-[1.5px] border-[var(--bh-line-strong)] bg-[var(--bh-bg)] transition-colors duration-150 group-hover:border-[var(--bh-ink-2)]" />
                        )}
                      </span>
                    </div>

                    <div
                      {...routeEnterProps("item", entryStep)}
                      className={`min-w-0 ${hasNext ? "pb-7" : ""}`}
                    >
                      <div className="flex min-h-[18px] flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--bh-muted)]">
                        <Tooltip content={parsed.format("YYYY-MM-DD HH:mm")}>
                          <time
                            dateTime={entry.createdAt}
                            className="tabular-nums text-[var(--bh-muted)]"
                          >
                            {dateLabel}
                            <span className="ml-1.5 opacity-65">{timeLabel}</span>
                          </time>
                        </Tooltip>

                        {entry.tag && (
                          <span className="inline-flex h-[18px] items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 text-[11px] leading-none font-medium text-[var(--bh-ink-2)]">
                            {entry.tag}
                          </span>
                        )}

                        {entry.location && (
                          <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--bh-muted)]">
                            <TablerMapPin
                              aria-hidden="true"
                              className="size-3 shrink-0 opacity-70"
                            />
                            <span>{entry.location}</span>
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5">
                        <PostContentEnhancer externalLinksNewTab>
                          <div
                            className="post-prose now-entry-prose"
                            dangerouslySetInnerHTML={{ __html: entry.html }}
                          />
                        </PostContentEnhancer>
                      </div>

                      <NowEntryEngagement entryId={entry.id} initial={engagement} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <Footer />
    </main>
  );
}
