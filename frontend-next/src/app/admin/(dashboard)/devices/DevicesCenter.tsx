"use client";

/**
 * Panel "Perangkat Tertaut".
 *
 * Satu tempat untuk melihat dan mengelola tiga hal yang sebelumnya tersebar:
 *
 * 1. **Kredensial API** — API key asisten virtual AI, gateway WhatsApp, dan
 *    email. Disimpan terenkripsi di server; yang tampil di sini hanya bentuk
 *    tersamar, jadi admin pun tidak bisa membaca kredensial lewat DevTools.
 * 2. **Perangkat WhatsApp** — koneksi Baileys yang ditautkan lewat QR.
 * 3. **Akun media sosial** — Instagram / Threads / Facebook.
 *
 * Form kredensial memakai `useActionState` dengan server action yang
 * direferensikan langsung (bukan closure inline) — kalau dibungkus fungsi
 * anonim, React tidak pernah mengirim request ke server.
 */

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, inputClass } from "@/components/admin/ui";
import {
  deleteApiCredentialAction,
  saveApiCredentialAction,
  type DeviceActionState,
} from "./actions";
import type { ApiCredential, ApiCredentialProvider } from "@/lib/devicesApi";
import type { BroadcastConnection } from "@/lib/adminResources";
import type { SocialAccount } from "@/lib/socialResources";
import { WhatsAppQrDialog, type WhatsAppDialogTarget } from "@/app/admin/(dashboard)/broadcasts/WhatsAppQrDialog";

const PROVIDER_META: Record<
  ApiCredentialProvider,
  { label: string; icon: typeof Bot; hint: string }
> = {
  AI: {
    label: "Asisten Virtual AI",
    icon: Bot,
    hint: "Digunakan widget asisten virtual untuk menjawab pengunjung.",
  },
  WHATSAPP_GATEWAY: {
    label: "Gateway WhatsApp",
    icon: MessageCircle,
    hint: "Kunci akses ke gateway Baileys untuk pengiriman pesan.",
  },
  EMAIL: {
    label: "Email / SMTP",
    icon: Mail,
    hint: "Kredensial pengiriman email (SMTP atau transactional mail).",
  },
  OTHER: {
    label: "Lainnya",
    icon: KeyRound,
    hint: "Integrator lain, mis. pemetaan atau analitik.",
  },
};

const EMPTY_FORM: DeviceActionState = { status: "idle" };

