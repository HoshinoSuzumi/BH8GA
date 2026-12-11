import { notFound } from "next/navigation";
import { getPostById } from "@/app/actions/posts";
import { Editor } from "@/app/[locale]/dashboard/posts/Editor";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Edit Post - BH8GA",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = await getPostById(id);

  if (!post) {
    notFound();
  }

  return <Editor post={post} />;
}
