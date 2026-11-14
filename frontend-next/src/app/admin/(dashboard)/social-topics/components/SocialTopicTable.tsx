"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2, Search, ExternalLink } from "lucide-react";
import type { PaginatedMeta } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, Panel, Toolbar, Th, Td, inputClass } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { deleteStoredTopic } from "@/lib/socialTopicClient";
import type { Topic } from "@/lib/socialTopicResources";

/** Peta label ringkas per platform. */
const PLATFORM_LABELS: Record<string, string> = {
  INSTAGRAM: "IG",
  THREADS: "Threads",
  FACEBOOK: "FB",
  GOOGLE_NEWS: "Google News",
  WEB: "Web",
};

/**
 * Tabel topik riset yang tersimpan.
 *
 * Data diambil di Server Component (`page.tsx`) dan difilter di server lewat
 * query parameter. Komponen ini TIDAK melakukan fetch sendiri.
 *
 * Alasan: versi sebelumnya memuat data lewat `useEffect` dengan `metaState`
 * sebagai dependensi, sementara `metaState` di-set di dalam effect itu juga.
 * Setiap render memicu effect lagi → request berulang tanpa henti →
 * rate limiter backend habis (HTTP 429) dan halaman macet.
 *
 * Sekarang pencarian memakai form `method=get` sehingga server yang memfilter:
 * satu request per submit, bukan satu request per ketikan.
 */
export function SocialTopicTable({
  topics,
  meta,
  search,
  platform = "",
}: {
  topics: Topic[];
  meta: PaginatedMeta;
  search: string;
  platform?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);

  /** Perbarui query parameter tanpa reload penuh. */
  const setParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== "page") params.delete("page");
    router.push(`/admin/social-topics?${params.toString()}`);
  };

  const handleRemove = (topic: Topic) =>
    ask({
      title: `Hapus topik "${topic.title}"?`,
      description: "Topik akan dihapus dari daftar yang tersimpan.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        startTransition(async () => {
          try {
            if (topic.id) {
              await deleteStoredTopic(topic.id);
            }
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Gagal menghapus.");
          }
        });
      },
    });

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Filter dikirim ke server — tidak ada polling dari browser. */}
      <form method="get" action="/admin/social-topics">
        <Toolbar>
          <div className="relative flex-1 min-w-[220px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
            />
            <input
              type="search"
              name="search"
              defaultValue={search}
              placeholder="Cari judul atau deskripsi..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-3.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10 transition-all"
            />
          </div>
          <select
            name="platform"
            defaultValue={platform}
            className={`${inputClass} w-auto max-w-[160px] text-xs`}
          >
            <option value="">Semua platform</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="THREADS">Threads</option>
            <option value="FACEBOOK">Facebook</option>
            <option value="GOOGLE_NEWS">Google News</option>
            <option value="WEB">Web</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-charcoal-700/60 px-3 py-2 text-xs font-semibold text-charcoal-100 transition hover:bg-charcoal-700"
          >
            <Search size={13} /> Terapkan
          </button>
          <span className="text-xs text-charcoal-500">{meta.total} topik</span>
        </Toolbar>
      </form>

      {topics.length === 0 ? (
        <EmptyState
          icon={<Search size={20} />}
          title={search ? "Tidak ada hasil" : "Belum ada topik tersimpan"}
          description={
            search
              ? "Coba ubah kata kunci pencarian."
              : "Jalankan pencarian topik di panel atas untuk mengisi daftar ini."
          }
        />
      ) : (
        <Panel padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <Th>Judul</Th>
                  <Th>Platform</Th>
                  <Th>Sumber</Th>
                  <Th>Kata Kunci</Th>
                  <Th>Relevansi</Th>
                  <Th>Ditenang</Th>
                  <Th className="text-right">Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {topics.map((t) => (
                  <tr key={t.id ?? t.url} className="transition-colors hover:bg-white/[0.02]">
                    <Td>
                      <p className="text-sm font-medium text-charcoal-200">{t.title}</p>
                      {t.url && (
                        <a
                          href={t.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-xs text-charcoal-500 hover:text-desert-200"
                        >
                          <ExternalLink size={11} />
                          <span className="break-all">{t.url}</span>
                        </a>
                      )}
                    </Td>
                    <Td>
                      <Badge tone="info">{PLATFORM_LABELS[t.platform] ?? t.platform}</Badge>
                    </Td>
                    <Td>
                      <p className="text-xs text-charcoal-400">{t.author ?? "—"}</p>
                    </Td>
                    <Td>
                      <p className="text-xs text-charcoal-500">{t.keyword ?? "—"}</p>
                    </Td>
                    <Td>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${
                          t.relevance >= 60
                            ? "bg-emerald-400/15 text-emerald-300"
                            : t.relevance >= 30
                              ? "bg-amber-400/15 text-amber-300"
                              : "bg-charcoal-700/60 text-charcoal-400"
                        }`}
                      >
                        {t.relevance}/100
                      </span>
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-500">
                        {t.createdAt ? formatDate(t.createdAt) : "—"}
                      </span>
                    </Td>
                    <Td className="text-right">
                      <button
                        onClick={() => handleRemove(t)}
                        disabled={isPending}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-charcoal-400 transition-all hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
                        title="Hapus"
                      >
                        <Trash2 size={13} />
                      </button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
