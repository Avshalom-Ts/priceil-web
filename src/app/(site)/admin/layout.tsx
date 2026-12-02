import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/admin-auth";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAdminPage();

  return (
    <div className="mx-auto max-w-10/12 px-4 py-8 min-h-screen">{children}</div>
  );
}
