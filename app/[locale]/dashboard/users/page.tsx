import { getTranslations } from "next-intl/server";
import { getAdminUsers } from "@/lib/admin-community-store";
import { requireAdminPage } from "@/lib/auth-guards";
import { UsersManager } from "./UsersManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.users"))("page_title") };
}

export default async function Page() {
  await requireAdminPage("/");
  const initialUsers = await getAdminUsers();
  return <UsersManager initialUsers={initialUsers} />;
}
