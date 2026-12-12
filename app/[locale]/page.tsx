import Main from "./Main";
import { getPublishedPosts } from "@/app/actions/posts";
import { estimateReadingTime } from "@/lib/estimateReadingTime";

export const dynamic = "force-dynamic";

export default async function Home() {
  const posts = await getPublishedPosts();
  const latest = posts.slice(0, 5).map(({ title, slug, date, content }) => ({
    title,
    slug,
    date,
    minutes: Math.max(1, estimateReadingTime(content)),
  }));
  return <Main posts={latest} />;
}
