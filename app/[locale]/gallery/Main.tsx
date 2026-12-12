"use client";

import { Chip } from "@heroui/react";
import Image from "next/image";
import { Footer } from "@/components/Footer";
import { noto_sc, saira } from "@/app/[locale]/fonts";
import { useTranslations } from "next-intl";
import { useState } from "react";
import useSWR from "swr";
import { CardDesignWithImageUrl } from "@/app/actions/types";
import { CardDetail } from "@/components/CardDetail";

const QSLDesign = ({ card }: { card: CardDesignWithImageUrl }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        aria-label={`查看卡片 ${card.name || card.no}`}
        className="relative aspect-[14/9] w-full cursor-zoom-in rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        type="button"
        onClick={() => setIsOpen(true)}
      >
        <span className="absolute top-1 right-2 z-10">
          <Chip className="border border-white/50" color="accent" size="sm" variant="primary">
            <Chip.Label className="font-medium text-white drop-shadow">
              #{card.no || "N/A"}
            </Chip.Label>
          </Chip>
        </span>
        <Image
          alt={card.name || "QSL Image"}
          className="rounded-lg object-cover shadow-lg"
          fill
          sizes="(max-width: 639px) 100vw, (max-width: 1024px) 50vw, 468px"
          unoptimized
          src={card.image_url}
        />
      </button>
      <CardDetail card={card} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
};

function Postmark() {
  return (
    <svg
      aria-hidden="true"
      className="w-24 shrink-0 -rotate-6 text-amber-600/80 sm:w-32 dark:text-amber-400/80"
      viewBox="0 0 148 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {[28, 39, 50].map((height) => (
        <path key={height} d={`M3 ${height} q12 -6 24 0 t24 0 t24 0`} />
      ))}
      <circle cx="107" cy="40" r="36" />
      <circle cx="107" cy="40" r="31" strokeDasharray="1 4" />
      <path d="M84 33h46m-46 16h46M93 29l10-11 9 11m-4-5 5-5 8 10m-22 26q8 7 16 0m-12 5q4 3 8 0" />
      <text
        x="107"
        y="46"
        textAnchor="middle"
        fill="currentColor"
        stroke="none"
        fontWeight="700"
        fontSize="14"
        letterSpacing="1"
      >
        BH8GA
      </text>
    </svg>
  );
}

export const Main = ({
  initialCards,
  generatedAt,
}: {
  initialCards: CardDesignWithImageUrl[];
  generatedAt: number;
}) => {
  const t = useTranslations();
  const { data: cards = initialCards } = useSWR<CardDesignWithImageUrl[]>(
    "/api/card/design",
    async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.statusText);
      return res.json();
    },
    {
      fallbackData: initialCards,
      // Keep the original image requests in flight while the signed URLs are fresh.
      revalidateOnMount: Date.now() - generatedAt > 15 * 60 * 1000,
      refreshInterval: 30 * 60 * 1000,
    },
  );

  const visibleCards = cards.filter((card) => card.status !== "disabled");

  return (
    <main className={`mx-auto min-h-screen max-w-5xl px-4 py-16 sm:px-8 ${noto_sc.className}`}>
      <header
        className={`flex items-center justify-between gap-3 py-5 sm:pt-10 sm:pb-7 ${saira.className}`}
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("gallery.title")}</h1>
          {visibleCards && (
            <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
              {t("home.my_qsl_count", { count: visibleCards.length })}
            </span>
          )}
        </div>
        <Postmark />
      </header>
      <div className="space-y-12">
        {visibleCards.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xl font-semibold">{t("gallery.empty")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6">
            {visibleCards.map((card) => (
              <QSLDesign card={card} key={card.id} />
            ))}
          </div>
        )}
        <Footer />
      </div>
    </main>
  );
};
