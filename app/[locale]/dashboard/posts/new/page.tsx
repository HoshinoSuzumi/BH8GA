import { Editor } from "@/app/[locale]/dashboard/posts/Editor";
import { requireAdminPage } from "@/lib/auth-guards";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "New Post",
};

export default async function Page() {
  await requireAdminPage("/");
  return <Editor defaultCreatedAt={new Date().toISOString()} />;
}
