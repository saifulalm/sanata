import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminRole, AdminApiError } from "@/lib/adminApi";
import { getExpense } from "@/lib/adminResources";
import { ProjectHeader } from "@/components/admin/ProjectHeader";
import { ExpenseBoard } from "./ExpenseBoard";

export const metadata: Metadata = { title: "Pengeluaran Proyek" };

/**
 * Catatan pengeluaran satu proyek.
 *
 * Halaman ini memuat satu lembar catatan yang berisi banyak baris — sama
 * seperti lembar manual yang diisi pengawas di lapangan. Baris "Total" di
 * kaki tabel dan rekap per kategori dihitung server, jadi angka yang tampil
 * selalu sama dengan yang tersimpan.
 */
export default async function ProjectExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const { id } = await params;
  const query = await searchParams;

  let data: Awaited<ReturnType<typeof getExpense>>;
  try {
    data = await getExpense(id, {
      ...(query.category ? { category: query.category } : {}),
    });
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="space-y-6">
      <ProjectHeader
        rab={{
          id: data.rab.id,
          number: data.rab.number,
          title: data.rab.title,
          clientName: data.rab.clientName,
        }}
        title="Pengeluaran"
        description="Catatan belanja lapangan — pembelian material, transportasi, konsumsi pekerja, dan biaya lain yang dikeluarkan di proyek ini."
      />
      <ExpenseBoard rabId={id} data={data} activeCategory={query.category} />
    </div>
  );
}
