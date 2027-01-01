import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/auth-guards";
import { adminProjects } from "@/lib/project-store";
import Manager from "./Manager";
import { changeProject } from "./actions";

export async function generateMetadata() {
  return { title: (await getTranslations("dash.projects"))("title") };
}
export default async function Page() {
  await requireAdminPage("/");
  const projects = await adminProjects();
  if (!projects) redirect("/");
  return <Manager projects={projects} mutate={changeProject} />;
}
