import { getVisibleCards } from "@/lib/visible-cards";
import { Main } from "@/app/[locale]/gallery/Main";
import { getTranslations, setRequestLocale } from "next-intl/server";

export const revalidate = 900;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("gallery");
  return { title: t("title"), description: t("subtitle", { callsign: "BH8GA" }) };
}

export default async function Page({ params }: Props) {
  setRequestLocale((await params).locale);
  return <Main snapshot={await getVisibleCards()} />;
}
