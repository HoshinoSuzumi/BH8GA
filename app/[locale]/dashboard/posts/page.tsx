import Main from "@/app/[locale]/dashboard/posts/Main";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Posts - BH8GA",
};

export default async function Page() {
  return <Main />;
}
