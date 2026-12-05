import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminRole, AdminApiError } from "@/lib/adminApi";
import { getRabById } from "@/lib/adminResources";
import { getCashAdvances } from "@/lib/cashAdvanceApi";
import { ProjectHeader } from "@/components/admin/ProjectHeader";
import { CashAdvanceProjectBoard } from "./CashAdvanceProjectBoard";

export const metadata: Metadata = { title: "Cash Advance Proyek" };

/**
 * Daftar DBM satu proyek.
 *
 * Semua DBM di proyek ini berinduk pada satu RAB, jadi nilainya selalu dihitung
 * dari nilai kontrak RAB tersebut. Nominal DBM sendiri tetap dihitung server —
 * frontend hanya menampilkan apa yang sudah dikirim backend.
 */
export default async function ProjectCashAdvancesPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminRole("ADMIN", "EDITOR");
  const { id } = await params;

  let rab: Awaited<ReturnType<typeof getRabById>>;
  let advances: Awaited<ReturnType<typeof getCashAdvances>>;
  try {
    [rab, advances] = await Promise.all([getRabById(id), getCashAdvances({ rabId: id, page: 1 })]);
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="space-y-6">
      <ProjectHeader
        rab={rab}
        title="Cash Advance (DBM)"
        description="Deklarasi uang muka proyek — beserta persetujuan atasan dan pencairannya."
      />
      <CashAdvanceProjectBoard
        rabId={id}
        contractValue={rab.subtotal}
        advances={advances.data}
        canDecide={session.role === "ADMIN"}
        currentUserId={session.sub}
      />
    </div>
  );
}