export function DevicesCenter({
  credentials,
  whatsappConnections,
  socialAccounts,
}: {
  credentials: ApiCredential[];
  whatsappConnections: BroadcastConnection[];
  socialAccounts: SocialAccount[];
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    saveApiCredentialAction,
    EMPTY_FORM
  );
  const [editing, setEditing] = useState<ApiCredential | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [isDeletePending, startDelete] = useTransition();
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [whatsappDialog, setWhatsappDialog] = useState<WhatsAppDialogTarget | null>(
    null
  );

  // Setelah simpan berhasil, form dikosongkan supaya admin bisa langsung
  // menambah kredensial berikutnya tanpa perlu me-reset manual.
  useEffect(() => {
    if (state.status === "success") {
      setEditing(null);
      setShowSecret(false);
      router.refresh();
    }
  }, [state, router]);

  const startEdit = (credential: ApiCredential) => {
    setEditing(credential);
    setShowSecret(false);
  };

  const handleDelete = (id: string) => {
    setDeleteNotice(null);
    startDelete(async () => {
      const result = await deleteApiCredentialAction(id);
      setDeleteNotice(result.message ?? (result.ok ? "Dihapus" : "Gagal"));
      if (result.ok) router.refresh();
    });
  };

  const whatsappCount = whatsappConnections.length;
  const socialCount = socialAccounts.length;
  const activeCredentialCount = credentials.filter((item) => item.isEnabled).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pengaturan"
        title="Perangkat Tertaut"
        description="Kelola API key, perangkat WhatsApp, dan akun media sosial dari satu tempat"
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label="Kredensial API"
          value={credentials.length}
          detail={`${activeCredentialCount} aktif`}
          icon={KeyRound}
        />
        <SummaryCard
          label="Perangkat WhatsApp"
          value={whatsappCount}
          detail={`${whatsappConnections.filter((c) => c.status === "CONNECTED").length} terhubung`}
          icon={Smartphone}
        />
        <SummaryCard
          label="Akun Media Sosial"
          value={socialCount}
          detail={`${socialAccounts.filter((a) => a.sessionStatus === "CONNECTED").length} tersambung`}
          icon={ShieldCheck}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel
          title="Kredensial API"
          description="Disimpan terenkripsi di server (AES-256-GCM). Nilai penuh tidak pernah dikirim ke peramban."
        >
          {credentials.length === 0 ? (
            <EmptyState
              title="Belum ada kredensial"
              description="Tambahkan API key asisten virtual agar widget chat di situs dapat menjawab pengunjung."
            />
          ) : (
            <ul className="space-y-3">
              {credentials.map((credential) => {
                const meta = PROVIDER_META[credential.provider];
                const Icon = meta.icon;
                return (
                  <li
                    key={credential.id}
                    className="rounded-2xl border border-white/10 bg-charcoal-900/60 p-4"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-desert-400/12 text-desert-300">
                        <Icon size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-charcoal-100">
                            {credential.label}
                          </p>
                          <Badge tone={credential.isEnabled ? "success" : "neutral"}>
                            {credential.isEnabled ? "Aktif" : "Nonaktif"}
                          </Badge>
                          <Badge tone="info">{meta.label}</Badge>
                        </div>
                        <p className="mt-1 font-mono text-xs text-charcoal-400">
                          {credential.maskedSecret ?? "—"}
                        </p>
                        {credential.baseUrl && (
                          <p className="mt-1 truncate text-[11px] text-charcoal-500">
                            {credential.baseUrl}
                            {credential.model ? ` · ${credential.model}` : ""}
                          </p>
                        )}
                        {credential.lastUsedAt && (
                          <p className="mt-1 text-[11px] text-charcoal-500">
                            Terakhir dipakai {new Date(credential.lastUsedAt).toLocaleString("id-ID")}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(credential)}
                          className="rounded-lg px-2.5 py-1.5 text-xs text-charcoal-300 transition hover:bg-white/5 hover:text-white"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          disabled={isDeletePending}
                          onClick={() => handleDelete(credential.id)}
                          className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                          aria-label={`Hapus kredensial ${credential.label}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {deleteNotice && (
            <p className="mt-3 text-xs text-charcoal-400">{deleteNotice}</p>
          )}
        </Panel>

        <Panel
          title={editing ? "Ubah Kredensial" : "Tambah Kredensial"}
          description={
            editing
              ? "Menyimpan akan memakai ulang nilai lama bila kolom API key dikosongkan."
              : metaHint()
          }
        >
          <form action={formAction} className="space-y-3">
            {editing && <input type="hidden" name="id" value={editing.id} />}

            <div>
              <label htmlFor="provider" className="mb-1.5 block text-xs text-charcoal-300">
                Penyedia
              </label>
              <select
                id="provider"
                name="provider"
                defaultValue={editing?.provider ?? "AI"}
                className={inputClass}
                key={editing?.id ?? "new"}
              >
                {Object.entries(PROVIDER_META).map(([value, meta]) => (
                  <option key={value} value={value}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="label" className="mb-1.5 block text-xs text-charcoal-300">
                Nama tampilan
              </label>
              <input
                id="label"
                name="label"
                defaultValue={editing?.label ?? ""}
                placeholder="Contoh: Asisten Virtual Utama"
                required
                minLength={2}
                className={inputClass}
                key={`label-${editing?.id ?? "new"}`}
              />
            </div>

            <div>
              <label htmlFor="secret" className="mb-1.5 block text-xs text-charcoal-300">
                API key {editing && <span className="text-charcoal-500">(opsional)</span>}
              </label>
              <div className="relative">
                <input
                  id="secret"
                  name="secret"
                  type={showSecret ? "text" : "password"}
                  defaultValue=""
                  placeholder={editing ? "Kosongkan bila tidak diubah" : "sk-..."}
                  autoComplete="off"
                  className={`${inputClass} pr-10`}
                  key={`secret-${editing?.id ?? "new"}`}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-charcoal-400 transition hover:text-white"
                  aria-label={showSecret ? "Sembunyikan API key" : "Tampilkan API key"}
                >
                  {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="baseUrl" className="mb-1.5 block text-xs text-charcoal-300">
                  Base URL
                </label>
                <input
                  id="baseUrl"
                  name="baseUrl"
                  defaultValue={editing?.baseUrl ?? ""}
                  placeholder="https://…/v1"
                  className={inputClass}
                  key={`base-${editing?.id ?? "new"}`}
                />
              </div>
              <div>
                <label htmlFor="model" className="mb-1.5 block text-xs text-charcoal-300">
                  Model
                </label>
                <input
                  id="model"
                  name="model"
                  defaultValue={editing?.model ?? ""}
                  placeholder="bluepack-coding"
                  className={inputClass}
                  key={`model-${editing?.id ?? "new"}`}
                />
              </div>
            </div>

            <div>
              <label htmlFor="notes" className="mb-1.5 block text-xs text-charcoal-300">
                Catatan
              </label>
              <textarea
                id="notes"
                name="notes"
                rows={2}
                defaultValue={editing?.notes ?? ""}
                className={inputClass}
                key={`notes-${editing?.id ?? "new"}`}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-charcoal-300">
              <input
                type="checkbox"
                name="isEnabled"
                defaultChecked={editing?.isEnabled ?? true}
                className="h-4 w-4 rounded border-white/20 accent-desert-400"
              />
              Aktifkan kredensial ini
            </label>

            {state.status === "error" && (
              <p className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                {state.message}
              </p>
            )}
            {state.status === "success" && (
              <p className="flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                {state.message}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
              >
                {pending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                Simpan
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-charcoal-400 transition hover:text-white"
                >
                  <X size={13} />
                  Batal
                </button>
              )}
            </div>
          </form>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Perangkat WhatsApp"
          description="Tautkan nomor WhatsApp bisnis lewat pemindaian QR"
        >
          {whatsappConnections.length === 0 ? (
            <EmptyState
              title="Belum ada perangkat WhatsApp"
              description="Tautkan nomor WhatsApp agar pesan pengunjung masuk ke inbox tim."
              action={
                <button
                  type="button"
                  onClick={() => setWhatsappDialog({ mode: "new" })}
                  className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25"
                >
                  <Plus size={14} />
                  Tautkan Perangkat
                </button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {whatsappConnections.map((connection) => (
                <li
                  key={connection.id}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-charcoal-900/60 p-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-desert-400/12 text-desert-300">
                    <Smartphone size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-charcoal-100">
                      {connection.label}
                    </p>
                    <p className="truncate text-[11px] text-charcoal-500">
                      {connection.accountKey}
                      {connection.senderIdentity ? ` · ${connection.senderIdentity}` : ""}
                    </p>
                  </div>
                  <Badge tone={connection.status === "CONNECTED" ? "success" : "warning"}>
                    {connection.status === "CONNECTED" ? "Terhubung" : "Belum terhubung"}
                  </Badge>
                  <button
                    type="button"
                    onClick={() =>
                      setWhatsappDialog({ mode: "existing", connection })
                    }
                    className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white"
                    aria-label={`Kelola perangkat ${connection.label}`}
                  >
                    <RefreshCw size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Akun Media Sosial"
          description="Instagram, Threads, dan Facebook yang terhubung lewat login sesi"
        >
          {socialAccounts.length === 0 ? (
            <EmptyState
              title="Belum ada akun"
              description="Tambahkan akun media sosial di menu Media Sosial untuk mulai publishes."
            />
          ) : (
            <ul className="space-y-3">
              {socialAccounts.map((account) => (
                <li
                  key={account.id}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-charcoal-900/60 p-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-desert-400/12 text-desert-300">
                    <ShieldCheck size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-charcoal-100">
                      {account.displayName || account.username}
                    </p>
                    <p className="truncate text-[11px] text-charcoal-500">
                      {account.platform} · @{account.username}
                    </p>
                  </div>
                  <Badge
                    tone={account.sessionStatus === "CONNECTED" ? "success" : "neutral"}
                  >
                    {account.sessionStatus === "CONNECTED" ? "Tersambung" : account.sessionStatus}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {whatsappDialog && (
        <WhatsAppQrDialog
          target={whatsappDialog}
          onClose={() => {
            setWhatsappDialog(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/**
 * Petunjuk singkat untuk form tambah kredensial.
 *
 * Tidak menerima provider karena form tambah selalu buat kredensial baru —
 * deskripsi per-penyedia tersedia lewat tabel daftar di sebelah.
 */
function metaHint(): string {
  return "API key untuk layanan yang dipakai aplikasi, mis. asisten virtual AI.";
}

function SummaryCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: number;
  detail: string;
  icon: typeof Bot;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-desert-400/12 text-desert-300">
          <Icon size={18} />
        </span>
        <div>
          <p className="text-2xl font-semibold text-charcoal-100">{value}</p>
          <p className="text-xs text-charcoal-400">{label}</p>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-charcoal-500">{detail}</p>
    </div>
  );
}
