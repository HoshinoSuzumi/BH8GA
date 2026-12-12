import Main from "./Main";
import { getPublishedPosts } from "@/app/actions/posts";
import { estimateReadingTime } from "@/lib/estimateReadingTime";

export const revalidate = 3600;

async function recentPosts() {
  const posts = await getPublishedPosts(5);
  return posts.map(({ title, slug, date, content }) => ({
    title,
    slug,
    date,
    minutes: Math.max(1, estimateReadingTime(content)),
  }));
}

export default function Home() {
  return <Main posts={recentPosts()} />;
}
