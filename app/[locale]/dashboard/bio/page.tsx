import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/auth-guards";
import { resolveHomeBioLocale } from "@/lib/bio";
import { getAdminHomeBio } from "@/lib/bio-store";
import { renderPostMarkdown } from "@/lib/md2html";
import BioManager from "./BioManager";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.bio"))("title") };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await requireAdminPage("/");
  const { locale } = await params;
  const bio = await getAdminHomeBio();
  if (!bio) redirect("/");

  const [zhRendered, enRendered] = await Promise.all([
    renderPostMarkdown(bio.zh),
    renderPostMarkdown(bio.en),
  ]);

  return (
    <BioManager
      initialBio={bio}
      initialLocale={resolveHomeBioLocale(locale)}
      initialPreviewHtml={{
        zh: zhRendered.html,
        en: enRendered.html,
      }}
    />
  );
}
