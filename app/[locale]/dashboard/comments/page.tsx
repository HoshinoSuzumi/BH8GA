import { getTranslations } from "next-intl/server";
import { getAdminCommentsOverview } from "@/lib/admin-community-store";
import { requireAdminPage } from "@/lib/auth-guards";
import { CommentsManager } from "./CommentsManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.comments"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");
  const initialData = await getAdminCommentsOverview();
  return <CommentsManager initialData={initialData} />;
}
