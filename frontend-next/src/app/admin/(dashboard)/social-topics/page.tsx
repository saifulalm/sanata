import { Suspense } from "react";
import Link from "next/link";
import { Search, Bookmark, Code, Globe, ExternalLink, CalendarClock, HardHat } from "lucide-react";
import { PageHeader, Panel } from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
// PENTING: Server Component memakai `socialTopicApi` (server-side).
// `socialTopicClient` memakai `adminApi.client` yang membaca `document.cookie`
// — `document` tidak ada di server, sehingga request terkirim tanpa header
// Authorization → backend membalas 401 → halaman gagal dimuat.
import { getTopicSources, getStoredTopics, getTopicStats } from "@/lib/socialTopicApi";
import { SocialTopicTable } from "./components/SocialTopicTable";
import { SocialTopicSearch } from "./components/SocialTopicSearch";

/** Ikon per-platform riset. */
const PLATFORM_ICONS: Record<string, typeof Bookmark> = {
  INSTAGRAM: Bookmark,
  THREADS: Code,
  FACEBOOK: ExternalLink,
  GOOGLE_NEWS: Globe,
  WEB: Globe,
};

/** Warna per-platform. */
const PLATFORM_COLORS: Record<string, string> = {
  INSTAGRAM: "bg-blue-400/15 text-blue-300",
  THREADS: "bg-purple-400/15 text-purple-300",
  FACEBOOK: "bg-pink-400/15 text-pink-300",
  GOOGLE_NEWS: "bg-amber-400/15 text-amber-300",
  WEB: "bg-emerald-400/15 text-emerald-300",
};

async function PageContent({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; platform?: string; page?: string }>;
}) {
  const params = await searchParams;
  const search = params.search ?? "";
  const platform = params.platform ?? "";
  const page = Number(params.page ?? 1) || 1;

  // Pengambilan data dibungkus `.catch()` supaya satu endpoint yang bermasalah
  // tidak menjatuhkan seluruh halaman — panel tetap tampil dengan data kosong.
  //
  // PENTING — `stats` dipakai untuk kartu statistik & "Topik per Platform".
  // Angka dihitung dari agregasi database (TOTAL), bukan dari 50 baris
  // daftar pertama — kalau dari daftar, kartu bisa menampilkan 0 padahal
  // ada puluhan topik tersimpan.
  const [sources, topics, stats] = await Promise.all([
    getTopicSources().catch(() => []),
    getStoredTopics({
      search: search || undefined,
      platform: platform || undefined,
      limit: 50,
    }).catch(() => []),
    getTopicStats().catch(() => null),
  ]);

  const totalTopics = stats?.total ?? topics.length;
  const relevantCount = stats?.relevant ?? topics.filter((t) => t.relevance >= 60).length;
  const lowRelevanceCount = Math.max(0, totalTopics - relevantCount);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Riset Topik"
        title="Topik Riset Media Sosial"
        description="Hasil riset topik lintas sumber: Instagram, Threads, Google News, Facebook, dan web."
        actions={
          <>
            <Link
              href="/admin/social-topics/jadwal"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-charcoal-700/50 px-4 py-2 text-xs font-semibold text-charcoal-200 transition-all hover:border-desert-400/40 hover:text-desert-300"
            >
              <CalendarClock size={14} />
              Jadwal Otomatis
            </Link>
            <Link
              href="/admin/social-topics/konstruksi"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-charcoal-700/50 px-4 py-2 text-xs font-semibold text-charcoal-200 transition-all hover:border-desert-400/40 hover:text-desert-300"
            >
              <HardHat size={14} />
              Riset Konstruksi
            </Link>
            <Link
              href="/admin/social-topics?action=search"
              className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/10 px-4 py-2 text-xs font-semibold text-desert-400 transition-all hover:border-desert-400/60 hover:bg-desert-400/20"
            >
              <Search size={14} />
              Cari Topik
            </Link>
          </>
        }
      />

      {/* Panel pencarian topik — inilah yang membuat modul "find topic" benar-benar
          bisa dipakai, bukan sekadar tombol yang menuju halaman kosong. */}
      <Suspense
        fallback={
          <div className="rounded-2xl border border-white/10 bg-charcoal-800/60 p-8 text-center text-sm text-charcoal-400">
            Memuat panel pencarian…
          </div>
        }
      >
        <SocialTopicSearch />
      </Suspense>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
          <p className="text-2xl font-semibold text-charcoal-100">{sources.length}</p>
          <p className="text-xs text-charcoal-400">Sumber Riset</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
          <p className="text-2xl font-semibold text-charcoal-100">{totalTopics}</p>
          <p className="text-xs text-charcoal-400">Topik Tersimpan</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
          <p className="text-2xl font-semibold text-charcoal-100">
            {relevantCount}
          </p>
          <p className="text-xs text-charcoal-400">Relevan Tinggi (≥60)</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
          <p className="text-2xl font-semibold text-charcoal-100">
            {lowRelevanceCount}
          </p>
          <p className="text-xs text-charcoal-400">Rendah (&lt;60)</p>
        </div>
      </div>

      {/* Sumbu perkembangan platform */}
      <Panel
        title="Topik per Platform"
        description="Jumlah topik yang berhasil disimpan dari setiap sumber riset."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {sources.map((source) => {
            // Hitungan dari agregasi database (TOTAL), bukan dari 50 baris
            // daftar pertama — kalau dari daftar, kartu ini menampilkan 0
            // padahal ada dozens topik tersimpan di luar 50 baris teratas.
            const count = stats?.byPlatform?.[source.source] ?? 0;
            const Icon = PLATFORM_ICONS[source.source] ?? Globe;
            return (
              <div
                key={source.source}
                className="rounded-xl border border-white/10 bg-charcoal-900/60 p-4"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg ${PLATFORM_COLORS[source.source] ?? "bg-charcoal-700/50 text-charcoal-400"}`}
                  >
                    <Icon size={16} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-charcoal-100">{source.label}</p>
                    <p className="text-[11px] text-charcoal-500">{source.description}</p>
                  </div>
                </div>
                <p
                  className={`mt-2 text-xl font-semibold ${
                    count === 0 ? "text-charcoal-600" : "text-charcoal-100"
                  }`}
                >
                  {count}
                </p>
                <p className="text-[11px] text-charcoal-500">{count === 0 ? "Belum ada" : "topik tersimpan"}</p>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Tabel topik */}
      <Suspense
        fallback={
          <div className="rounded-2xl border border-white/10 bg-charcoal-800/60 p-8 text-center text-sm text-charcoal-400">
            Memuat topik…
          </div>
        }
      >
        <SocialTopicTable
          topics={topics}
          meta={{ page, pageSize: 50, total: topics.length, totalPages: 1 }}
          search={search}
          platform={platform}
        />
      </Suspense>
    </div>
  );
}

export default async function SocialTopicsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; search?: string; platform?: string; page?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  return <PageContent searchParams={searchParams} />;
}
