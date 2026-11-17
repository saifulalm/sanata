"use client";

import { useCallback, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Instagram,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Rss,
  Facebook,
  ExternalLink,
  Search,
  Eye,
  Pencil,
} from "lucide-react";
import { Badge, btn, EmptyState, inputClass, Panel, PageHeader, selectClass, Toolbar } from "@/components/admin/ui";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/admin/ResponsiveTable";
import {
  createSocialAccount,
  deleteSocialAccount,
  getSocialAccounts,
  getSocialPosts,
  loginSocialAccount,
  logoutSocialAccount,
  publishSocialPost,
  scrapeSocialUrl,
  syncSocialAccount,
  updateSocialAccount,
} from "@/lib/socialClient";
import { SocialScrapePanel } from "./SocialScrapePanel";
import type {
  SocialAccount,
  SocialPaginatedMeta,
  SocialPlatform,
  SocialPlatformCapability,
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

/** Pemetaan status sesi ke warna badge. */
function sessionTone(status: SocialAccount["sessionStatus"]) {
  if (status === "CONNECTED") return "success" as const;
  if (status === "ERROR") return "danger" as const;
  return "neutral" as const;
}

export function SocialMediaCenter({
  platforms,
  initialAccounts,
  initialPosts,
  accountsMeta,
  postsMeta,
}: {
  platforms: SocialPlatformCapability[];
  initialAccounts: SocialAccount[];
  initialPosts: SocialPost[];
  accountsMeta: SocialPaginatedMeta | null;
  postsMeta: SocialPaginatedMeta | null;
}) {
  const [accounts, setAccounts] = useState<SocialAccount[]>(initialAccounts);
  const [posts, setPosts] = useState<SocialPost[]>(initialPosts);
  const [platformFilter, setPlatformFilter] = useState<SocialPlatform | "">("");
  const [postSearch, setPostSearch] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  // Formulir tambah akun
  const [showForm, setShowForm] = useState(false);
  const [formPlatform, setFormPlatform] = useState<SocialPlatform>("THREADS");
  const [formUsername, setFormUsername] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formLabel, setFormLabel] = useState("");

  // Formulir publish
  const [publishTarget, setPublishTarget] = useState<SocialAccount | null>(null);
  const [publishText, setPublishText] = useState("");
  const [publishImageUrl, setPublishImageUrl] = useState("");
  const [publishLinkUrl, setPublishLinkUrl] = useState("");

  // Scraping on-the-fly
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [scrapeResult, setScrapeResult] = useState<SocialScrapeResult | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<SocialAccount | null>(null);

  // Formulir ubah akun. `editTarget` null berarti formulir tertutup.
  // Password tidak pernah di-prefill — nilai penuhnya hanya ada di server.
  const [editTarget, setEditTarget] = useState<SocialAccount | null>(null);
  const [editPassword, setEditPassword] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [editEnabled, setEditEnabled] = useState(true);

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
    [notify]
  );

  /** Muat ulang daftar akun dari server. */
  const reloadAccounts = useCallback(async () => {
    const result = await getSocialAccounts({
      platform: platformFilter || undefined,
      limit: 50,
    });
    setAccounts(result.data);
  }, [platformFilter]);

  /** Muat ulang daftar post dari server. */
  const reloadPosts = useCallback(async () => {
    const result = await getSocialPosts({
      platform: platformFilter || undefined,
      search: postSearch || undefined,
      limit: 50,
    });
    setPosts(result.data);
  }, [platformFilter, postSearch]);

  /** Ringkasan jumlah post per platform. */
  const stats = useMemo(() => {
    const byPlatform: Record<string, number> = {};
    for (const post of posts) {
      byPlatform[post.platform] = (byPlatform[post.platform] ?? 0) + 1;
    }
    return {
      totalAccounts: accounts.length,
      connected: accounts.filter((a) => a.sessionStatus === "CONNECTED").length,
      totalPosts: postsMeta?.total ?? posts.length,
      byPlatform,
    };
  }, [accounts, posts, postsMeta]);

  /**
   * Definisi kolom tabel post tersimpan.
   *
   * Sama seperti `accountColumns` — satu definisi dipakai tabel dan kartu.
   */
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
    []
  );

  const handleCreate = async () => {
    if (!formUsername.trim()) {
      notify("error", "Username wajib diisi.");
      return;
    }
    await run("create", async () => {
      await createSocialAccount({
        platform: formPlatform,
        username: formUsername.trim().replace(/^@/, ""),
        password: formPassword.trim() || null,
        label: formLabel.trim() || null,
        isEnabled: true,
      });
      await reloadAccounts();
      setShowForm(false);
      setFormUsername("");
      setFormPassword("");
      setFormLabel("");
      return `Akun ${formPlatform} berhasil ditambahkan.`;
    });
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await run(`delete:${target.id}`, async () => {
      const result = await deleteSocialAccount(target.id);
      await reloadAccounts();
      return `Akun ${target.username} dihapus (${result.deletedPosts} post ikut dibersihkan).`;
    });
  };

  const handleToggleEnabled = async (account: SocialAccount) => {
    await run(`toggle:${account.id}`, async () => {
      await updateSocialAccount(account.id, { isEnabled: !account.isEnabled });
      await reloadAccounts();
      return `Akun ${account.username} ${account.isEnabled ? "dinonaktifkan" : "diaktifkan"}.`;
    });
  };

  /** Buka formulir ubah akun — field di-prefill dari data yang tersimpan. */
  const handleOpenEdit = (account: SocialAccount) => {
    setEditTarget(account);
    setEditPassword("");
    setEditLabel(account.label ?? "");
    setEditEnabled(account.isEnabled);
  };

  /**
   * Simpan perubahan akun.
   *
   * Password hanya dikirim kalau admin mengetiknya ulang; kolom kosong
   * berarti "jangan diubah". Label justru selalu dikirim — termasuk string
   * kosong — supaya catatan lama bisa dikosongkan oleh admin.
   */
  const handleSaveEdit = async () => {
    if (!editTarget) return;
    const target = editTarget;
    await run(`edit:${target.id}`, async () => {
      const payload: {
        label: string | null;
        password?: string;
        isEnabled: boolean;
      } = {
        label: editLabel.trim() || null,
        isEnabled: editEnabled,
      };
      if (editPassword.trim()) payload.password = editPassword.trim();

      await updateSocialAccount(target.id, payload);
      await reloadAccounts();
      setEditTarget(null);
      setEditPassword("");
      return `Akun ${target.username} diperbarui.`;
    });
  };

  const handleLogin = async (account: SocialAccount) => {
    await run(`login:${account.id}`, async () => {
      const result = await loginSocialAccount(account.id);
      await reloadAccounts();
      return (
        result.session?.message ||
        `Login ${account.username} berhasil (${result.account.sessionStatus}).`
      );
    });
  };

  const handleLogout = async (account: SocialAccount) => {
    await run(`logout:${account.id}`, async () => {
      await logoutSocialAccount(account.id);
      await reloadAccounts();
      return `Sesi ${account.username} dihapus.`;
    });
  };

  const handleSync = async (account: SocialAccount) => {
    await run(`sync:${account.id}`, async () => {
      const result = await syncSocialAccount(account.id, 20);
      await reloadPosts();
      return `Sinkronisasi selesai: ${result.created} baru, ${result.updated} diperbarui.`;
    });
  };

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

  /**
   * Definisi kolom tabel akun media sosial.
   *
   * TABEL dan KARTU dibangun dari definisi yang sama — bukan dua implementasi
   * terpisah. Kalau dipisah, isinya pasti berbeda someday dan admin akan
   * melihat data berbeda di layar berbeda.
   */
  const accountColumns = useMemo<ResponsiveColumn<SocialAccount>[]>(
    () => [
      {
        key: "platform",
        header: "Platform",
        render: (account) => {
          const meta = PLATFORM_META[account.platform];
          const Icon = meta.icon;
          return (
            <span className={`inline-flex items-center gap-2 ${meta.accent}`}>
              <Icon size={15} />
              {meta.label}
            </span>
          );
        },
        mobileLabel: "Platform",
      },
      {
        key: "username",
        header: "Username",
        primary: true,
        render: (account) => (
          <>
            <span className="font-medium">@{account.username}</span>
            {account.displayName && (
              <span className="ml-2 text-xs text-charcoal-500">{account.displayName}</span>
            )}
          </>
        ),
      },
      {
        key: "sesi",
        header: "Sesi",
        render: (account) => (
          <Badge tone={sessionTone(account.sessionStatus)}>{account.sessionStatus}</Badge>
        ),
        mobileLabel: "Sesi",
      },
      {
        key: "kredensial",
        header: "Kredensial",
        render: (account) => (
          <Badge tone={account.hasCredentials ? "success" : "warning"}>
            {account.hasCredentials ? "Tersimpan" : "Belum ada"}
          </Badge>
        ),
        mobileLabel: "Kredensial",
      },
      {
        key: "post",
        header: "Post",
        align: "right",
        render: (account) => (
          <span className="text-xs tabular-nums text-charcoal-400">{account.postCount ?? 0}</span>
        ),
        mobileLabel: "Jumlah Post",
      },
      {
        key: "aktif",
        header: "Aktif",
        render: (account) => (
          <Badge tone={account.isEnabled ? "info" : "neutral"}>
            {account.isEnabled ? "Ya" : "Tidak"}
          </Badge>
        ),
        mobileLabel: "Aktif",
      },
      {
        key: "sinkron",
        header: "Sinkron Terakhir",
        render: (account) => (
          <span className="text-xs text-charcoal-400">
            {account.lastSyncedAt
              ? new Date(account.lastSyncedAt).toLocaleString("id-ID")
              : "—"}
          </span>
        ),
        mobileLabel: "Sinkron Terakhir",
      },
      {
        key: "aksi",
        header: "Aksi",
        align: "right",
        mobileLabel: "Aksi",
        // Di kartu, area aksi dibuat selebar kartu supaya tombolnya mudah ditekan.
        mobileFullWidth: true,
        render: (account) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <IconAction
              label="Login"
              icon={LogIn}
              busy={pending === `login:${account.id}`}
              onClick={() => handleLogin(account)}
            />
            <IconAction
              label="Sinkron"
              icon={Download}
              busy={pending === `sync:${account.id}`}
              onClick={() => handleSync(account)}
            />
            <IconAction
              label="Publish"
              icon={Send}
              busy={pending === `publish:${account.id}`}
              onClick={() => setPublishTarget(account)}
            />
            <IconAction
              label={account.isEnabled ? "Nonaktifkan" : "Aktifkan"}
              icon={RefreshCw}
              busy={pending === `toggle:${account.id}`}
              onClick={() => handleToggleEnabled(account)}
            />
            <IconAction
              label="Ubah"
              icon={Pencil}
              busy={pending === `edit:${account.id}`}
              onClick={() => handleOpenEdit(account)}
            />
            {account.sessionStatus !== "DISCONNECTED" && (
              <IconAction
                label="Logout"
                icon={LogOut}
                busy={pending === `logout:${account.id}`}
                onClick={() => handleLogout(account)}
              />
            )}
            <IconAction
              label="Hapus"
              icon={Trash2}
              tone="danger"
              busy={pending === `delete:${account.id}`}
              onClick={() => setDeleteTarget(account)}
            />
          </div>
        ),
      },
    ],
    [
      pending,
      handleLogin,
      handleSync,
      handleToggleEnabled,
      handleOpenEdit,
      handleLogout,
    ]
  );

  const capability = useMemo(
    () => platforms.find((p) => p.platform === formPlatform),
    [platforms, formPlatform]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Open Source · Tanpa API Key Berbayar"
        title="Media Sosial"
        description="Kelola akun Instagram, Threads, dan Facebook untuk broadcast, scraping informasi, dan publikasi konten."
        actions={
          <>
            <button
              type="button"
              className={btn("secondary", "sm")}
              onClick={() => {
                void run("reload", async () => {
                  await reloadAccounts();
                  await reloadPosts();
                  return "Data dimuat ulang.";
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
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={() => setShowForm((value) => !value)}
            >
              <Plus size={14} /> Tambah Akun
            </button>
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

      {/* Ringkasan angka */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Akun" value={stats.totalAccounts} />
        <StatCard label="Sesi Aktif" value={stats.connected} tone="success" />
        <StatCard label="Total Post" value={stats.totalPosts} />
        <StatCard
          label="Per Platform"
          value={Object.entries(stats.byPlatform)
            .map(([key, value]) => `${key.slice(0, 3).toUpperCase()} ${value}`)
            .join(" · ") || "—"}
          small
        />
      </div>

      {/* Formulir tambah akun */}
      {showForm && (
        <Panel title="Tambah Akun Media Sosial" description="Kredensial disimpan terenkripsi di database.">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Platform
              </span>
              <select
                className={selectClass}
                value={formPlatform}
                onChange={(e) => setFormPlatform(e.target.value as SocialPlatform)}
              >
                <option value="THREADS">Threads</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK">Facebook</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Username / Handle
              </span>
              <input
                className={inputClass}
                placeholder="sanata.construction"
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Password <span className="normal-case text-charcoal-600">(opsional)</span>
              </span>
              <input
                type="password"
                className={inputClass}
                placeholder="••••••••"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Label
              </span>
              <input
                className={inputClass}
                placeholder="Akun utama Sanata"
                value={formLabel}
                onChange={(e) => setFormLabel(e.target.value)}
              />
            </label>
          </div>

          {capability && (
            <p className="mt-4 rounded-xl border border-white/10 bg-charcoal-900/60 px-3.5 py-3 text-xs text-charcoal-400">
              <span className="font-semibold text-charcoal-200">{capability.label}:</span>{" "}
              {capability.notes} Pustaka: <code className="text-desert-200">{capability.module}</code>
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={handleCreate}
              disabled={pending === "create"}
            >
              {pending === "create" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Simpan Akun
            </button>
            <button type="button" className={btn("ghost", "sm")} onClick={() => setShowForm(false)}>
              Batal
            </button>
          </div>
        </Panel>
      )}

      {/* Daftar akun */}
      <Panel
        title="Akun Terdaftar"
        description={`${accountsMeta?.total ?? accounts.length} akun pada basis data`}
        actions={
          <select
            className="rounded-xl border border-white/10 bg-charcoal-900 px-3 py-1.5 text-xs text-charcoal-100"
            value={platformFilter}
            onChange={(e) => {
              setPlatformFilter(e.target.value as SocialPlatform | "");
              void reloadAccounts();
            }}
          >
            <option value="">Semua Platform</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="THREADS">Threads</option>
            <option value="FACEBOOK">Facebook</option>
          </select>
        }
        padded={false}
      >
        {accounts.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Belum ada akun"
              description="Tambahkan akun Instagram, Threads, atau Facebook untuk mulai sinkronisasi dan publikasi."
              action={
                <button type="button" className={btn("primary", "sm")} onClick={() => setShowForm(true)}>
                  <Plus size={14} /> Tambah Akun
                </button>
              }
            />
          </div>
        ) : (
          <ResponsiveTable
            ariaLabel="Daftar akun media sosial"
            columns={accountColumns}
            rows={accounts}
            rowKey={(account) => account.id}
          />
        )}
      </Panel>

      {/* Formulir ubah akun */}
      {editTarget && (
        <Panel
          title={`Ubah Akun @${editTarget.username}`}
          description="Password tidak pernah ditampilkan. Kosongkan bila tidak diubah."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Platform
              </span>
              <input
                className={`${inputClass} opacity-60`}
                value={PLATFORM_META[editTarget.platform].label}
                readOnly
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Username
              </span>
              <input
                className={`${inputClass} opacity-60`}
                value={`@${editTarget.username}`}
                readOnly
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Password <span className="normal-case text-charcoal-600">(opsional)</span>
              </span>
              <input
                type="password"
                className={inputClass}
                placeholder="••••••••"
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                autoComplete="new-password"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Label
              </span>
              <input
                className={inputClass}
                placeholder="Akun utama Sanata"
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
              />
            </label>
          </div>

          <label className="mt-4 flex items-center gap-2.5 text-sm text-charcoal-300">
            <input
              type="checkbox"
              checked={editEnabled}
              onChange={(e) => setEditEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 accent-desert-400"
            />
            Aktifkan akun ini
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={handleSaveEdit}
              disabled={pending === `edit:${editTarget.id}`}
            >
              {pending === `edit:${editTarget.id}` ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Pencil size={14} />
              )}
              Simpan Perubahan
            </button>
            <button
              type="button"
              className={btn("ghost", "sm")}
              onClick={() => setEditTarget(null)}
            >
              Batal
            </button>
          </div>
        </Panel>
      )}

      {/* Formulir publish */}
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
                onChange={(e) => setPublishText(e.target.value)}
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
                  onChange={(e) => setPublishImageUrl(e.target.value)}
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
                  onChange={(e) => setPublishLinkUrl(e.target.value)}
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

      {/* ------------------------------------------------------------------
          Scrapping Instagram & Threads (panel terpisah, lihat
          `SocialScrapePanel.tsx`)
      ------------------------------------------------------------------ */}
      <SocialScrapePanel />

      {/* Scraping halaman publik */}
      <Panel
        title="Scraping Halaman Publik"
        description="Mengambil metadata & tautan post dari halaman publik tanpa login (Chromium headless)."
      >
        <div className="flex flex-col gap-2 md:flex-row">
          <input
            className={inputClass}
            placeholder="https://www.threads.net/@sanata.construction"
            value={scrapeUrl}
            onChange={(e) => setScrapeUrl(e.target.value)}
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

      {/* Daftar post */}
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
                onChange={(e) => setPostSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void reloadPosts();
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
              description="Sinkronkan akun untuk menarik post terbaru dari platform."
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus akun media sosial?"
        description={
          deleteTarget
            ? `Akun @${deleteTarget.username} akan dihapus beserta post yang tersimpan. Tindakan ini tidak bisa dibatalkan.`
            : undefined
        }
        pending={pending === `delete:${deleteTarget?.id}`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/** Kartu statistik ringkas. */
function StatCard({
  label,
  value,
  tone = "neutral",
  small = false,
}: {
  label: string;
  value: number | string;
  tone?: "neutral" | "success";
  small?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 px-4 py-3.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-charcoal-500">{label}</p>
      <p
        className={`mt-1 font-display font-semibold ${
          small ? "text-sm" : "text-2xl"
        } ${tone === "success" ? "text-emerald-300" : "text-charcoal-50"}`}
      >
        {value}
      </p>
    </div>
  );
}

/** Tombol ikon untuk aksi pada baris tabel. */
function IconAction({
  label,
  icon: Icon,
  onClick,
  busy = false,
  tone = "default",
}: {
  label: string;
  icon: typeof Trash2;
  onClick: () => void;
  busy?: boolean;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={busy}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:opacity-50 ${
        tone === "danger"
          ? "border-red-400/25 bg-red-500/10 text-red-300 hover:bg-red-500/20"
          : "border-white/10 bg-charcoal-700/60 text-charcoal-300 hover:bg-charcoal-700 hover:text-charcoal-100"
      }`}
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} />}
    </button>
  );
}
