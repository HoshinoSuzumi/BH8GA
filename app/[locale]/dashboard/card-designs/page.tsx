import Main from "@/app/[locale]/dashboard/card-designs/Main";
import { requireAdminPage } from "@/lib/auth-guards";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.cards"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");
  return <Main />;
}
