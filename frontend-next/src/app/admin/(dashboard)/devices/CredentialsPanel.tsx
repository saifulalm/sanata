"use client";

/**
 * Panel "Kredensial API".
 *
 * Kredensial adalah kategori tersendiri — bukan "perangkat" — karena isinya
 * rahasia layanan pihak ketiga, bukan koneksi yang bisa dipakai untuk menerima
 * pesan. Panel ini sengaja menampilkan hanya bentuk tersamar (`sk-****xy`):
 * nilai penuh tidak pernah dikirim ke peramban, sehingga admin pun tidak
 * bisa membocorkan lewat DevTools.
 *
 * Form memakai `onSubmit` biasa (bukan `useActionState`) supaya reset form
 * dilakukan langsung di callback sukses — bukan lewat `useEffect` yang memicu
 * render berantai.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Save,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Badge, EmptyState, Panel, inputClass } from "@/components/admin/ui";
import { getProviderMeta } from "./deviceMeta";
import {
  deleteApiCredentialAction,
  saveApiCredentialAction,
  type DeviceActionState,
} from "./actions";
import type {
  ApiCredential,
  ApiCredentialKey,
  CredentialSlotStatus,
} from "@/lib/devicesApi";

const EMPTY_FORM: DeviceActionState = { status: "idle" };

/**
 * Opsi dropdown penyedia.
 *
 * Ditulis terpisah dari metadata supaya label dropdown tidak ikut berubah
 * ketika metadata tampilan diperbarui.
 */
const PROVIDER_OPTIONS: Record<string, string> = {
  AI: "Asisten Virtual AI",
  WHATSAPP_GATEWAY: "Gateway WhatsApp",
  EMAIL: "Email / SMTP",
  META_WEBHOOK: "Callback Meta",
  TELEGRAM_WEBHOOK: "Webhook Telegram",
  OTHER: "Lainnya",
};

