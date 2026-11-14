"use client";

/**
 * Dialog pengaturan perangkat di halaman "Perangkat Tertaut".
 *
 * Dua dialog terpisah dibuat sebagai komponen mandiri supaya file utama
 * `DevicesCenter.tsx` tidak menumpuk logika form:
 *
 * 1. `WhatsAppDeviceDialog` — ubah nama perangkat, nomor pengirim, status
 *    aktif, dan penanda pengirim utama.
 * 2. `SocialAccountDialog` — tambah atau ubah akun media sosial
 *    (Instagram / Threads / Facebook).
 *
 * Password akun media sosial tidak pernah di-prefill: nilai penuhnya hanya
 * ada di server. Kolom kosong berarti "jangan diubah".
 */

import { useEffect, useState, useTransition } from "react";
import { Loader2, LogIn, LogOut, Save, X } from "lucide-react";
import { inputClass, selectClass } from "@/components/admin/ui";
import {
  createSocialAccountAction,
  loginSocialAccountAction,
  logoutSocialAccountAction,
  updateSocialAccountAction,
  updateWhatsappDeviceAction,
} from "./actions";
import type { BroadcastConnection } from "@/lib/adminResources";
import type { SocialAccount, SocialPlatform } from "@/lib/socialResources";

/** Platform yang didukung modul media sosial opensource. */
const SOCIAL_PLATFORMS: Array<{ value: SocialPlatform; label: string }> = [
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "THREADS", label: "Threads" },
  { value: "FACEBOOK", label: "Facebook" },
];

