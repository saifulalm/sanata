"use client";

/**
 * Panel registry akun terpadu.
 *
 * Menampilkan satu daftar akun yang menyatukan akun media sosial, akun
 * Growth Engine, dan koneksi broadcast. Kolom status menampilkan kondisi
 * gabungan yang dihitung di server — termasuk `DEGRADED`, kondisi yang
 * selama ini tak terlihat.
 *
 * Tabel memakai `ResponsiveTable` supaya di layar sempit (375px) tiap baris
 * berubah menjadi kartu — bukan tabel yang dipaksa scroll horizontal.
 */

import { useState, useTransition } from "react";
import { Plus, RefreshCw, Trash2, Users } from "lucide-react";
import { Badge, EmptyState, Panel, btn, inputClass, selectClass } from "@/components/admin/ui";
import { ResponsiveTable } from "@/components/admin/ResponsiveTable";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  createChannelAccount,
  deleteChannelAccount,
  getChannelAccounts,
} from "@/lib/accountRegistryClient";
import {
  CAPABILITY_LABELS,
  CHANNEL_PLATFORM_LABELS,
  CHANNEL_STATUS_LABELS,
  channelStatusTone,
  type ChannelAccount,
  type ChannelCapabilities,
  type ChannelPlatform,
} from "@/lib/accountRegistryResources";

/** Props komponen. */
interface ChannelAccountPanelProps {
  initialAccounts: ChannelAccount[];
  /** Dipanggil setiap kali daftar berubah agar statistik induk ikut sinkron. */
  onChanged?: () => void;
}

/** Daftar platform yang boleh dipilih saat menambah akun manual. */
const PLATFORM_OPTIONS = (
  Object.keys(CHANNEL_PLATFORM_LABELS) as ChannelPlatform[]
).map((value) => ({ value, label: CHANNEL_PLATFORM_LABELS[value] }));

/**
 * Menyusun label kapabilitas yang menyala.
 *
 * Hanya kapabilitas yang aktif yang ditampilkan — kapabilitas yang mati
 * tak perlu menambah kebisingan visual.
 */
function aktifkanLabel(capabilities: ChannelCapabilities): string {
  const aktif = (Object.keys(CAPABILITY_LABELS) as Array<keyof ChannelCapabilities>)
    .filter((key) => capabilities[key])
    .map((key) => CAPABILITY_LABELS[key]);
  return aktif.length > 0 ? aktif.join(" · ") : "Tidak ada";
}

