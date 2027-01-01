import { Editor } from "@/app/[locale]/dashboard/posts/Editor";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "New Post",
};

export default function Page() {
  return <Editor defaultCreatedAt={new Date().toISOString()} />;
}
