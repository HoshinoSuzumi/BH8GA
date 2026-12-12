import { fetchCardDesigns } from "@/app/actions/card";
import { toSignedBlobUrl } from "@/lib/blob";

export async function getVisibleCards() {
  const designs = await fetchCardDesigns();
  const cards = await Promise.all(
    designs
      .filter((card) => card.status !== "disabled")
      .map(async (card) => ({ ...card, image_url: await toSignedBlobUrl(card.image) })),
  );
  return { cards, generatedAt: Date.now() };
}
