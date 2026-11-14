"use client";

/**
 * Halaman "Semua Dokumen" untuk portal klien.
 *
 * Dashboard menautkan ke `/client/documents`, jadi halaman ini wajib ada —
 * sebelumnya tautan tersebut berakhir di 404. Halaman menampilkan gabungan
 * dokumen dari seluruh proyek yang diakses klien (surat & pengajuan),
 * dikelompokkan per proyek.
 *
 * Data diambil dari API sungguhan. Bila gagal, tampilkan empty state dengan
 * pesan — bukan data palsu.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Search,
} from "lucide-react";
import clsx from "clsx";
import { getRecentDocuments, type RecentDocument } from "@/lib/clientPortal";

/** Ikon per jenis dokumen. */
const DOC_ICONS: Record<string, typeof FileText> = {
  drawing: FileText,
  report: BarChart3,
  contract: FolderOpen,
  photo: ImageIcon,
};

/** Warna per jenis dokumen. */
const DOC_COLORS: Record<string, string> = {
  drawing: "bg-desert-400/20 text-desert-400",
  report: "bg-amber-400/20 text-amber-400",
  contract: "bg-purple-400/20 text-purple-400",
  photo: "bg-pink-400/20 text-pink-400",
};

export default function ClientDocumentsPage() {
  const [documents, setDocuments] = useState<RecentDocument[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      const result = await getRecentDocuments(200);
      if (cancelled) return;
      setDocuments(result.documents);
      setMessage(result.isEmpty ? result.message : null);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Dokumen yang lolos pencarian. */
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return documents;
    return documents.filter(
      (doc) =>
        doc.name.toLowerCase().includes(term) ||
        doc.projectName.toLowerCase().includes(term) ||
        doc.type.toLowerCase().includes(term)
    );
  }, [documents, search]);

  /** Pengelompokan per proyek — lebih mudah dicerna daripada daftar panjang. */
  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; docs: RecentDocument[] }>();
    for (const doc of filtered) {
      const existing = map.get(doc.projectId);
      if (existing) {
        existing.docs.push(doc);
      } else {
        map.set(doc.projectId, { name: doc.projectName, docs: [doc] });
      }
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="space-y-6">
      <Link
        href="/client/dashboard"
        className="inline-flex items-center gap-2 text-sm text-charcoal-400 transition hover:text-charcoal-100"
      >
        <ArrowLeft className="w-4 h-4" />
        Kembali ke Dashboard
      </Link>

      <div className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-desert-400 to-desert-500 flex items-center justify-center shadow-lg">
            <FolderOpen className="w-6 h-6 text-charcoal-900" />
          </div>
          <div>
            <h1 className="font-bold text-xl text-charcoal-100">Semua Dokumen</h1>
            <p className="text-sm text-charcoal-400">
              Surat dan pengajuan dari seluruh proyek yang Anda ikuti
            </p>
          </div>
        </div>

        <div className="mt-5 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-charcoal-500" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari dokumen atau nama proyek…"
            className="w-full rounded-xl bg-charcoal-900/80 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-charcoal-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          Memuat dokumen…
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-charcoal-800/40 py-16 text-center">
          <FolderOpen className="w-12 h-12 mx-auto mb-3 text-charcoal-600" />
          <p className="text-charcoal-400">
            {search
              ? "Tidak ada dokumen yang cocok dengan pencarian Anda."
              : message ?? "Belum ada dokumen yang tersedia untuk proyek Anda."}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([projectId, group]) => (
            <section
              key={projectId}
              className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-white/10 p-5"
            >
              <div className="flex items-center gap-2 mb-4">
                <h2 className="font-semibold text-charcoal-100">{group.name}</h2>
                <span className="text-xs text-charcoal-500">
                  {group.docs.length} dokumen
                </span>
              </div>

              <ul className="space-y-2">
                {group.docs.map((doc) => {
                  const Icon = DOC_ICONS[doc.type] ?? FileText;
                  const color = DOC_COLORS[doc.type] ?? "bg-charcoal-600/50 text-charcoal-400";
                  return (
                    <li key={doc.id}>
                      <Link
                        href={`/client/project/${projectId}?tab=documents`}
                        className="flex items-center gap-4 rounded-xl p-3 transition hover:bg-charcoal-700/50"
                      >
                        <div
                          className={clsx(
                            "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                            color
                          )}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-charcoal-100 truncate">
                            {doc.name}
                          </p>
                          <p className="text-xs text-charcoal-500">
                            {doc.type} ·{" "}
                            {new Date(doc.uploadDate).toLocaleDateString("id-ID", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-charcoal-500 shrink-0" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
