"use client";

import { useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, Loader2 } from "lucide-react";
import { Badge, inputClass, btn } from "@/components/admin/ui";
import { searchTopics } from "@/lib/socialTopicClient";
import type { TopicSearchSource, TopicSearchResult, TopicSource } from "@/lib/socialTopicResources";

/** Ikon pendek per platform — sesuai gaya halaman parent. */
const PLATFORM_ICONS: Record<TopicSearchSource, string> = {
  INSTAGRAM: "IG",
  THREADS: "Threads",
  GOOGLE_NEWS: "GNews",
};

/** Capuhan teks pendek per platform. */
const PLATFORM_HINTS: Record<TopicSearchSource, string> = {
  INSTAGRAM: "Hashtag & posting Instagram",
  THREADS: "Topik Threads",
  GOOGLE_NEWS: "Google News RSS",
};

// Platform default yang aktif (seluruhnya aktif di sini)
const DEFAULT_SOURCES: TopicSearchSource[] = [
  "INSTAGRAM",
  "THREADS",
  "GOOGLE_NEWS",
];

export function SocialTopicSearch() {
  const searchParams = useSearchParams();
  const [keyword, setKeyword] = useState("");
  const [sources, setSources] = useState<TopicSearchSource[]>(DEFAULT_SOURCES);
  const [save, setSave] = useState(false);
  const [result, setResult] = useState<TopicSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Sinkronkan checkbox state dari query parameter platform
  const platformParam = searchParams.get("platform");
  if (platformParam) {
    const valid = (platformParam.split(",").filter(Boolean) as TopicSearchSource[])
      .filter((p) => Object.keys(PLATFORM_ICONS).includes(p));
    if (valid.length > 0) {
      setSources(valid);
    }
  }

  const toggleSource = (platform: TopicSearchSource) => {
    setSources((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    startTransition(async () => {
      try {
        const res = await searchTopics({
          keyword: keyword.trim(),
          sources,
          limit: 20,
          save: false,
        });
        setResult(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal mencari topik.");
      } finally {
        setLoading(false);
      }
    });
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-800/40 p-5">
      <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-charcoal-100">
        <Search className="h-5 w-5 text-blue-400" />
        Cari Topik
      </h3>

      <form method="post" className="space-y-4">
        {/* Keyword input */}
        <div className="relative w-full">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Masukkan kata kunci topik…"
            className={`${inputClass} pl-10`}
            aria-label="Kata kunci pencarian topik"
          />
        </div>

        {/* Platform checkboxes */}
        <div>
          <label className="mb-2 flex items-center gap-2 text-sm font-medium text-charcoal-200">
            <Badge className="h-5 w-5 p-0">
              {" "}
              Sources
            </Badge>
            Sumber riset
          </label>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PLATFORM_ICONS) as TopicSearchSource[]).map((platform) => (
              <button
                key={platform}
                type="button"
                onClick={() => toggleSource(platform)}
                className={`
                  inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all
                  ${
                    sources.includes(platform)
                      ? "border-blue-400/50 bg-blue-400/10 text-blue-300"
                      : "border-white/10 bg-charcoal-900/60 text-charcoal-400 hover:border-white/20"
                  }
                `}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider">{PLATFORM_ICONS[platform]}</span>
                <span className="hidden sm:inline">{PLATFORM_HINTS[platform]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Save toggle */}
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-charcoal-200 cursor-pointer">
            <input
              type="checkbox"
              checked={save}
              onChange={(e) => setSave(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-charcoal-700 text-blue-500 focus:ring-blue-400/30"
            />
            <span className="text-xs">Simpan ke daftar</span>
          </label>
          <button
            type="submit"
            disabled={loading || !keyword.trim()}
            className={`${btn("primary", "sm")} ml-auto`}
            aria-busy={loading}
          >
            {loading ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Mencari…
              </>
            ) : (
              <>
                <Search size={14} />
                Cari
              </>
            )}
          </button>
        </div>
      </form>

      {/* Hasil */}
      {loading && (
        <div className="mt-4 flex items-center gap-2 text-sm text-charcoal-400">
          <Loader2 size={14} className="animate-spin" />
          Mencari…{" "}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}
      {result?.items && result.items.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-xs text-charcoal-400">
            Ditemukan {result.items.length} topik
          </p>
          <div className="max-h-[160px] overflow-y-auto rounded-xl border border-white/5 bg-charcoal-900/40">
            {result.items.map((t, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg bg-charcoal-900/60 px-3 py-2"
              >
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-medium text-charcoal-100">
                    {t.title}
                  </p>
                  <p className="text-[11px] text-charcoal-500">{t.url}</p>
                </div>
                <Badge className="ml-2 font-mono text-[10px]">{t.platform}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
