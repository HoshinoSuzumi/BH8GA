"use client";

import ThumbImage from "@/components/ThumbImage";
import { Footer } from "@/components/Footer";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useVisibleCards, type CardSnapshot } from "@/lib/useVisibleCards";
import type { CardDesignWithImageUrl } from "@/app/actions/types";
import { CardDetail } from "@/components/CardDetail";
import { CallsignCwButton } from "@/components/CallsignCwButton";
import TablerMapPin from "@/components/Icons/TablerMapPin";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { routeEnterProps } from "@/lib/routeParallax";

const QSLDesign = ({ card, enterStep }: { card: CardDesignWithImageUrl; enterStep: number }) => {
  const [isOpen, setIsOpen] = useState(false);
  const code = `#${String(card.no || 0).padStart(3, "0")}`;
  const issuedMonth = dayjs(card.create_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM");
  const issuedIso = dayjs(card.create_at).tz(DEFAULT_TIME_ZONE).format("YYYY-MM-DD");

  return (
    <>
      <button
        {...routeEnterProps("item", enterStep)}
        aria-label={`${card.name || "QSL"} ${code}`}
        className="group flex w-full cursor-zoom-in flex-col text-left focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-[var(--bh-ink)]"
        type="button"
        onClick={() => setIsOpen(true)}
      >
        <div className="relative aspect-[14/9] w-full overflow-hidden rounded-xs border border-[var(--bh-line)] bg-[var(--bh-subtle)] transition-colors group-hover:border-[var(--bh-line-strong)]">
          <div data-route-enter="media" className="absolute inset-0">
            <ThumbImage
              thumbhash={card.thumbhash}
              alt={card.name || "QSL Image"}
              className="object-cover transition-opacity duration-200 group-hover:opacity-92"
              fill
              sizes="(min-width: 44rem) 21rem, 100vw"
              unoptimized
              src={card.image_url}
            />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="shrink-0 text-xs tabular-nums text-[var(--bh-muted)]">{code}</span>
            <span className="truncate text-sm text-[var(--bh-item)] transition-colors group-hover:text-[var(--bh-item-hover)]">
              {card.name || "QSL"}
            </span>
          </div>
          <time
            dateTime={issuedIso}
            className="shrink-0 text-xs tabular-nums text-[var(--bh-muted)]"
          >
            {issuedMonth}
          </time>
        </div>
      </button>
      <CardDetail card={card} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
};

export const Main = ({ snapshot }: { snapshot: CardSnapshot }) => {
  const t = useTranslations();
  const visibleCards = useVisibleCards(snapshot);

  return (
    <main className="mx-auto min-h-screen max-w-[44rem] px-5 pt-24 pb-16 sm:px-6 sm:pt-28">
      <header className="space-y-2">
        <h1
          {...routeEnterProps("header", 0)}
          className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--bh-ink)] sm:text-[24px]"
        >
          {t("gallery.title")}
        </h1>
        <div
          {...routeEnterProps("meta", 1)}
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-[var(--bh-muted)]"
        >
          <CallsignCwButton showIcon />
          <span className="inline-flex items-center gap-1.5">
            <TablerMapPin aria-hidden="true" className="size-[14px] shrink-0 opacity-75" />
            <span>OL39</span>
          </span>
        </div>
      </header>

      <div className="mt-8">
        {visibleCards.length === 0 ? (
          <p
            {...routeEnterProps("meta", 2)}
            className="py-16 text-center text-sm text-[var(--bh-muted)]"
          >
            {t("gallery.empty")}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2">
            {visibleCards.map((card, index) => (
              <QSLDesign card={card} enterStep={2 + index} key={card.id} />
            ))}
          </div>
        )}
      </div>

      <Footer />
    </main>
  );
};
