"use client";

import useSWR from "swr";
import type { CardDesignWithImageUrl } from "@/app/actions/types";

export type CardSnapshot = { cards: CardDesignWithImageUrl[]; generatedAt: number };

export function useVisibleCards({ cards, generatedAt }: CardSnapshot) {
  const { data } = useSWR<CardDesignWithImageUrl[]>(
    "/api/card/design",
    async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(response.statusText);
      return response.json();
    },
    {
      fallbackData: cards,
      // Signed URLs last an hour. Keep fresh server-rendered requests in flight.
      revalidateOnMount: Date.now() - generatedAt > 15 * 60 * 1000,
      refreshInterval: 30 * 60 * 1000,
      revalidateOnFocus: false,
    },
  );
  return (data ?? cards).filter((card) => card.status !== "disabled");
}