export function CredentialsPanel({
  credentials,
  slotStatus,
}: {
  credentials: ApiCredential[];
  slotStatus: CredentialSlotStatus[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ApiCredential | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [formState, setFormState] = useState<DeviceActionState>(EMPTY_FORM);
  const [isFormPending, startFormSave] = useTransition();
  const [isDeletePending, startDelete] = useTransition();
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  /**
   * Slot yang sudah dipegang kredensial lain.
   *
   * Slot dipakai supaya admin tahu slot mana yang masih kosong dan mana yang
   * sudah terisi — tanpa itu, memilih slot yang bentrok hanya menghasilkan
   * pesan error generik dari server.
   */
  const takenSlots = new Set(
    credentials
      .map((credential) => credential.key)
      .filter((value): value is ApiCredentialKey => Boolean(value))
  );

  /** Slot aktif saat form dibuka — untuk menandai opsi yang tak boleh dipilih. */
  const editingSlot = editing?.key as ApiCredentialKey | null;

  /** Simpan kredensial dari form, baru atau ubah. */
  const handleSaveCredential = (formData: FormData) => {
    setFormState(EMPTY_FORM);
    startFormSave(async () => {
      const result = await saveApiCredentialAction(formData);
      setFormState(result);
      if (result.status === "success") {
        setEditing(null);
        setShowSecret(false);
        router.refresh();
      }
    });
  };

  const startEdit = (credential: ApiCredential) => {
    setEditing(credential);
    setShowSecret(false);
    setFormState(EMPTY_FORM);
  };

  const handleDelete = (id: string) => {
    setDeleteNotice(null);
    startDelete(async () => {
      const result = await deleteApiCredentialAction(id);
      setDeleteNotice(result.message ?? (result.ok ? "Dihapus" : "Gagal"));
      if (result.ok) router.refresh();
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
      <div className="space-y-6">
        {/* Status slot — memberi tahu admin nilai aktif datang dari mana. */}
        <Panel
          title="Status Kredensial Aktif"
          description="Setiap rahasia aplikasi punya satu slot. Nilai di panel admin selalu diutamakan; variabel environment hanya cadangan."
        >
          <ul className="space-y-2">
            {slotStatus.map((slot) => (
              <li
                key={slot.slot}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-charcoal-900/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-charcoal-100">
                    {slot.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal-500">
                    {slot.hint}
                  </p>
                </div>
                <Badge
                  tone={
                    slot.source === "panel"
                      ? "success"
                      : slot.source === "environment"
                        ? "info"
                        : "neutral"
                  }
                >
                  {slot.source === "panel"
                    ? "Dari Panel"
                    : slot.source === "environment"
                      ? "Dari Environment"
                      : "Belum Diisi"}
                </Badge>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Kredensial Tersimpan"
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
              const meta = getProviderMeta(credential.provider);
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
                        {credential.key && (
                          <Badge tone="neutral">{credential.key}</Badge>
                        )}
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
                      {credential.notes && (
                        <p className="mt-1 truncate text-[11px] text-charcoal-500">
                          {credential.notes}
                        </p>
                      )}
                      {credential.lastUsedAt && (
                        <p className="mt-1 text-[11px] text-charcoal-500">
                          Terakhir dipakai{" "}
                          {new Date(credential.lastUsedAt).toLocaleString("id-ID")}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(credential)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-charcoal-300 transition hover:bg-white/5 hover:text-white"
                      >
                        <Pencil size={13} />
                        Ubah
                      </button>
                      <button
                        type="button"
                        disabled={isDeletePending}
                        onClick={() => handleDelete(credential.id)}
                        className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                        aria-label={`Hapus kredensial ${credential.label}`}
                        title="Hapus kredensial"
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
      </div>

      <Panel
        title={editing ? "Ubah Kredensial" : "Tambah Kredensial"}
        description={
          editing
            ? "Menyimpan akan memakai ulang nilai lama bila kolom API key dikosongkan."
            : "API key untuk layanan yang dipakai aplikasi, mis. asisten virtual AI."
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleSaveCredential(new FormData(event.currentTarget));
          }}
          className="space-y-3"
        >
          {editing && <input type="hidden" name="id" value={editing.id} />}

          {/* Slot menentukan fungsi kredensial DAN kategorinya (server
              menurunkan kategori dari slot). Kalau slot diisi, kategori
              penyedia tak perlu dipilih manual. */}
          <div>
            <label
              htmlFor="slot"
              className="mb-1.5 block text-xs text-charcoal-300"
            >
              Slot kredensial
            </label>
            <select
              id="slot"
              name="key"
              defaultValue={editingSlot ?? ""}
              className={inputClass}
              key={`slot-${editing?.id ?? "new"}`}
            >
              <option value="">Tanpa slot (kredensial bebas)</option>
              {slotStatus.map((slot) => {
                const isTaken =
                  takenSlots.has(slot.slot) && slot.slot !== editingSlot;
                return (
                  <option
                    key={slot.slot}
                    value={slot.slot}
                    disabled={isTaken}
                  >
                    {slot.label} · {slot.slot}
                    {isTaken ? " (terisi)" : ""}
                  </option>
                );
              })}
            </select>
            <p className="mt-1 text-[11px] text-charcoal-500">
              Slot mengikat kredensial ke satu fungsi aplikasi. Nilai di panel
              selalu diutamakan daripada variabel environment.
            </p>
          </div>

          <div>
            <label
              htmlFor="provider"
              className="mb-1.5 block text-xs text-charcoal-300"
            >
              Penyedia
            </label>
            <select
              id="provider"
              name="provider"
              defaultValue={editing?.provider ?? "AI"}
              className={inputClass}
              key={editing?.id ?? "new"}
            >
              {Object.entries(PROVIDER_OPTIONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-charcoal-500">
              Diabaikan server bila slot dipilih — kategori mengikuti slot.
            </p>
          </div>

          <div>
            <label
              htmlFor="label"
              className="mb-1.5 block text-xs text-charcoal-300"
            >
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
            <label
              htmlFor="secret"
              className="mb-1.5 block text-xs text-charcoal-300"
            >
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
              <label
                htmlFor="baseUrl"
                className="mb-1.5 block text-xs text-charcoal-300"
              >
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
              <label
                htmlFor="model"
                className="mb-1.5 block text-xs text-charcoal-300"
              >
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
            <label
              htmlFor="notes"
              className="mb-1.5 block text-xs text-charcoal-300"
            >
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

          {formState.status === "error" && (
            <p className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              {formState.message}
            </p>
          )}
          {formState.status === "success" && (
            <p className="flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
              {formState.message}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isFormPending}
              className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
            >
              {isFormPending ? (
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
  );
}
