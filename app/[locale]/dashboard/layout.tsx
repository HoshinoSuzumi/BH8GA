import { ReactNode } from "react";
import { requireAdminPage } from "@/lib/auth-guards";
import { DashboardShell } from "@/components/dashboard/DashboardShell";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminPage("/");

  const user = {
    name: session.user?.name ?? null,
    email: session.user?.email ?? null,
    image: session.user?.image ?? null,
  };

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
