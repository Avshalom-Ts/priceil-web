import type { Metadata } from "next";
import { CategoryAssignmentWorkspace } from "@/components/admin/category-assignment-workspace";

export const metadata: Metadata = { title: "שיוך מוצרים לקטגוריות" };

export default function AdminCategoryAssignmentPage() {
  return <CategoryAssignmentWorkspace />;
}
