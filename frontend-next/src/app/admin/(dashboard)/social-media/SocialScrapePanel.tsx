"use client";

/**
 * Panel "Scrapping Instagram & Threads".
 *
 * Menyediakan dua jalur scraping yang berbeda:
 *
 * 1. **Berdasarkan handle** — masukkan platform + username, backend membuka
 *    halaman publik Meta lewat Chromium headless, lalu mengembalikan profil
 *    (follower, jumlah post, bio, avatar) beserta daftar post lengkap dengan
 *    caption, like, komentar, tanggal publikasi, dan media.
 *
 * 2. **Berdasarkan URL post** — tempel URL satu post untuk membaca caption,
 *    statistik, dan media secara rinci.
 *
 * Semua operasi memakai pustaka open source (Puppeteer / Chromium) tanpa
 * API key berbayar. Publikasi tetap dilakukan lewat Meta Graph API resmi
 * (koneksi broadcast), bukan lewat panel ini.
 */

import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Facebook,
  Instagram,
  Loader2,
  Rss,
  Search,
  X,
} from "lucide-react";
import { Badge, btn, EmptyState, inputClass, Panel, selectClass, Toolbar } from "@/components/admin/ui";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/admin/ResponsiveTable";
import { scrapeSocialByHandle, scrapeSocialPostDetail } from "@/lib/socialClient";
import type {
  SocialPlatform,
  SocialScrapeHandleResult,
  SocialScrapePostResult,
} from "@/lib/socialResources";

const PLATFORM_META: Record<
  SocialPlatform,
  { label: string; icon: typeof Instagram; accent: string; hint: string }
> = {
  INSTAGRAM: {
    label: "Instagram",
    icon: Instagram,
    accent: "text-pink-400",
    hint: "Contoh: sanata.construction (tanpa @)",
  },
  THREADS: {
    label: "Threads",
    icon: Rss,
    accent: "text-charcoal-100",
    hint: "Contoh: sanata.construction (tanpa @)",
  },
  FACEBOOK: {
    label: "Facebook",
    icon: Facebook,
    accent: "text-blue-500",
    hint: "Hanya metadata profil — timeline berada di balik login wall.",
  },
};

/** Format angka besar agar mudah dibaca (mis. 686000000 → 686 jt). */
function formatCount(value: number | null): string {
  if (value === null || value === undefined) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)} jt`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)} rb`;
  return String(value);
}

