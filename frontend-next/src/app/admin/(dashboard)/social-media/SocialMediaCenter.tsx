"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Facebook,
  Instagram,
  Loader2,
  RefreshCw,
  Rss,
  Search,
  Send,
} from "lucide-react";
import {
  btn,
  EmptyState,
  inputClass,
  Panel,
  PageHeader,
  selectClass,
} from "@/components/admin/ui";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/admin/ResponsiveTable";
import {
  getSocialPosts,
  publishSocialPost,
  scrapeSocialUrl,
} from "@/lib/socialClient";
import { SocialScrapePanel } from "./SocialScrapePanel";
import type {
  SocialAccount,
  SocialPaginatedMeta,
  SocialPlatform,
  SocialPost,
  SocialScrapeResult,
} from "@/lib/socialResources";

const PLATFORM_META: Record<
  SocialPlatform,
  { label: string; icon: typeof Instagram; accent: string }
> = {
  INSTAGRAM: { label: "Instagram", icon: Instagram, accent: "text-pink-400" },
  THREADS: { label: "Threads", icon: Rss, accent: "text-charcoal-100" },
  FACEBOOK: { label: "Facebook", icon: Facebook, accent: "text-blue-500" },
};

/**
 * Operasional publikasi, scraping, dan arsip post. Pengelolaan sesi serta
 * kredensial akun hanya dilakukan di menu Konektivitas.
 */
