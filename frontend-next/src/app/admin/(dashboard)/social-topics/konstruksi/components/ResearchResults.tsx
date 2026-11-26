"use client";

import { ExternalLink, AlertTriangle } from "lucide-react";
import { Badge, EmptyState, TableWrap, Th, Td, Tr } from "@/components/admin/ui";
import {
  RESEARCH_STATUS_LABELS,
  type ResearchResult,
  type ResearchSourceStatus,
} from "@/lib/socialResearchResources";

/** Warna badge per status sumber. */
const STATUS_TONES: Record<
  ResearchSourceStatus,
  "success" | "warning" | "danger" | "info"
> = {
  OK: "success",
  GAGAL_SUNYI: "warning",
  // Sumber hidup, cuma tak ada yang cocok → bukan tanda bahaya, tapi juga
  // bukan "Aman" (hasilnya memang nol). Warna info menandai kondisi ini.
  TIDAK_RELEVAN: "info",
  DIBLOKIR_ROBOTS: "danger",
  TIDAK_DITEMUKAN: "danger",
  ERROR: "danger",
};

/** Props komponen. */
interface ResearchResultsProps {
  result: ResearchResult | null;
}

/**
 * Menampilkan status tiap sumber dan daftar topik hasil riset.
 *
 * Status sumber ditampilkan lebih dulu — supaya admin langsung tahu
 * sumber mana yang bermasalah, bukan hanya melihat daftar hasil.
 */
export function ResearchResults({ result }: ResearchResultsProps) {
  if (!result) {
    return (
      <EmptyState
        title="Belum ada hasil riset"
        description="Masukkan kata kunci lalu tekan 'Cari Topik'."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Status per sumber */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
          Status Sumber ({result.sources.length})
        </p>
        <div className="flex flex-wrap gap-2">
          {result.sources.map((source, index) => (
            <Badge
              key={`${source.label}-${source.kind}-${index}`}
              tone={STATUS_TONES[source.status]}
            >
              {source.label}: {RESEARCH_STATUS_LABELS[source.status]} (
              {source.itemCount})
            </Badge>
          ))}
        </div>

        {result.errors.length > 0 && (
          <ul className="mt-3 space-y-1">
            {result.errors.map((error) => (
              <li
                key={error.source}
                className="flex items-start gap-2 text-xs text-amber-300"
              >
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>
                  {error.source}: {error.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Keyword turunan */}
      {result.keywordsUsed.length > 1 && (
        <p className="text-xs text-charcoal-400">
          Kata kunci turunan: {result.keywordsUsed.join(" · ")}
        </p>
      )}

      {/* Tabel hasil */}
      {result.items.length === 0 ? (
        <EmptyState
          title="Tidak ada topik relevan"
          description="Coba kata kunci lain, atau longgarkan filter relevansi konstruksi."
        />
      ) : (
        <TableWrap>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th>Judul</Th>
                <Th>Sumber</Th>
                <Th>Skor</Th>
                <Th>Tanggal</Th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((item) => (
                <Tr key={item.url}>
                  <Td>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 font-medium text-charcoal-100 hover:text-desert-300"
                    >
                      <span>{item.title}</span>
                      <ExternalLink size={13} className="mt-0.5 shrink-0 opacity-60" />
                    </a>
                    {item.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-charcoal-400">
                        {item.description}
                      </p>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-charcoal-400">
                    {item.source}
                  </Td>
                  <Td className="whitespace-nowrap">
                    <Badge tone={item.relevance >= 60 ? "success" : "info"}>
                      {item.relevance}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-charcoal-400">
                    {item.publishedAt
                      ? new Date(item.publishedAt).toLocaleDateString("id-ID")
                      : "-"}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