export function ChannelAccountPanel({
  initialAccounts,
  onChanged,
}: ChannelAccountPanelProps) {
  const [accounts, setAccounts] = useState<ChannelAccount[]>(initialAccounts);
  const [deleteTarget, setDeleteTarget] = useState<ChannelAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();

  // Keadaan formulir tambah akun manual.
  const [isFormOpen, setFormOpen] = useState(false);
  const [platform, setPlatform] = useState<ChannelPlatform>("INSTAGRAM");
  const [username, setUsername] = useState("");
  const [label, setLabel] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  // Data awal bisa berubah lewat muat ulang halaman induk.
  //
  // Penyesuaian dilakukan saat render (pola "adjust state saat prop berubah"
  // dari dokumentasi React), bukan di dalam efek — menulis state di efek
  // memicu render berantai.
  const [lastInitialAccounts, setLastInitialAccounts] =
    useState<ChannelAccount[]>(initialAccounts);
  if (lastInitialAccounts !== initialAccounts) {
    setLastInitialAccounts(initialAccounts);
    setAccounts(initialAccounts);
  }

  /** Memuat ulang daftar registry dari server. */
  const muatUlang = () => {
    startRefresh(async () => {
      try {
        setAccounts(await getChannelAccounts());
        setError(null);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat registry akun."));
      }
    });
  };

  /** Menghapus baris registry. */
  const hapus = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    startTransition(async () => {
      try {
        await deleteChannelAccount(target.id);
        setAccounts((prev) => prev.filter((item) => item.id !== target.id));
        onChanged?.();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menghapus akun registry."));
      }
    });
  };

  /** Menutup formulir dan mengembalikan isian ke keadaan awal. */
  const tutupForm = () => {
    setFormOpen(false);
    setUsername("");
    setLabel("");
    setFormError(null);
  };

  /**
   * Menyimpan akun registry baru.
   *
   * Username dicek kosong di sisi klien supaya error pernah sampai ke
   * server tak perlu; validasi tetap dilakukan ulang di backend.
   */
  const simpanAkun = () => {
    const nama = username.trim();
    if (!nama) {
      setFormError("Username wajib diisi.");
      return;
    }
    startSaving(async () => {
      try {
        const dibuat = await createChannelAccount({
          platform,
          username: nama,
          label: label.trim() ? label.trim() : null,
        });
        setAccounts((prev) => [...prev, dibuat]);
        setFormError(null);
        tutupForm();
        onChanged?.();
      } catch (err) {
        setFormError(formatAdminError(err, "Gagal menambah akun registry."));
      }
    });
  };

  return (
    <Panel
      title="Registry Akun Terpadu"
      description="Satu identitas untuk akun media sosial, akun Growth Engine, dan koneksi broadcast. Status dihitung ulang dari kondisi masing-masing tautan."
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className={btn("primary", "sm")}
          >
            <Plus size={13} />
            Tambah akun
          </button>
          <button
            type="button"
            onClick={muatUlang}
            disabled={isRefreshing}
            className={btn("secondary", "sm")}
          >
            <RefreshCw size={13} className={isRefreshing ? "animate-spin" : undefined} />
            {isRefreshing ? "Memuat…" : "Muat ulang"}
          </button>
        </div>
      }
      padded={false}
    >
      {error && (
        <p className="px-4 pt-4 text-xs text-rose-200">{error}</p>
      )}

      <div className="p-4">
        <ResponsiveTable
          ariaLabel="Daftar registry akun terpadu"
          rows={accounts}
          rowKey={(account) => account.id}
          emptyState={
            <EmptyState
              icon={<Users size={22} />}
              title="Belum ada akun di registry"
              description="Jalankan backfill atau tambahkan akun manual untuk memulai."
            />
          }
          columns={[
            {
              key: "platform",
              header: "Platform",
              primary: true,
              render: (account) => (
                <span className="font-medium text-charcoal-100">
                  {CHANNEL_PLATFORM_LABELS[account.platform] ?? account.platform}
                </span>
              ),
            },
            {
              key: "username",
              header: "Username",
              mobileLabel: "Username",
              render: (account) => (
                <span className="text-charcoal-200">
                  {account.username}
                  {account.displayName && (
                    <span className="block text-xs text-charcoal-400">
                      {account.displayName}
                    </span>
                  )}
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              mobileLabel: "Status",
              render: (account) => (
                <Badge tone={channelStatusTone(account.status)}>
                  {CHANNEL_STATUS_LABELS[account.status] ?? account.status}
                </Badge>
              ),
            },
            {
              key: "capabilities",
              header: "Kapabilitas",
              mobileLabel: "Kapabilitas",
              render: (account) => (
                <span className="text-xs text-charcoal-300">
                  {aktifkanLabel(account.capabilities)}
                </span>
              ),
            },
            {
              key: "origin",
              header: "Asal",
              mobileLabel: "Asal",
              render: (account) => (
                <span className="text-xs text-charcoal-400">{account.origin}</span>
              ),
            },
            {
              key: "actions",
              header: "Aksi",
              mobileLabel: "Aksi",
              mobileFullWidth: true,
              render: (account) => (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(account)}
                  className={btn("ghost", "sm")}
                  aria-label={`Hapus akun ${account.username}`}
                >
                  <Trash2 size={13} />
                </button>
              ),
            },
          ]}
        />
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus akun dari registry?"
        description={
          deleteTarget
            ? `Akun "${deleteTarget.username}" akan dihapus dari registry. Data akun di modul aslinya tetap utuh.`
            : ""
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={hapus}
        pending={isPending}
        confirmLabel="Hapus"
      />

      {isFormOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tambah-akun-judul"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#020617]/70 p-4 backdrop-blur-md"
          onClick={tutupForm}
        >
          <div
            className="w-full max-w-md rounded-[1.75rem] border border-white/10 bg-[#081421]/92 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.38)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="tambah-akun-judul"
              className="text-lg font-semibold text-white"
            >
              Tambah akun registry
            </h2>
            <p className="mt-1 text-sm text-charcoal-400">
              Akun manual belum punya tautan ke modul asal — statusnya akan
              dihitung ulang setelah tautan dipasang.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="tambah-akun-platform"
                  className="mb-1.5 block text-xs font-medium text-charcoal-400"
                >
                  Platform
                </label>
                <select
                  id="tambah-akun-platform"
                  className={selectClass}
                  value={platform}
                  onChange={(e) =>
                    setPlatform(e.target.value as ChannelPlatform)
                  }
                >
                  {PLATFORM_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="tambah-akun-username"
                  className="mb-1.5 block text-xs font-medium text-charcoal-400"
                >
                  Username
                </label>
                <input
                  id="tambah-akun-username"
                  className={inputClass}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="mis. sanata.insta"
                  autoFocus
                />
              </div>

              <div>
                <label
                  htmlFor="tambah-akun-label"
                  className="mb-1.5 block text-xs font-medium text-charcoal-400"
                >
                  Label (opsional)
                </label>
                <input
                  id="tambah-akun-label"
                  className={inputClass}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="mis. Akun utama perusahaan"
                />
              </div>

              {formError && (
                <p className="text-xs text-rose-300">{formError}</p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={tutupForm}
                className={btn("secondary", "sm")}
                disabled={isSaving}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={simpanAkun}
                className={btn("primary", "sm")}
                disabled={isSaving}
              >
                {isSaving ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}
