"use client";

/**
 * Panel "Akun Media Sosial".
 *
 * Kategori ini berbeda dari perangkat WhatsApp: yang di sini adalah **profil**
 * di platform pihak ketiga (Instagram / Threads / Facebook) yang dipakai untuk
 * mempublikasi konten. Akun diikat lewat login sesi, bukan lewat QR.
 *
 * Karena platform-nya berbeda-beda, daftarnya dikelompokkan per platform
 * supaya admin langsung tahu akun mana milik Instagram, mana milik Threads.
 * Di dalam tiap kelompok, status sesi menentukan tindakan yang tersedia:
 * akun yang tersambung offer "Keluar", akun yang terputus offer "Masuk".
 */

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge, EmptyState, Panel } from "@/components/admin/ui";
import {
  deleteSocialAccountAction,
  loginSocialAccountAction,
  logoutSocialAccountAction,
  syncSocialAccountAction,
} from "./actions";
import { SocialAccountDialog } from "./DeviceDialogs";
import {
  SOCIAL_PLATFORM_META,
  SOCIAL_PLATFORM_ORDER,
} from "./deviceMeta";
import type { SocialAccount, SocialPlatform } from "@/lib/socialResources";

export function SocialAccountsPanel({
  accounts,
  onDelete,
}: {
  accounts: SocialAccount[];
  /** Hapus akun — dialog konfirmasi dipegang halaman induk. */
  onDelete: (account: SocialAccount) => void;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<SocialAccount | "new" | undefined>(
    undefined
  );
  const [isPending, startPending] = useTransition();
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  /**
   * Kelompokkan akun per platform.
   *
   * `SOCIAL_PLATFORM_ORDER` dipakai sebagai urutan tampilan supaya daftar
   * tidak berubah-ubah posisi saat admin menambah akun baru.
   */
  const grouped = useMemo(() => {
    const map = new Map<SocialPlatform, SocialAccount[]>();
    for (const platform of SOCIAL_PLATFORM_ORDER) {
      map.set(platform, []);
    }
    for (const account of accounts) {
      const bucket = map.get(account.platform);
      if (bucket) bucket.push(account);
      else map.set(account.platform, [account]);
    }
    return [...map.entries()].filter(([, list]) => list.length > 0);
  }, [accounts]);

  /** Jalankan aksi sesi (masuk / keluar) lalu muat ulang daftar. */
  const runSessionAction = (
    account: SocialAccount,
    action: "login" | "logout"
  ) => {
    setNotice(null);
    startPending(async () => {
      const result =
        action === "login"
          ? await loginSocialAccountAction(account.id)
          : await logoutSocialAccountAction(account.id);
      setNotice({
        tone: result.ok ? "success" : "error",
        message:
          result.message ??
          (action === "login"
            ? "Login selesai."
            : "Sesi media sosial ditutup."),
      });
      if (result.ok) router.refresh();
    });
  };

  /** Tarik post terbaru dari platform. */
  const handleSync = (account: SocialAccount) => {
    setNotice(null);
    startPending(async () => {
      const result = await syncSocialAccountAction(account.id);
      setNotice({
        tone: result.ok ? "success" : "error",
        message: result.message ?? "Sinkron selesai.",
      });
      if (result.ok) router.refresh();
    });
  };

  const refreshAfterAction = (message?: string) => {
    setDialog(undefined);
    setNotice(message ? { tone: "success", message } : null);
    router.refresh();
  };

  return (
    <Panel
      title="Akun Media Sosial"
      description="Profil Instagram, Threads, dan Facebook yang terhubung lewat login sesi untuk publikasi konten."
      actions={
        <button
          type="button"
          onClick={() => setDialog("new")}
          className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25"
        >
          <Plus size={14} />
          Tambah Akun
        </button>
      }
    >
      {notice && (
        <p
          className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            notice.tone === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {notice.message}
        </p>
      )}

      {accounts.length === 0 ? (
        <EmptyState
          title="Belum ada akun"
          description="Tambahkan akun media sosial agar konten bisa dipublikasikan otomatis."
          action={
            <button
              type="button"
              onClick={() => setDialog("new")}
              className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25"
            >
              <Plus size={14} />
              Tambah Akun
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          {grouped.map(([platform, list]) => {
            const meta = SOCIAL_PLATFORM_META[platform];
            const Icon = meta.icon;
            return (
              <section key={platform}>
                <div className="mb-2.5 flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${meta.ring}`}
                  >
                    <Icon size={14} />
                  </span>
                  <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-300">
                    {meta.label}
                  </h3>
                  <span className="text-[11px] text-charcoal-500">
                    {list.length} akun
                  </span>
                </div>

                <ul className="space-y-3">
                  {list.map((account) => {
                    const connected = account.sessionStatus === "CONNECTED";
                    const errored = account.sessionStatus === "ERROR";
                    return (
                      <li
                        key={account.id}
                        className="rounded-2xl border border-white/10 bg-charcoal-900/60 p-4"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.ring}`}
                          >
                            <Icon size={18} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-charcoal-100">
                              {account.displayName || account.username}
                            </p>
                            <p className="truncate text-[11px] text-charcoal-500">
                              @{account.username}
                              {account.postCount > 0
                                ? ` · ${account.postCount} post`
                                : ""}
                              {account.lastSyncedAt
                                ? ` · sinkron ${new Date(
                                    account.lastSyncedAt
                                  ).toLocaleDateString("id-ID")}`
                                : ""}
                            </p>
                            {account.label && (
                              <p className="mt-0.5 truncate text-[11px] text-charcoal-500">
                                {account.label}
                              </p>
                            )}
                          </div>
                          <Badge
                            tone={
                              connected
                                ? "success"
                                : errored
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {connected
                              ? "Tersambung"
                              : errored
                                ? "Gagal"
                                : "Terputus"}
                          </Badge>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleSync(account)}
                              className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
                              aria-label={`Sinkronkan akun ${account.username}`}
                              title="Sinkronkan post terbaru"
                            >
                              <RefreshCw size={15} />
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                runSessionAction(
                                  account,
                                  connected ? "logout" : "login"
                                )
                              }
                              className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
                              aria-label={
                                connected
                                  ? `Keluar dari ${account.username}`
                                  : `Masuk ke ${account.username}`
                              }
                              title={
                                connected
                                  ? "Keluar dari sesi"
                                  : "Masuk ke akun"
                              }
                            >
                              {connected ? (
                                <LogOut size={15} />
                              ) : (
                                <LogIn size={15} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDialog(account)}
                              className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white"
                              aria-label={`Ubah akun ${account.username}`}
                              title="Ubah akun"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(account)}
                              disabled={isPending}
                              className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                              aria-label={`Hapus akun ${account.username}`}
                              title="Hapus akun"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        {/* Penjelasan status sesi — admin tidak boleh menebak artinya. */}
                        <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-charcoal-400">
                          {account.statusMessage ??
                            (connected
                              ? "Sesi aktif. Akun siap dipakai untuk publikasi konten."
                              : "Belum masuk. Tekan tombol masuk untuk menjalankan proses login.")}
                        </p>
                        {!account.hasCredentials && (
                          <p className="mt-2 text-[11px] text-amber-300/80">
                            Kredensial belum tersimpan. Tambahkan password lewat
                            tombol ubah.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {dialog && (
        <SocialAccountDialog
          account={dialog === "new" ? null : dialog}
          onClose={() => setDialog(undefined)}
          onSaved={refreshAfterAction}
        />
      )}
    </Panel>
  );
}
