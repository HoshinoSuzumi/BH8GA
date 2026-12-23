import { createKysely } from "@vercel/postgres-kysely";
import type { DB } from "@/types/database";
import { auth } from "@/auth";
let db: ReturnType<typeof createKysely<DB>> | undefined;
export function projectsDB() {
  return (db ??= createKysely<DB>());
}
export async function visibleProjects() {
  return projectsDB()
    .selectFrom("ga_projects")
    .selectAll()
    .where("hidden", "=", false)
    .orderBy("sort_order", "asc")
    .orderBy("id", "asc")
    .execute();
}
export async function adminProjects() {
  if (!(await auth())?.user) return null;
  return projectsDB()
    .selectFrom("ga_projects")
    .selectAll()
    .orderBy("sort_order", "asc")
    .orderBy("id", "asc")
    .execute();
}
