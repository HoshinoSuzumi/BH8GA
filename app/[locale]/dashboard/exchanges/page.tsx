import { getTranslations } from "next-intl/server";
import { saira } from "@/app/[locale]/fonts";

export default async function Page() {
  const t = await getTranslations("dash.exchange");

  return (
    <div>
      <h1 className={`text-2xl font-semibold mb-4 ${saira.className}`}>{t("page_title")}</h1>
      <p className="text-sm text-neutral-500">{t("empty")}</p>
    </div>
  );
}
