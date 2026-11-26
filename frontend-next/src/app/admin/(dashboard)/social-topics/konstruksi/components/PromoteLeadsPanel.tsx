"use client";

/**
 * Panel hasil promotion riset → prospek CRM.
 *
 * Menampilkan angka hasil promotion serta laporan item yang dilewati.
 * Item yang tak dipromosikan **tak boleh hilang diam-diam** — admin
 * perlu tahu berapa item yang dilewati dan kenapa, supaya tak menyimpulkan
 * risetnya gagal padahal hasilnya memang tak memenuhi syarat.
 */

import { Badge, Panel } from "@/components/admin/ui";
import {
  describePromotion,
  type PromoteLeadsResult,
} from "@/lib/socialResearchResources";

/** Props komponen. */
interface PromoteLeadsPanelProps {
  result: PromoteLeadsResult;
}

/**
 * Panel hasil promotion.
 *
 * Tanpa tabel — isinya sekumpulan angka & label, jadi tak perlu
 * `ResponsiveTable`.
 */
export function PromoteLeadsPanel({ result }: PromoteLeadsPanelProps) {
  const ringkasan = describePromotion(result);

  return (
    <Panel
      title="Hasil Promosi ke Prospek"
      description="Prospek hasil riset masuk ke daftar prospek dan terkontak marketing, tapi belum bisa masuk kampanye sampai admin menyetujui persetujuan pemasaran."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Prospek Dipromosikan
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {ringkasan.promoted}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Kontak Baru
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {ringkasan.contactsCreated}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-charcoal-800/50 p-3">
          <p className="text-[11px] uppercase tracking-wide text-charcoal-400">
            Kontak Tersentuh
          </p>
          <p className="text-lg font-semibold text-charcoal-50">
            {ringkasan.contactsLinked}
          </p>
        </div>
      </div>

      {ringkasan.skipped.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Item yang Dilewati ({ringkasan.skippedTotal})
          </p>
          <div className="flex flex-wrap gap-2">
            {ringkasan.skipped.map((entry) => (
              <Badge key={entry.reason} tone="warning">
                {entry.label}: {entry.count}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
