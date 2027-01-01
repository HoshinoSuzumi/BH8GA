"use server";

import { getAdminUsers, type AdminUserItem } from "@/lib/admin-community-store";

export async function fetchAdminUsersAction(): Promise<AdminUserItem[]> {
  return getAdminUsers();
}
