import Main from "./Main";
import { getAllPosts } from "@/app/actions/posts";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const posts = getAllPosts();

  return (
    <>
      <Main params={{ locale: locale }} posts={posts} />
    </>
  );
}
