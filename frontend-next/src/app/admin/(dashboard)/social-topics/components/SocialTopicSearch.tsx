"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, Loader2 } from "lucide-react";
import { Badge, inputClass, btn } from "@/components/admin/ui";
import {
  getTopicSessionStatus,
  searchTopics,
} from "@/lib/socialTopicClient";
import type {
  MetaSessionStatus,
  TopicSearchSource,
  TopicSearchResult,
  TopicSourceStatus,
} from "@/lib/socialTopicResources";

/**
 * Gaya tampilan per status sumber.
 *
 * `label` — teks yang dibaca admin.
 * `chip` — kelas warna chip status.
 */
const SOURCE_STATUS_STYLE: Record<
  TopicSourceStatus,
  { label: string; chip: string }
> = {
  OK: {
    label: "OK",
    chip: "bg-emerald-500/15 text-emerald-400",
  },
  GAGAL_SUNYI: {
    label: "KOSONG",
    chip: "bg-white/10 text-charcoal-300",
  },
  BUTUH_LOGIN: {
    label: "PERLU LOGIN",
    chip: "bg-amber-500/15 text-amber-400",
  },
  ERROR: {
    label: "ERROR",
    chip: "bg-red-500/15 text-red-400",
  },
};

/** Ikon pendek per platform — sesuai gaya halaman parent. */
const PLATFORM_ICONS: Record<TopicSearchSource, string> = {
  INSTAGRAM: "IG",
  THREADS: "Threads",
  GOOGLE_NEWS: "GNews",
  FACEBOOK: "FB",
};

/** Capuhan teks pendek per platform. */
const PLATFORM_HINTS: Record<TopicSearchSource, string> = {
  INSTAGRAM: "Hashtag & posting Instagram",
  THREADS: "Topik Threads",
  GOOGLE_NEWS: "Google News RSS",
  FACEBOOK: "Hashtag Facebook (butuh Chromium)",
};

// Platform default yang aktif (seluruhnya aktif di sini)
const DEFAULT_SOURCES: TopicSearchSource[] = [
  "INSTAGRAM",
  "THREADS",
  "GOOGLE_NEWS",
  "FACEBOOK",
];

