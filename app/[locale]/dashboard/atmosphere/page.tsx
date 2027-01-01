import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/auth-guards";
import { getAdminAtmosphere } from "@/lib/atmosphere-store";
import AtmosphereManager from "./AtmosphereManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.atmosphere"))("title") };
}

export default async function Page() {
  await requireAdminPage("/");
  const config = await getAdminAtmosphere();
  if (!config) return null;
  return <AtmosphereManager initialConfig={config} />;
}
