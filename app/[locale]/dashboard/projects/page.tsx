import { getTranslations } from "next-intl/server";
import { adminProjects } from "@/lib/project-store";
import Manager from "./Manager";
import { changeProject } from "./actions";
import { redirect } from "next/navigation";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.projects"))("title") };
}
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const projects = await adminProjects();
  if (!projects) redirect(`/${(await params).locale}`);
  return <Manager projects={projects} mutate={changeProject} />;
}
