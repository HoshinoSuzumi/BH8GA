import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Footer } from "@/components/Footer";
import { Link } from "@/navigation";
import { saira, pacifico } from "../fonts";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("home");
  return { title: t("aboutNav"), description: t("intro") };
}

export default async function About({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("home");
  return (
    <main className="mx-auto max-w-3xl px-6 pt-28 pb-16 sm:px-10 sm:pt-40">
      <article className="space-y-7 text-base leading-8 text-neutral-700 dark:text-neutral-300">
        <header className="flex items-center gap-5 sm:gap-7">
          <Image
            src="/avatar.jpg"
            alt=""
            width={88}
            height={88}
            unoptimized
            className="size-16 -rotate-6 rounded-2xl border-4 border-white shadow-md sm:size-22"
          />
          <h1
            className={`${saira.className} text-2xl font-bold tracking-tight text-neutral-900 sm:text-4xl dark:text-white`}
          >
            {t("about", { callsign: "Timothy Yin" })}
            <span className="text-amber-500">.</span>
          </h1>
        </header>
        <p>{t("intro")}</p>
        <p>{t("radio")}</p>
        <div className="border-l-3 border-amber-400 pl-5">
          <h2 lang="en" className={`${pacifico.className} mb-3 text-xl`}>
            Let&apos;s get our hands dirty.
          </h2>
          <p>{t("motto")}</p>
        </div>
        <nav className="flex flex-wrap gap-x-7 gap-y-2 text-sm font-medium underline decoration-amber-400 decoration-2 underline-offset-6 [&_a:hover]:text-amber-600">
          <a href="https://github.com/HoshinoSuzumi">GitHub ↗</a>
          <a href="https://lens.bh8.ga">{t("photos")} ↗</a>
          <Link href="/gallery">{t("my_qsl_faces")} →</Link>
        </nav>
      </article>
      <div className="mt-20">
        <Footer />
      </div>
    </main>
  );
}
