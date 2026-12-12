import { Main } from "@/app/[locale]/gallery/Main";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "QSL Gallery",
  description: "QSL Gallery of BH8GA",
};

export default function Page() {
  return <Main />;
}
