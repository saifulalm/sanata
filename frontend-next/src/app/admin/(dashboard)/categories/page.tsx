import { requireAdminRole } from "@/lib/adminApi";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";
import type { Metadata } from "next";
import { getCategories } from "@/lib/api";
import { CategoriesTable } from "./CategoriesTable";

export const metadata: Metadata = { title: "Kategori" };

export default async function AdminCategoriesPage() {
  const session = await requireAdminRole(...allowedRolesForPath("/admin/categories"));
  const categories = await getCategories();

  return <CategoriesTable categories={categories} canManage={session.role !== "USER"} isAdmin={session.role === "ADMIN"} />;
}