/** Format tanggal ISO menjadi format lokal ringkas. */
function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function SocialScrapePanel() {
  const [platform, setPlatform] = useState<SocialPlatform>("THREADS");
  const [username, setUsername] = useState("");
  const [limit, setLimit] = useState(5);
  const [persist, setPersist] = useState(false);

  const [postUrl, setPostUrl] = useState("");

  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [handleResult, setHandleResult] = useState<SocialScrapeHandleResult | null>(null);
  const [postResult, setPostResult] = useState<SocialScrapePostResult | null>(null);

  const notify = useCallback((tone: "success" | "error", text: string) => {
    setMessage({ tone, text });
  }, []);

  /**
   * Definisi kolom tabel post hasil scraping.
   *
   * Satu definisi untuk tabel (md+) dan kartu (ponsel).
   */
  const scrapePostColumns = useMemo<
    ResponsiveColumn<SocialScrapeHandleResult["posts"][number]>[]
  >(
    () => [
      {
        key: "post",
        header: "Post",
        primary: true,
        render: (post) => (
          <span className="font-mono text-xs text-charcoal-300">{post.externalId}</span>
        ),
      },
      {
        key: "caption",
        header: "Caption",
        render: (post) => (
          <>
            <p className="max-w-[320px] truncate text-xs text-charcoal-200">
              {post.caption ?? "—"}
            </p>
            {post.mediaUrl && <Badge tone="info">Ada media</Badge>}
          </>
        ),
        mobileLabel: "Caption",
      },
      {
        key: "like",
        header: "Like",
        render: (post) => formatCount(post.likeCount),
        mobileLabel: "Like",
      },
      {
        key: "komentar",
        header: "Komentar",
        render: (post) => formatCount(post.commentCount),
        mobileLabel: "Komentar",
      },
      {
        key: "tanggal",
        header: "Tanggal",
        render: (post) => <span className="text-xs">{formatDate(post.postedAt)}</span>,
        mobileLabel: "Tanggal",
      },
      {
        key: "tautan",
        header: "",
        align: "right",
        mobileLabel: "Tautan",
        mobileFullWidth: true,
        render: (post) => (
          <a
            href={post.url}
            target="_blank"
            rel="noreferrer"
            className="text-charcoal-400 transition hover:text-desert-400"
            aria-label="Buka post"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        ),
      },
    ],
    []
  );

  /** Jalankan scraping berdasarkan handle platform. */
  const handleScrapeHandle = useCallback(async () => {
    const handle = username.trim().replace(/^@+/, "");
    if (!handle) {
      notify("error", "Handle tidak boleh kosong.");
      return;
    }

    setPending("handle");
    setMessage(null);
    setPostResult(null);
    try {
      const result = await scrapeSocialByHandle({
        platform,
        username: handle,
        limit,
        persist,
      });
      setHandleResult(result);
      const saved = result.persisted
        ? ` (${result.persisted.created} baru, ${result.persisted.updated} diperbarui tersimpan)`
        : "";
      notify(
        "success",
        `Berhasil membaca @${handle}: ${result.posts.length} post${saved}.`
      );
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Scrapping gagal.");
    } finally {
      setPending(null);
    }
  }, [username, platform, limit, persist, notify]);

  /** Jalankan scraping detail satu halaman post. */
  const handleScrapePost = useCallback(async () => {
    const url = postUrl.trim();
    if (!url) {
      notify("error", "URL post tidak boleh kosong.");
      return;
    }

    setPending("post");
    setMessage(null);
    setHandleResult(null);
    try {
      const result = await scrapeSocialPostDetail({ url });
      setPostResult(result);
      notify(
        result.notFound ? "error" : "success",
        result.notFound
          ? "Halaman post tidak tersedia (dihapus, privat, atau salah URL)."
          : "Detail post berhasil dibaca."
      );
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Scrapping gagal.");
    } finally {
      setPending(null);
    }
  }, [postUrl, notify]);

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------------------------
          Penjelasan singkat supaya admin tahu cara pakainya
      ------------------------------------------------------------------ */}
      <Panel>
        <div className="space-y-2 text-sm text-charcoal-300">
          <p className="font-medium text-charcoal-100">
            Scrapping Instagram &amp; Threads tanpa API key berbayar
          </p>
          <p>
            Backend membuka <strong>halaman publik</strong> Meta lewat Chromium
            headless (<code className="text-desert-400">puppeteer</code>, Apache-2.0)
            lalu membaca caption, jumlah like, komentar, tanggal publikasi, dan
            media. Akun Instagram/Threads <strong>tidak perlu didaftarkan</strong> —
            cukup handle.
          </p>
          <p className="text-xs text-charcoal-400">
            Publikasi post dilakukan lewat tab <strong>Akun Terdaftar</strong>
            di atas: tekan <strong>Masuk</strong> untuk mengambil cookie sesi
            lewat Chromium headless, lalu <strong>Publish</strong> untuk
            mengirim post memakai endpoint GraphQL web Meta — tanpa API key
            berbayar. Facebook belum didukung publish di modul opensource ini.
          </p>
        </div>
      </Panel>

      {/* ------------------------------------------------------------------
          Status pesan — diletakkan di atas agar langsung terlihat begitu
          aksi scrapping selesai, bukan jauh di bawah panel.
      ------------------------------------------------------------------ */}
      {message && (
        <div
          className={
            message.tone === "success"
              ? "flex items-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-200"
              : "flex items-center gap-2 rounded-2xl border border-red-400/25 bg-red-500/12 px-4 py-3 text-sm text-red-200"
          }
        >
          {message.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-charcoal-400 transition hover:text-charcoal-100"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ------------------------------------------------------------------
          Mode 1 — berdasarkan handle
      ------------------------------------------------------------------ */}
      <Panel>
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-charcoal-100">
              1. Scrapping profil &amp; post berdasarkan handle
            </h3>
            <p className="text-xs text-charcoal-400">
              Ambil profil publik + daftar post terbaru. Cocok untuk monitoring
              akun sendiri maupun riset kompetitor.
            </p>
          </div>

          <Toolbar>
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <select
                className={selectClass}
                value={platform}
                onChange={(e) => setPlatform(e.target.value as SocialPlatform)}
                aria-label="Platform"
              >
                {(Object.keys(PLATFORM_META) as SocialPlatform[]).map((key) => (
                  <option key={key} value={key}>
                    {PLATFORM_META[key].label}
                  </option>
                ))}
              </select>

              <input
                className={`${inputClass} max-w-xs`}
                placeholder={PLATFORM_META[platform].hint}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                aria-label="Username"
              />

              <select
                className={selectClass}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                aria-label="Jumlah post"
              >
                {[3, 5, 10, 15, 25].map((n) => (
                  <option key={n} value={n}>
                    {n} post
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-charcoal-300">
                <input
                  type="checkbox"
                  checked={persist}
                  onChange={(e) => setPersist(e.target.checked)}
                  className="h-3.5 w-3.5 accent-desert-400"
                />
                Simpan ke riwayat
              </label>

              <button
                type="button"
                className={btn("primary")}
                onClick={handleScrapeHandle}
                disabled={pending === "handle"}
              >
                {pending === "handle" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Scrapping
              </button>
            </div>
          </Toolbar>

          {handleResult && (
            <div className="space-y-4">
              {/* Profil */}
              <div className="rounded-2xl border border-white/10 bg-charcoal-800/60 p-4">
                <div className="flex flex-wrap items-center gap-4">
                  {handleResult.profile.avatarUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={handleResult.profile.avatarUrl}
                      alt={handleResult.profile.displayName ?? handleResult.profile.username}
                      className="h-14 w-14 rounded-full border border-white/10 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-charcoal-100">
                      {handleResult.profile.displayName ?? handleResult.profile.username}
                    </p>
                    <p className="text-xs text-charcoal-400">
                      @{handleResult.profile.username}
                    </p>
                    {handleResult.profile.bio && (
                      <p className="mt-1 line-clamp-2 text-xs text-charcoal-300">
                        {handleResult.profile.bio}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-4 text-center">
                    <div>
                      <p className="text-sm font-semibold text-charcoal-100">
                        {formatCount(handleResult.profile.followers)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-charcoal-400">
                        Pengikut
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-charcoal-100">
                        {formatCount(handleResult.profile.postCount)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-charcoal-400">
                        Postingan
                      </p>
                    </div>
                  </div>
                  <a
                    href={handleResult.profile.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-charcoal-400 transition hover:text-desert-400"
                    aria-label="Buka profil di situs Meta"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>

              {/* Daftar post */}
              {handleResult.posts.length === 0 ? (
                <EmptyState
                  title="Tidak ada post yang terbaca"
                  description="Akun mungkin privat, tidak ada post, atau handle salah."
                />
              ) : (
                <ResponsiveTable
                  ariaLabel="Daftar post hasil scraping"
                  columns={scrapePostColumns}
                  rows={handleResult.posts}
                  rowKey={(post) => post.externalId}
                />
              )}
            </div>
          )}
        </div>
      </Panel>

      {/* ------------------------------------------------------------------
          Mode 2 — berdasarkan URL post
      ------------------------------------------------------------------ */}
      <Panel>
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-charcoal-100">
              2. Scrapping detail satu halaman post
            </h3>
            <p className="text-xs text-charcoal-400">
              Tempel URL post Instagram atau Threads untuk membaca caption,
              statistik, tanggal publikasi, dan media secara rinci.
            </p>
          </div>

          <Toolbar>
            <input
              className={`${inputClass} flex-1`}
              placeholder="https://www.instagram.com/p/xxxx/ atau https://www.threads.net/@user/post/xxxx"
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              aria-label="URL post"
            />
            <button
              type="button"
              className={btn("primary")}
              onClick={handleScrapePost}
              disabled={pending === "post"}
            >
              {pending === "post" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Baca Detail
            </button>
          </Toolbar>

          {postResult && (
            <div className="rounded-2xl border border-white/10 bg-charcoal-800/60 p-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  {postResult.thumbnailUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={postResult.thumbnailUrl}
                      alt="Media post"
                      className="h-20 w-20 rounded-xl border border-white/10 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-charcoal-100">
                      {postResult.authorName ?? "—"}
                      {postResult.authorHandle && (
                        <span className="ml-1 text-xs text-charcoal-400">
                          @{postResult.authorHandle}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-charcoal-400">
                      {formatDate(postResult.postedAt)}
                    </p>
                  </div>
                  <div className="flex gap-4 text-center">
                    <div>
                      <p className="text-sm font-semibold text-charcoal-100">
                        {formatCount(postResult.likeCount)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-charcoal-400">
                        Like
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-charcoal-100">
                        {formatCount(postResult.commentCount)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-charcoal-400">
                        Komentar
                      </p>
                    </div>
                  </div>
                  <a
                    href={postResult.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-charcoal-400 transition hover:text-desert-400"
                    aria-label="Buka post"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>

                {postResult.caption && (
                  <p className="whitespace-pre-wrap rounded-xl bg-charcoal-900/60 p-3 text-xs leading-relaxed text-charcoal-200">
                    {postResult.caption}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
