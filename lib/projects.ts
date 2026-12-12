import type { Selectable } from "kysely";
import type { DB } from "@/types/database";

export type Project = Selectable<DB["ga_projects"]>;
export type ProjectCopy = { name: string; desc: string };
export const library = [
  "BoxSeam",
  "Album",
  "LivePhoto",
  "BuildingBroadcastTower",
  "BrandGithub",
  "DeviceMobile",
  "Brain",
  "ShieldStar",
  "Gift",
  "MapPin",
  "Article",
  "Cards",
  "Files",
  "MailFast",
  "Printer",
  "LayoutDashboard",
] as const;
export function projectCopy(project: Project, locale: string) {
  const translations = project.translations;
  return translations[locale] ?? translations.zh ?? translations.en ?? translations.ja;
}
