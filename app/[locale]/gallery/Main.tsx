"use client";

import { Chip, Spinner } from "@heroui/react";
import Hero from "@/components/Hero";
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
          sizes="(max-width: 1024px) 100vw, (max-width: 1280px) 50vw, 33vw"
          unoptimized
          src={card.image_url}
        />
      </button>
      <CardDetail card={card} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
};

import Image from "next/image";

export const Main = () => {
  const t = useTranslations();
  const { data: cards, error } = useSWR<CardDesignWithImageUrl[]>(
    "/api/card/design",
    (url: string) => fetch(url).then((res) => res.json()),
  );

  const visibleCards = cards?.filter((card) => card.status !== "disabled");

  return (
    <main className="relative min-h-screen py-16">
      <Hero
        title={
          <h1 className={`hero__title ${saira.className}`}>
            <span className="hero__accent">QSL</span>&nbsp;{t("gallery.title")}
          </h1>
        }
        subtitle={
          <p
            className={`mt-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 ${saira.className}`}
          >
            {t("gallery.subtitle", { callsign: "BH8GA" })}
          </p>
        }
      />
      <div
        className={`container space-y-12 p-4 md:p-0 md:pt-8 xl:max-w-[1280px] ${saira.className} ${noto_sc.className}`}
      >
        {error || !cards ? (
          <div className="flex h-48 items-center justify-center">
            {error ? (
              <h1 className="text-xl font-semibold">{t("gallery.empty")}</h1>
            ) : (
              <Spinner aria-label="Loading card designs" size="lg" />
            )}
          </div>
        ) : visibleCards?.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <h1 className="text-xl font-semibold">{t("gallery.empty")}</h1>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 xl:grid-cols-3">
            {visibleCards?.map((card) => (
              <QSLDesign card={card} key={card.id} />
            ))}
          </div>
        )}
        <Footer />
      </div>
    </main>
  );
};
