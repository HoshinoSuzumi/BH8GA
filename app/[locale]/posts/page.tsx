import { noto_sc, rubik } from "@/app/[locale]/fonts";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PostItem } from "@/components/PostItem";
import { getPublishedPosts } from "@/app/actions/posts";
import { estimateReadingTime } from "@/lib/estimateReadingTime";
import groupBy from "@/lib/groupBy";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { Breads } from "@/components/Breads";
import { Footer } from "@/components/Footer";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("home.blog");
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  setRequestLocale((await params).locale);
  const t = await getTranslations("home.blog");
  const posts = await getPublishedPosts();
  const groupedPosts = groupBy(posts, (p) => dayjs(p.date).tz(DEFAULT_TIME_ZONE).year());

  return (
    <div className={"min-h-screen py-16 relative"}>
      <div className={`container xl:max-w-[762px] p-4 md:p-0 md:pt-8 space-y-12`}>
        <div className={`pt-6 md:pt-12 pl-2 ${rubik.className}`}>
          <Breads breadcrumbs={[{ name: t("home"), href: "/" }, { name: t("title") }]} />
          <h1 className={"pt-4 sm:max-w-[80%] opacity-90 font-bold text-4xl"}>
            {t("posts_archive")}
          </h1>
        </div>

        <div className={`space-y-12`}>
          {Object.entries(groupedPosts)
            .sort(([year1], [year2]) => Number(year2) - Number(year1))
            .map(([year, posts]) => (
              <div className={"space-y-4"} key={year}>
                <h2 className={`text-2xl font-bold mt-8 pl-2 ${noto_sc.className}`}>{year}</h2>
                <ul className={""}>
                  {posts.map(({ content, ...post }) => (
                    <PostItem
                      key={post.slug}
                      post={{ ...post, minutes: estimateReadingTime(content) }}
                    />
                  ))}
                </ul>
              </div>
            ))}
          <Footer />
        </div>
      </div>
    </div>
  );
}
