import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/auth-guards";
import { getAdminNowData } from "@/lib/now-store";
import { NowManager } from "./NowManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.now"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");
  const initialData = await getAdminNowData();
  return <NowManager initialData={initialData} />;
}
