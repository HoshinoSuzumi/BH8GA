import { getTranslations, setRequestLocale } from "next-intl/server";
import { getPublishedPosts } from "@/app/actions/posts";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { Footer } from "@/components/Footer";
import { PostsIndex, type PostSummary } from "@/components/PostsIndex";
import { estimateReadingTime } from "@/lib/estimateReadingTime";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home.blog");
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, posts] = await Promise.all([getTranslations("home.blog"), getPublishedPosts()]);

  const summaries: PostSummary[] = posts.map(({ content, ...post }) => ({
    ...post,
    minutes: Math.max(1, estimateReadingTime(content)),
    year: dayjs(post.date).tz(DEFAULT_TIME_ZONE).year(),
  }));

  return (
    <main className="mx-auto min-h-screen max-w-[44rem] overflow-x-clip px-5 pt-24 pb-16 sm:px-6 sm:pt-28">
      <header data-route-enter="header">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--bh-ink)] sm:text-[24px]">
          {t("title")}
        </h1>
      </header>

      <div className="mt-5">
        <PostsIndex posts={summaries} />
      </div>

      <Footer />
    </main>
  );
}
