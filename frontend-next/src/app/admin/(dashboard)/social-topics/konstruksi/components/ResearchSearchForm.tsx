"use client";

import { useState } from "react";
import { Search, Loader2, Users } from "lucide-react";
import { btn, inputClass, selectClass } from "@/components/admin/ui";
import { promoteResearchLeads, runResearch } from "@/lib/socialResearchClient";
import type {
  PromoteLeadsResult,
  ResearchResult,
  ResearchSourceRecord,
} from "@/lib/socialResearchResources";
import { PromoteLeadsPanel } from "./PromoteLeadsPanel";
import { ResearchResults } from "./ResearchResults";

/** Props komponen. */
interface ResearchSearchFormProps {
  sources: ResearchSourceRecord[];
}

/**
 * Form riset topik konstruksi.
 *
 * Hasil riset ditampilkan di bawah form — satu layar, tanpa pindah halaman,
 * supaya admin bisa langsung ganti kata kunci.
 */
export function ResearchSearchForm({ sources }: ResearchSearchFormProps) {
  const [keyword, setKeyword] = useState("biaya bangun rumah");
  const [expand, setExpand] = useState(true);
  const [limit, setLimit] = useState("20");
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [promoteResult, setPromoteResult] = useState<PromoteLeadsResult | null>(
    null
  );
  const [isPromoting, setIsPromoting] = useState(false);

  /**
   * Promotion butuh hasil riset yang sudah tampil.
   *
   * Alasannya: server menjalankan risetnya sendiri saat promotion, jadi
   * tanpa hasil yang terlihat, admin tak punya bayangan apa yang akan
   * dipromosikan — dan satu klik bisa memicu riset penuh yang mahal.
   */
  const bisaPromosikan = Boolean(result && result.items.length > 0);

  const toggleSource = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (keyword.trim().length < 2) {
      setError("Kata kunci minimal 2 karakter.");
      return;
    }

    setError(null);
    setLoading(true);
    // Hasil promotion lama tak lagi relevan setelah pencarian baru —
    // membiarkannya tampil akan menyesatkan admin.
    setPromoteResult(null);
    try {
      const data = await runResearch({
        keyword: keyword.trim(),
        expand,
        limit: Number(limit) || 20,
        // Batas per sumber disamakan dengan batas akhir. Kalau tidak, admin
        // memilih "60" tapi tetap hanya dapat 15 item per sumber — hasilnya
        // jauh lebih sedikit dari yang diminta, tanpa penjelasan.
        limitPerSource: Number(limit) || 20,
        sourceIds: selected.length > 0 ? selected : undefined,
      });
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menjalankan riset topik."
      );
    } finally {
      setLoading(false);
    }
  };

  /**
   * Mempromosikan hasil riset menjadi prospek CRM.
   *
   * Parameter pencarian yang dikirim sama persis dengan pencarian biasa —
   * server menjalankan risetnya sendiri lalu memetakan hasilnya, jadi
   * tak ada daftar item yang bisa dimanipulasi dari browser.
   */
  const handlePromote = async () => {
    if (keyword.trim().length < 2) {
      setError("Kata kunci minimal 2 karakter.");
      return;
    }

    setError(null);
    setIsPromoting(true);
    try {
      const data = await promoteResearchLeads({
        keyword: keyword.trim(),
        expand,
        limit: Number(limit) || 20,
        limitPerSource: Number(limit) || 20,
        sourceIds: selected.length > 0 ? selected : undefined,
      });
      setPromoteResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menjadikan hasil riset sebagai prospek."
      );
    } finally {
      setIsPromoting(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleSearch} className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
              Kata Kunci
            </span>
            <input
              className={inputClass}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="mis. biaya bangun rumah 2 lantai"
              maxLength={120}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
              Jumlah
            </span>
            <select
              className={selectClass}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="40">40</option>
              <option value="60">60</option>
            </select>
          </label>

          <button type="submit" className={btn("primary")} disabled={loading}>
            {loading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Search size={14} />
            )}
            Cari Topik
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-charcoal-300">
            <input
              type="checkbox"
              checked={expand}
              onChange={(e) => setExpand(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
            />
            Ekspansi keyword tematik
          </label>

          {sources.map((source) => (
            <label
              key={source.id}
              className="flex items-center gap-2 text-xs text-charcoal-300"
            >
              <input
                type="checkbox"
                checked={selected.includes(source.id)}
                onChange={() => toggleSource(source.id)}
                className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
              />
              {source.name}
            </label>
          ))}
        </div>

        {selected.length === 0 && sources.length > 0 && (
          <p className="text-xs text-charcoal-500">
            Tanpa centang sumber, semua sumber aktif (termasuk Bing News &amp;
            Mastodon bawaan) akan dipakai.
          </p>
        )}
      </form>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      <ResearchResults result={result} />

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handlePromote}
          disabled={isPromoting || loading || !bisaPromosikan}
          className={btn("secondary")}
        >
          {isPromoting ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Users size={14} />
          )}
          {isPromoting ? "Mempromosikan…" : "Jadikan Prospek"}
        </button>
        <p className="text-xs text-charcoal-400">
          Hanya sumber yang mencantumkan identitas orang (Mastodon, penulis
          RSS) yang dipromosikan. Kontak hasil riset perlu disetujui admin
          sebelum bisa masuk kampanye.
        </p>
      </div>

      {promoteResult && <PromoteLeadsPanel result={promoteResult} />}
    </div>
  );
}
