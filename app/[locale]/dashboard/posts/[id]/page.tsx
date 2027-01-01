import { notFound } from "next/navigation";
import { getPostById } from "@/app/actions/posts";
import { Editor } from "@/app/[locale]/dashboard/posts/Editor";
import { requireAdminPage } from "@/lib/auth-guards";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Edit Post",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage("/");
  const { id } = await params;
  const post = await getPostById(id);

  if (!post) {
    notFound();
  }

  return <Editor post={post} />;
}
