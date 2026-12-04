import type { Metadata } from "next";
import { CanonicalLinkingWorkspace } from "@/components/admin/canonical-linking-workspace";

export const metadata: Metadata = { title: "קישור מוצרים מיובאים" };

export default function AdminCanonicalLinkingPage() {
  return <CanonicalLinkingWorkspace />;
}
