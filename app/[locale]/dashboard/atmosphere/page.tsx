import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getAdminAtmosphere } from "@/lib/atmosphere-store";
import AtmosphereManager from "./AtmosphereManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.atmosphere"))("title") };
}

export default async function Page() {
  const config = await getAdminAtmosphere();
  if (!config) redirect("/");
  return <AtmosphereManager initialConfig={config} />;
}
