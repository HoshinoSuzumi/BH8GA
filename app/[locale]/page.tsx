import Main from "./Main";
import { getPublishedPosts } from "@/app/actions/posts";

export const dynamic = "force-dynamic";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const posts = await getPublishedPosts();

  return (
    <>
      <Main params={{ locale: locale }} posts={posts} />
    </>
  );
}