export function SocialTopicSearch() {
  const searchParams = useSearchParams();
  const [keyword, setKeyword] = useState("");
  const [sources, setSources] = useState<TopicSearchSource[]>(DEFAULT_SOURCES);
  const [save, setSave] = useState(false);
  const [result, setResult] = useState<TopicSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<MetaSessionStatus[]>([]);

  // Muat status sesi Meta saat panel dibuka.
  //
  // Ini menjawab pertanyaan "kenapa hasilnya 0?" — tanpa ini admin
  // tak tahu apakah akunnya belum terhubung atau memang tag-nya sepi.
  useEffect(() => {
    let dibatalkan = false;

    getTopicSessionStatus()
      .then((data) => {
        if (!dibatalkan) setSessionStatus(data);
      })
      .catch(() => {
        // Kegagalan memuat status sesi tak boleh memblokir panel —
        // scraping tetap bisa jalan lewat jalur publik.
        if (!dibatalkan) setSessionStatus([]);
      });

    return () => {
      dibatalkan = true;
    };
  }, []);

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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await searchTopics({
        keyword: keyword.trim(),
        sources,
        limit: 20,
        save,
      });
      setResult(res);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Gagal mencari topik."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-800/40 p-5">
      <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-charcoal-100">
        <Search className="h-5 w-5 text-blue-400" />
        Cari Topik
      </h3>

      {/* PENTING — `onSubmit` WAJIB ada di form ini.
          Sebelumnya form ditulis `<form method="post">` tanpa `onSubmit`,
          sehingga tombol "Cari" melakukan submit natively (POST ke halaman
          yang sama) dan `handleSearch` TIDAK PERNAH dipanggil — tidak ada
          request ke backend sama sekali. Gejalanya: panel tetap menampilkan
          "Belum ada" dan "Ditemukan ..." tidak pernah muncul.
          `method="post"` juga dihapus supaya tidak ada request native yang
          menggagalkan `preventDefault()`. */}
      <form onSubmit={handleSearch} className="space-y-4">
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
          Mencari… (scraping Instagram & Threads butuh 10–40 detik)
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Status sesi Meta — memberi tahu admin akun mana yang sudah
          terhubung, sehingga "0 hasil" tak lagi jadi tebakan. */}
      {sessionStatus.length > 0 && (
        <div className="mt-4 rounded-xl border border-white/10 bg-charcoal-900/60 px-4 py-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Sesi media sosial
          </p>
          <ul className="space-y-1.5">
            {sessionStatus.map((s) => (
              <li
                key={s.platform}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] ${
                    s.available
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-white/10 text-charcoal-300"
                  }`}
                >
                  {s.available ? "TERHUBUNG" : "BELUM"}
                </span>
                <span className="text-charcoal-200">{s.platform}</span>
                {s.username && (
                  <span className="text-charcoal-500">@{s.username}</span>
                )}
                {!s.available && s.message && (
                  <span className="text-charcoal-400">{s.message}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Status per sumber.
          Ini adalah sumber utama diagnosis "0 hasil": admin bisa lihat
          sumber mana yang OK, mana yang butuh login, mana yang error, dan
          mana yang memang sepi. Tanpa ini, "0 hasil" tak bisa
          dibedakan dari "semua sumber mati". */}
      {!loading && result && result.outcomes.length > 0 && (
        <div className="mt-4 rounded-xl border border-white/10 bg-charcoal-900/60 px-4 py-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Status sumber
          </p>
          <ul className="space-y-1.5">
            {result.outcomes.map((o) => (
              <li
                key={o.source}
                className="flex flex-wrap items-center gap-2 text-xs"
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] ${SOURCE_STATUS_STYLE[o.status].chip}`}
                >
                  {SOURCE_STATUS_STYLE[o.status].label}
                </span>
                <span className="text-charcoal-200">{o.label}</span>
                <span className="text-charcoal-500">
                  {o.count} hasil{o.degraded ? " (jalur publik)" : ""}
                </span>
                {o.message && (
                  <span className="text-charcoal-400">{o.message}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!loading && result && result.items.length === 0 && (
        <div className="mt-4 rounded-xl border border-white/10 bg-charcoal-900/60 px-4 py-3 text-sm text-charcoal-400">
          <p className="font-medium text-charcoal-200">
            Tidak ada topik untuk &ldquo;{keyword.trim()}&rdquo;.
          </p>
          <p className="mt-1 text-xs">
            Tag Instagram &amp; Threads hanya menerima satu kata. Untuk
            &ldquo;jasa renovasi rumah&rdquo; hasilnya diambil dari hashtag
            &ldquo;jasa&rdquo;, &ldquo;renovasi&rdquo;, dan
            &ldquo;rumah&rdquo;. Coba kata kunci yang lebih umum.
          </p>
        </div>
      )}

      {result?.items && result.items.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-xs text-charcoal-400">
            Ditemukan {result.items.length} topik
            {result.saved.created > 0 &&
              ` — ${result.saved.created} baru, ${result.saved.updated} diperbarui`}
          </p>
          <div className="max-h-[160px] overflow-y-auto rounded-xl border border-white/5 bg-charcoal-900/40">
            {result.items.map((t, i) => (
              <div
                key={`${t.platform}-${t.url}-${i}`}
                className="flex items-start gap-2 rounded-lg bg-charcoal-900/60 px-3 py-2"
              >
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-medium text-charcoal-100">
                    {t.title}
                  </p>
                  <p className="truncate text-[11px] text-charcoal-500">{t.url}</p>
                </div>
                <Badge className="ml-2 font-mono text-[10px]">{t.platform}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Topik yang gagal disimpan — dilaporkan, bukan disembunyikan. */}
      {!loading && result && result.saved.failed.length > 0 && (
        <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          <p className="mb-1 font-semibold">
            {result.saved.failed.length} topik gagal disimpan:
          </p>
          <ul className="space-y-0.5">
            {result.saved.failed.slice(0, 5).map((f) => (
              <li key={f.url} className="truncate">
                {f.url}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
