"use client";

/**
 * Formulir trigger Social Radar.
 *
 * Memilih kata kunci + platform, lalu menjalankan scraping tren yang
 * sekaligus memperkaya profil prospek (Lead Profile Enricher).
 */

import { useState, useTransition } from "react";
import { Radar, Loader2, Play } from "lucide-react";
import { Badge, btn, inputClass, selectClass } from "@/components/admin/ui";
import { runRadarScrape } from "@/lib/growthEngineClient";
import type { RadarRunSummary } from "@/lib/growthEngineResources";

/** Platform yang bisa dipilih. */
const PLATFORMS = [
  { id: "THREADS", label: "Threads" },
  { id: "FACEBOOK", label: "Facebook" },
  { id: "INSTAGRAM", label: "Instagram" },
] as const;

export function RadarScrapeForm({
  onCompleted,
}: {
  /** Dipanggil setelah satu siklus radar selesai, agar panel induk memuat ulang data. */
  onCompleted?: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["THREADS", "FACEBOOK"]);
  const [limit, setLimit] = useState("20");
  const [commentLimit, setCommentLimit] = useState("15");
  const [summary, setSummary] = useState<RadarRunSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const toggle = (platform: string) => {
    setPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!keyword.trim() || platforms.length === 0) return;

    setError(null);
    setSummary(null);

    startTransition(async () => {
      try {
        const result = await runRadarScrape({
          keyword: keyword.trim(),
          platforms,
          limit: Number(limit) || 20,
          commentLimit: Number(commentLimit) || 0,
        });
        setSummary(result);
        onCompleted?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjalankan scraping.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
          Kata kunci
        </label>
        <input
          className={inputClass}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="mis. renovate gudang, borongan tukang, harga baja"
          required
        />
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-semibold text-charcoal-300">
          Platform
        </span>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((platform) => {
            const active = platforms.includes(platform.id);
            return (
              <button
                key={platform.id}
                type="button"
                onClick={() => toggle(platform.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                    : "border-white/10 bg-charcoal-800/60 text-charcoal-400 hover:text-charcoal-200"
                }`}
              >
                {platform.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Maks. post per platform
          </label>
          <input
            type="number"
            min={1}
            max={50}
            className={inputClass}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Komentar per post (0 = dilewati)
          </label>
          <input
            type="number"
            min={0}
            max={50}
            className={inputClass}
            value={commentLimit}
            onChange={(event) => setCommentLimit(event.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={isPending} className={btn("primary", "md")}>
          {isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Play size={14} />
          )}
          {isPending ? "Menjalankan…" : "Jalankan Radar"}
        </button>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-charcoal-500">
          <Radar size={12} />
          Layer 1 (HTTP) → Layer 2 (Puppeteer) otomatis
        </span>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {summary && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-charcoal-900/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-400">
            Hasil — {summary.keyword} ({summary.durationMs} ms)
          </p>
          {summary.platforms.map((item) => (
            <div
              key={item.platform}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-charcoal-800/60 px-3 py-2"
            >
              <span className="text-xs font-semibold text-charcoal-200">
                {item.platform}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info">{item.trendsFound} tren</Badge>
                <Badge tone="success">{item.leadsSaved} lead</Badge>
                {item.error && <Badge tone="danger">{item.error}</Badge>}
              </span>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
