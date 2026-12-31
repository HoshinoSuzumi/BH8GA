import { useTranslations } from "next-intl";

export default function Main() {
  const t = useTranslations("dash.send");

  return (
    <>
      <div>
        <h1 className="mb-4 text-2xl font-semibold">{t("page_title")}</h1>
      </div>
    </>
  );
}
