"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, ExternalLink } from "lucide-react";
import { Button, Badge } from "@/components/ui";
import { deleteHargaReferensi, type HargaReferensi, type Region } from "@/lib/hargaClient";
import type { PaginatedMeta } from "@/lib/api";

interface Props {
  items: HargaReferensi[];
  meta: PaginatedMeta;
  search: string;
  regionId: string;
  regions: Region[];
  /** Hanya admin yang boleh menghapus referensi harga (backend menolak 403). */
  canDelete: boolean;
}

export function ReferensiHargaTable({ items, meta, search, regionId, canDelete }: Props) {
  const router = useRouter();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const formatPrice = (price: string, currency = "IDR") => {
    const num = Number(price);
    return currency === "IDR" ? `Rp ${num.toLocaleString("id-ID")}` : `${currency} ${num.toLocaleString()}`;
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteHargaReferensi(deleteId);
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Gagal menghapus");
    } finally {
      setIsDeleting(false);
      setDeleteId(null);
    }
  };

  const sourceBadgeTone: Record<string, "default" | "info" | "success" | "warning" | "gold"> = {
    MANUAL: "default",
    EXCEL_IMPORT: "info",
    SCRAPED: "success",
    SAMPLE: "warning",
  };

  const getSourceBadge = (source: string | null) => {
    if (!source) return null;
    const tone = sourceBadgeTone[source] ?? "default";
    return <Badge tone={tone}>{source.replace(/_/g, " ")}</Badge>;
  };

  const getRegionBadge = (code: string) => {
    const colors: Record<string, string> = {
      JKT: "bg-desert-400/10 text-desert-200 border-desert-400/25",
      SBY: "bg-emerald-500/10 text-emerald-200 border-emerald-400/25",
      BDG: "bg-amber-500/10 text-amber-200 border-amber-400/25",
      MDN: "bg-violet-500/10 text-purple-700 border-purple-200",
      MKS: "bg-pink-500/10 text-pink-200 border-pink-200",
      SMG: "bg-cyan-500/10 text-cyan-200 border-cyan-200",
      YOG: "bg-orange-500/10 text-orange-200 border-orange-200",
      DPS: "bg-indigo-500/10 text-indigo-200 border-indigo-200",
      PLB: "bg-lime-500/10 text-lime-200 border-lime-200",
      default: "bg-charcoal-900/60 text-charcoal-200 border-white/10",
    };
    const cls = colors[code] ?? colors.default;
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>
        {code}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-charcoal-800/80 overflow-auto">
        <table className="w-full text-sm">
          <thead className="bg-charcoal-900/60 border-b border-white/10">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Kode</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Nama Item</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Unit</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Harga</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Region</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Sumber</th>
              <th className="px-4 py-3 w-[120px]"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.07]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <div className="rounded-full bg-charcoal-900/60 p-3">
                      <svg className="h-8 w-8 text-charcoal-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                      </svg>
                    </div>
                    <p className="text-charcoal-400 text-sm">Tidak ada data referensi harga.</p>
                    <p className="text-charcoal-400 text-xs">Import dari Excel atau tambahkan manual.</p>
                  </div>
                </td>
              </tr>
            ) : items.map((item) => (
              <tr key={item.id} className="hover:bg-charcoal-900/60 transition-colors">
                <td className="px-4 py-3 font-mono text-xs text-charcoal-400">{item.itemCode || "—"}</td>
                <td className="px-4 py-3 font-medium text-charcoal-50">{item.itemName}</td>
                <td className="px-4 py-3 text-charcoal-300">{item.unit}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-charcoal-50">{formatPrice(item.price, item.currency)}</td>
                <td className="px-4 py-3">{getRegionBadge(item.region.code)}</td>
                <td className="px-4 py-3">{getSourceBadge(item.source)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <a
                      href={`/admin/referensi-harga/${item.id}/edit`}
                      className="flex items-center gap-1 px-2 py-1 rounded text-charcoal-400 hover:text-desert-300 hover:bg-desert-400/10 transition-colors"
                      title="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="text-xs">Edit</span>
                    </a>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 rounded text-charcoal-400 hover:text-emerald-300 hover:bg-emerald-500/10 transition-colors"
                        title="Lihat Sumber"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => setDeleteId(item.id)}
                        className="p-1 rounded text-charcoal-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta.totalPages > 1 && (
        <div className="flex justify-center gap-1">
          {Array.from({ length: meta.totalPages }, (_, i) => (
            <a
              key={i + 1}
              href={`/admin/referensi-harga?page=${i + 1}${search ? `&search=${search}` : ""}${regionId ? `&regionId=${regionId}` : ""}`}
              className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
                meta.page === i + 1
                  ? "bg-desert-400/15 text-desert-200"
                  : "text-charcoal-300 hover:bg-charcoal-900/70"
              }`}
            >
              {i + 1}
            </a>
          ))}
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-charcoal-800/80 shadow-2xl overflow-hidden">
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/10">
                  <Trash2 className="h-5 w-5 text-red-300" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-charcoal-50">Hapus Referensi Harga</h3>
                  <p className="text-sm text-charcoal-400">Tindakan ini tidak dapat dibatalkan.</p>
                </div>
              </div>
              {deleteError && (
                <div className="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">
                  {deleteError}
                </div>
              )}
              <div className="flex justify-end gap-3 mt-6">
                <Button variant="outline" onClick={() => { setDeleteId(null); setDeleteError(null); }}>
                  Batal
                </Button>
                <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
                  {isDeleting ? "Menghapus..." : "Ya, Hapus"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
