import { getTranslations } from "next-intl/server";

export default async function Page() {
  const t = await getTranslations("dash.exchange");

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">{t("page_title")}</h1>
      <p className="text-sm text-neutral-500">{t("empty")}</p>
    </div>
  );
}
