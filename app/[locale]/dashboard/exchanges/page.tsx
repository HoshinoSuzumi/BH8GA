import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/auth-guards";
import { Link } from "@/navigation";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import TablerArrowsExchange from "@/components/Icons/TablerArrowsExchange";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.exchange"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");
  const t = await getTranslations("dash.exchange");

  return (
    <div className="max-w-3xl">
      <DashboardPageHeader title={t("page_title")} description={t("subtitle")} />

      <div className="flex flex-col items-center rounded-xl border border-dashed border-[var(--bh-line-strong)] bg-[var(--bh-surface)] px-6 py-14 text-center">
        <span className="flex size-11 items-center justify-center rounded-xl border border-[var(--bh-line)] bg-[var(--bh-subtle)] text-[var(--bh-ink-2)]">
          <TablerArrowsExchange aria-hidden="true" className="size-[22px]" />
        </span>
        <h2 className="mt-4 text-[15px] font-semibold text-[var(--bh-ink)]">{t("empty_title")}</h2>
        <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[var(--bh-muted)]">
          {t("empty_description")}
        </p>
        <Link
          href="/dashboard/card-designs"
          prefetch
          className="group mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-3.5 text-[13px] font-medium text-[var(--bh-ink)] transition-colors hover:border-[var(--bh-line-strong)] hover:bg-[var(--bh-surface)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
        >
          <span>{t("manage_designs")}</span>
          <TablerArrowRight
            aria-hidden="true"
            className="size-[14px] text-[var(--bh-muted)] transition-transform duration-150 group-hover:translate-x-[2px] group-hover:text-[var(--bh-ink)]"
          />
        </Link>
      </div>
    </div>
  );
}