/** Kerangka umum dialog: latar gelap, isi bisa digulir, tombol tutup. */
function DialogShell({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#020617]/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[1.9rem] border border-white/10 bg-[#081421]/95 p-6 shadow-[0_40px_120px_rgba(0,0,0,0.45)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white">{title}</h2>
            {description && (
              <p className="mt-1 text-sm text-charcoal-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-charcoal-400 transition hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Pesan hasil aksi (sukses/gagal) dengan tampilan yang seragam. */
function ActionNotice({
  tone,
  message,
}: {
  tone: "success" | "error";
  message: string;
}) {
  return (
    <p
      className={`rounded-2xl border px-4 py-3 text-sm ${
        tone === "success"
          ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
          : "border-red-400/20 bg-red-500/10 text-red-200"
      }`}
    >
      {message}
    </p>
  );
}

/**
 * Dialog ubah perangkat WhatsApp.
 *
 * Field teknis (provider, mode, config JSON) sengaja tidak ditampilkan —
 * halaman ini ditujukan untuk admin operasional, bukan auditor konfigurasi.
 */
export function WhatsAppDeviceDialog({
  connection,
  onClose,
  onSaved,
}: {
  connection: BroadcastConnection;
  onClose: () => void;
  onSaved: (message?: string) => void;
}) {
  const [label, setLabel] = useState(connection.label);
  const [senderIdentity, setSenderIdentity] = useState(
    connection.senderIdentity ?? ""
  );
  const [isEnabled, setIsEnabled] = useState(connection.isEnabled);
  const [isPrimary, setIsPrimary] = useState(connection.isPrimary);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit() {
    if (label.trim().length < 2) {
      setNotice({ tone: "error", message: "Nama perangkat minimal 2 karakter." });
      return;
    }

    setNotice(null);
    startTransition(async () => {
      const result = await updateWhatsappDeviceAction(connection.id, {
        label: label.trim(),
        senderIdentity: senderIdentity.trim() || null,
        isEnabled,
        isPrimary,
      });

      if (!result.ok) {
        setNotice({
          tone: "error",
          message: result.message ?? "Gagal menyimpan perangkat.",
        });
        return;
      }

      setNotice({ tone: "success", message: result.message ?? "Tersimpan." });
      onSaved(result.message ?? "Perangkat WhatsApp diperbarui.");
    });
  }

  return (
    <DialogShell
      title="Ubah Perangkat WhatsApp"
      description="Nama perangkat muncul di daftar pengirim pesan."
      onClose={onClose}
    >
      <div className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="device-label"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Nama Perangkat
          </label>
          <input
            id="device-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            className={inputClass}
            maxLength={120}
          />
        </div>

        <div>
          <label
            htmlFor="device-sender"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Nomor Pengirim
          </label>
          <input
            id="device-sender"
            value={senderIdentity}
            onChange={(event) => setSenderIdentity(event.target.value)}
            inputMode="numeric"
            placeholder="6281234567890"
            className={inputClass}
            maxLength={120}
          />
          <p className="mt-1 text-[11px] text-charcoal-500">
            Kosongkan bila nomor tidak diubah atau tidak ingin ditampilkan.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-charcoal-300">
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(event) => setIsEnabled(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 accent-desert-400"
          />
          Aktifkan perangkat ini
        </label>

        <label className="flex items-center gap-2.5 text-sm text-charcoal-300">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(event) => setIsPrimary(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 accent-desert-400"
          />
          Jadikan pengirim WhatsApp utama
        </label>

        {notice && <ActionNotice tone={notice.tone} message={notice.message} />}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={pending}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
          >
            {pending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Save size={14} />
            )}
            Simpan
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-charcoal-400 transition hover:text-white"
          >
            <X size={13} />
            Batal
          </button>
        </div>
      </div>
    </DialogShell>
  );
}

/**
 * Dialog tambah / ubah akun media sosial.
 *
 * `account` bernilai `null` berarti mode tambah. Saat menambah, `platform`
 * dan `username` wajib diisi; saat mengubah, keduanya tidak bisa diubah
 * karena menjadi identitas unik akun di server.
 */
export function SocialAccountDialog({
  account,
  onClose,
  onSaved,
}: {
  account: SocialAccount | null;
  onClose: () => void;
  onSaved: (message?: string) => void;
}) {
  const isEdit = account !== null;

  const [platform, setPlatform] = useState<SocialPlatform>(
    account?.platform ?? "INSTAGRAM"
  );
  const [username, setUsername] = useState(account?.username ?? "");
  const [password, setPassword] = useState("");
  // Catatan internal di-prefill dari akun yang sedang diedit supaya admin
  // tidak perlu mengetiknya ulang setiap kali membuka dialog ubah.
  const [label, setLabel] = useState(account?.label ?? "");
  const [isEnabled, setIsEnabled] = useState(account?.isEnabled ?? true);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit() {
    setNotice(null);

    if (!isEdit) {
      const handle = username.trim().replace(/^@/, "");
      if (handle.length < 2) {
        setNotice({
          tone: "error",
          message: "Username minimal 2 karakter.",
        });
        return;
      }

      if (label.trim() && label.trim().length < 2) {
        setNotice({
          tone: "error",
          message: "Catatan internal minimal 2 karakter.",
        });
        return;
      }

      startTransition(async () => {
        const result = await createSocialAccountAction({
          platform,
          username: handle,
          password: password.trim() || null,
          label: label.trim() || null,
          isEnabled,
        });

        if (!result.ok) {
          setNotice({
            tone: "error",
            message: result.message ?? "Gagal menambahkan akun.",
          });
          return;
        }

        setNotice({
          tone: "success",
          message: result.message ?? "Akun ditambahkan.",
        });
        onSaved(result.message ?? "Akun media sosial ditambahkan.");
      });
      return;
    }

    // Mode ubah: hanya kirim field yang benar-benar berubah.
    const payload: {
      label?: string | null;
      password?: string | null;
      isEnabled?: boolean;
    } = {};
    // Catatan internal selalu dikirim — termasuk string kosong — supaya admin
    // bisa mengosongkan catatan lama. Kalau tidak, catatan tidak akan pernah
    // bisa dihapus karena "kosong" indistinguishable dari "tidak diubah".
    payload.label = label.trim() || null;
    if (password.trim()) payload.password = password.trim();
    payload.isEnabled = isEnabled;

    startTransition(async () => {
      const result = await updateSocialAccountAction(account!.id, payload);

      if (!result.ok) {
        setNotice({
          tone: "error",
          message: result.message ?? "Gagal memperbarui akun.",
        });
        return;
      }

      setNotice({
        tone: "success",
        message: result.message ?? "Akun diperbarui.",
      });
      onSaved(result.message ?? "Akun media sosial diperbarui.");
    });
  }

  return (
    <DialogShell
      title={isEdit ? "Ubah Akun Media Sosial" : "Tambah Akun Media Sosial"}
      description={
        isEdit
          ? "Password tidak pernah ditampilkan. Kosongkan bila tidak diubah."
          : "Simpan akun Instagram, Threads, atau Facebook Sanata."
      }
      onClose={onClose}
    >
      <div className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="social-platform"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Platform
          </label>
          <select
            id="social-platform"
            value={platform}
            disabled={isEdit}
            onChange={(event) => setPlatform(event.target.value as SocialPlatform)}
            className={selectClass}
          >
            {SOCIAL_PLATFORMS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="social-username"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Username
          </label>
          <input
            id="social-username"
            value={username}
            disabled={isEdit}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="sanata.construction"
            className={inputClass}
            maxLength={120}
          />
        </div>

        <div>
          <label
            htmlFor="social-password"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Password {isEdit && <span className="text-charcoal-500">(opsional)</span>}
          </label>
          <input
            id="social-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            placeholder={isEdit ? "Kosongkan bila tidak diubah" : "••••••••"}
            className={inputClass}
            maxLength={200}
          />
        </div>

        <div>
          <label
            htmlFor="social-label"
            className="mb-1.5 block text-xs text-charcoal-300"
          >
            Catatan Internal
          </label>
          <input
            id="social-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Contoh: akun kampanye Konstruksi"
            className={inputClass}
            maxLength={120}
          />
        </div>

        <label className="flex items-center gap-2.5 text-sm text-charcoal-300">
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(event) => setIsEnabled(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 accent-desert-400"
          />
          Aktifkan akun ini
        </label>

        {notice && <ActionNotice tone={notice.tone} message={notice.message} />}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={pending}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
          >
            {pending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Save size={14} />
            )}
            Simpan
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-charcoal-400 transition hover:text-white"
          >
            <X size={13} />
            Batal
          </button>
        </div>
      </div>
    </DialogShell>
  );
}

/**
 * Baris aksi untuk akun media sosial: login / logout sesi.
 *
 * Dipisah dari dialog supaya panel daftar tetap ringkas — status sesi
 * berubah setelah aksi, jadi daftar perlu dimuat ulang.
 */
export function SocialSessionActions({
  account,
  onDone,
}: {
  account: SocialAccount;
  onDone: (message?: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const isConnected = account.sessionStatus === "CONNECTED";

  function run(action: "login" | "logout") {
    startTransition(async () => {
      const result =
        action === "login"
          ? await loginSocialAccountAction(account.id)
          : await logoutSocialAccountAction(account.id);
      if (!result.ok) return;
      onDone(
        action === "login"
          ? `Sesi @${account.username} dibuka.`
          : `Sesi @${account.username} ditutup.`
      );
    });
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(isConnected ? "logout" : "login")}
      title={isConnected ? "Keluar dari sesi" : "Masuk ke akun"}
      aria-label={isConnected ? `Keluar dari ${account.username}` : `Masuk ke ${account.username}`}
      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
    >
      {pending ? (
        <Loader2 size={15} className="animate-spin" />
      ) : isConnected ? (
        <LogOut size={15} />
      ) : (
        <LogIn size={15} />
      )}
    </button>
  );
}