export function SocialMediaCenter({
  initialAccounts,
  initialPosts,
  postsMeta,
}: {
  initialAccounts: SocialAccount[];
  initialPosts: SocialPost[];
  postsMeta: SocialPaginatedMeta | null;
}) {
  const [posts, setPosts] = useState<SocialPost[]>(initialPosts);
  const [postSearch, setPostSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const [publishTarget, setPublishTarget] = useState<SocialAccount | null>(null);
  const [publishText, setPublishText] = useState("");
  const [publishImageUrl, setPublishImageUrl] = useState("");
  const [publishLinkUrl, setPublishLinkUrl] = useState("");
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [scrapeResult, setScrapeResult] = useState<SocialScrapeResult | null>(null);

  const notify = useCallback((tone: "success" | "error", text: string) => {
    setMessage({ tone, text });
  }, []);

  /** Jalankan operasi async sambil menandai status proses. */
  const run = useCallback(
    async (key: string, task: () => Promise<string>) => {
      setPending(key);
      setMessage(null);
      try {
        const result = await task();
        notify("success", result);
      } catch (error) {
        notify("error", error instanceof Error ? error.message : "Terjadi kesalahan.");
      } finally {
        setPending(null);
      }
    },
    [notify],
  );

  /** Muat ulang arsip post sesuai filter pencarian. */
  const reloadPosts = useCallback(async () => {
    const result = await getSocialPosts({
      search: postSearch || undefined,
      limit: 50,
    });
    setPosts(result.data);
  }, [postSearch]);

  const stats = useMemo(() => {
    const byPlatform: Record<string, number> = {};
    for (const post of posts) {
      byPlatform[post.platform] = (byPlatform[post.platform] ?? 0) + 1;
    }
    return {
      totalPosts: postsMeta?.total ?? posts.length,
      byPlatform,
    };
  }, [posts, postsMeta]);

  const postColumns = useMemo<ResponsiveColumn<SocialPost>[]>(
    () => [
      {
        key: "platform",
        header: "Platform",
        render: (post) => {
          const meta = PLATFORM_META[post.platform];
          const Icon = meta.icon;
          return (
            <span className={`inline-flex items-center gap-2 ${meta.accent}`}>
              <Icon size={15} /> {meta.label}
            </span>
          );
        },
        mobileLabel: "Platform",
      },
      {
        key: "penulis",
        header: "Penulis",
        primary: true,
        render: (post) => `@${post.authorHandle ?? "—"}`,
      },
      {
        key: "caption",
        header: "Caption",
        render: (post) => (
          <span className="line-clamp-2 text-charcoal-300">{post.caption ?? "—"}</span>
        ),
        mobileLabel: "Caption",
        className: "max-w-[320px]",
      },
      {
        key: "engagement",
        header: "Engagement",
        render: (post) => (
          <span className="text-xs text-charcoal-400">
            ♥ {post.likeCount ?? 0} · 💬 {post.commentCount ?? 0}
            {post.repostCount != null && ` · ↻ ${post.repostCount}`}
          </span>
        ),
        mobileLabel: "Engagement",
      },
      {
        key: "waktu",
        header: "Waktu",
        render: (post) => (
          <span className="text-xs text-charcoal-400">
            {post.postedAt ? new Date(post.postedAt).toLocaleString("id-ID") : "—"}
          </span>
        ),
        mobileLabel: "Waktu",
      },
      {
        key: "tautan",
        header: "Tautan",
        align: "right",
        mobileLabel: "Tautan",
        mobileFullWidth: true,
        render: (post) => (
          <a
            href={post.url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-xs text-desert-200 hover:underline"
          >
            <ExternalLink size={12} /> Buka
          </a>
        ),
      },
    ],
    [],
  );

  const handlePublish = async () => {
    if (!publishTarget) return;
    const target = publishTarget;
    if (!publishText.trim()) {
      notify("error", "Teks post tidak boleh kosong.");
      return;
    }
    await run(`publish:${target.id}`, async () => {
      const result = await publishSocialPost(target.id, {
        text: publishText.trim(),
        imageUrl: publishImageUrl.trim() || null,
        linkUrl: publishLinkUrl.trim() || null,
      });
      await reloadPosts();
      setPublishTarget(null);
      setPublishText("");
      setPublishImageUrl("");
      setPublishLinkUrl("");
      return `Post terkirim: ${result.url}`;
    });
  };

  const handleScrape = async () => {
    if (!scrapeUrl.trim()) {
      notify("error", "URL wajib diisi.");
      return;
    }
    await run("scrape", async () => {
      const result = await scrapeSocialUrl({ url: scrapeUrl.trim() });
      setScrapeResult(result);
      return "Scraping selesai.";
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Publikasi & Riset"
        title="Publikasi Sosial"
        description="Publikasikan konten, scraping informasi, dan periksa arsip post. Semua akun dikelola di menu Konektivitas."
        actions={
          <>
            <button
              type="button"
              className={btn("secondary", "sm")}
              onClick={() => {
                void run("reload", async () => {
                  await reloadPosts();
                  return "Data post dimuat ulang.";
                });
              }}
              disabled={pending === "reload"}
            >
              {pending === "reload" ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              Muat Ulang
            </button>
            <Link href="/admin/devices" className={btn("primary", "sm")}>
              Kelola Konektivitas
            </Link>
          </>
        }
      />

      {message && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
            message.tone === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {message.tone === "success" ? (
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          ) : (
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
          )}
          <span className="break-words">{message.text}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Total Post" value={stats.totalPosts} />
        <StatCard
          label="Per Platform"
          value={
            Object.entries(stats.byPlatform)
              .map(([key, value]) => `${key.slice(0, 3).toUpperCase()} ${value}`)
              .join(" · ") || "—"
          }
          small
        />
      </div>

      <Panel
        title="Publikasi Konten"
        description="Pilih akun yang sudah dihubungkan, lalu buka formulir publikasi."
      >
        {initialAccounts.length === 0 ? (
          <EmptyState
            title="Belum ada akun"
            description="Hubungkan akun Instagram, Threads, atau Facebook melalui menu Konektivitas."
            action={
              <Link href="/admin/devices" className={btn("primary", "sm")}>
                Kelola Konektivitas
              </Link>
            }
          />
        ) : (
          <select
            aria-label="Akun publikasi"
            className={selectClass}
            value={publishTarget?.id ?? ""}
            onChange={(event) => {
              const account = initialAccounts.find(
                (item) => item.id === event.target.value,
              );
              setPublishTarget(account ?? null);
            }}
          >
            <option value="">Pilih akun untuk publikasi</option>
            {initialAccounts.map((account) => (
              <option key={account.id} value={account.id}>
                {PLATFORM_META[account.platform].label} — @{account.username} · {account.sessionStatus}
              </option>
            ))}
          </select>
        )}
      </Panel>

      {publishTarget && (
        <Panel
          title={`Publish ke @${publishTarget.username}`}
          description="Facebook tidak mendukung publish via modul opensource."
        >
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Teks / Kaption
              </span>
              <textarea
                className={`${inputClass} min-h-[120px] leading-relaxed`}
                placeholder="Tulis caption post…"
                value={publishText}
                onChange={(event) => setPublishText(event.target.value)}
              />
            </label>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  URL Gambar <span className="normal-case text-charcoal-600">(opsional)</span>
                </span>
                <input
                  className={inputClass}
                  placeholder="https://…/foto.jpg"
                  value={publishImageUrl}
                  onChange={(event) => setPublishImageUrl(event.target.value)}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  URL Tautan <span className="normal-case text-charcoal-600">(opsional)</span>
                </span>
                <input
                  className={inputClass}
                  placeholder="https://sanatagroup.id"
                  value={publishLinkUrl}
                  onChange={(event) => setPublishLinkUrl(event.target.value)}
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn("primary", "sm")}
                onClick={handlePublish}
                disabled={pending === `publish:${publishTarget.id}`}
              >
                {pending === `publish:${publishTarget.id}` ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
                Kirim Post
              </button>
              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => setPublishTarget(null)}
              >
                Batal
              </button>
            </div>
          </div>
        </Panel>
      )}

      <SocialScrapePanel />

      <Panel
        title="Scraping Halaman Publik"
        description="Mengambil metadata & tautan post dari halaman publik tanpa login (Chromium headless)."
      >
        <div className="flex flex-col gap-2 md:flex-row">
          <input
            className={inputClass}
            placeholder="https://www.threads.net/@sanata.construction"
            value={scrapeUrl}
            onChange={(event) => setScrapeUrl(event.target.value)}
          />
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={handleScrape}
            disabled={pending === "scrape"}
          >
            {pending === "scrape" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Eye size={14} />
            )}
            Scrape
          </button>
        </div>

        {scrapeResult && (
          <div className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-charcoal-900/60 p-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Judul
              </p>
              <p className="text-sm text-charcoal-100">{scrapeResult.title ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Deskripsi
              </p>
              <p className="text-sm text-charcoal-300">{scrapeResult.description ?? "—"}</p>
            </div>
            {scrapeResult.postLinks.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                  Tautan Post ({scrapeResult.postLinks.length})
                </p>
                <ul className="mt-1 space-y-1">
                  {scrapeResult.postLinks.map((link) => (
                    <li key={link}>
                      <a
                        href={link}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 break-all text-xs text-desert-200 hover:underline"
                      >
                        <ExternalLink size={12} /> {link}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Panel>

      <Panel
        title="Post Tersimpan"
        description={`${postsMeta?.total ?? posts.length} post hasil sinkronisasi`}
        actions={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-charcoal-500"
              />
              <input
                className="rounded-xl border border-white/10 bg-charcoal-900 py-1.5 pl-8 pr-3 text-xs text-charcoal-100"
                placeholder="Cari caption…"
                value={postSearch}
                onChange={(event) => setPostSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void reloadPosts();
                }}
              />
            </div>
            <button
              type="button"
              className={btn("ghost", "sm")}
              onClick={() => void reloadPosts()}
              disabled={pending === "reload"}
            >
              <Search size={13} /> Cari
            </button>
          </div>
        }
        padded={false}
      >
        {posts.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Belum ada post"
              description="Sinkronkan akun dari menu Konektivitas untuk menarik post terbaru dari platform."
            />
          </div>
        ) : (
          <ResponsiveTable
            ariaLabel="Daftar post tersimpan"
            columns={postColumns}
            rows={posts}
            rowKey={(post) => post.id}
          />
        )}
      </Panel>
    </div>
  );
}

/** Kartu statistik ringkas. */
function StatCard({
  label,
  value,
  small = false,
}: {
  label: string;
  value: number | string;
  small?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 px-4 py-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-charcoal-500">
        {label}
      </p>
      <p
        className={`mt-1 font-display font-semibold text-charcoal-50 ${
          small ? "text-sm" : "text-2xl"
        }`}
      >
        {value}
      </p>
    </div>
  );
}
