import Main from "@/app/[locale]/dashboard/posts/Main";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.posts"))("page_title") };
}

export default async function Page() {
  return <Main />;
}
