import { Main } from "@/app/[locale]/gallery/Main";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  const t = await getTranslations("gallery");
  return { title: t("title"), description: t("subtitle", { callsign: "BH8GA" }) };
}

export default function Page() {
  return <Main />;
}
