import "server-only";

import { getSession, isAdminSession } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";

export function projectsDB() {
  return getDb();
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
  if (!isAdminSession(await getSession())) return null;
  return projectsDB()
    .selectFrom("ga_projects")
    .selectAll()
    .orderBy("sort_order", "asc")
    .orderBy("id", "asc")
    .execute();
}
