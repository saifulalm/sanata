"use client";

/**
 * Panel "Buat Kampanye" (composer).
 *
 * Dulu form ini berada di sisi kiri halaman yang sama dengan antrean, jadi
 * admin harus menggulir melewati puluhan kartu akun dulu sebelum bisa menulis
 * pesan. Sekarang jadi tab tersendiri dengan urutan langkah yang jelas:
 *
 * 1. Kanal → 2. Pengirim → 3. Audiens → 4. Pesan → 5. Kirim.
 *
 * Panel "Template" hanya muncul untuk WhatsApp, dan memilih template langsung
 * mengisi isi pesan supaya admin tetap bisa menyunting sebelum menyimpan.
 */

import { useMemo, useState, useTransition } from "react";
import { FileText, Image as ImageIcon, Info, Save, Send } from "lucide-react";
import {
  AUDIENCE_LABELS,
  CHANNEL_ICONS,
  CHANNEL_LABELS,
  CHANNEL_ORDER,
  PROVIDER_LABELS,
} from "./broadcastMeta";
import {
  createBroadcastCampaignAction,
  type BroadcastActionState,
} from "./actions";
import type {
  BroadcastCampaignRow,
  BroadcastChannel,
  BroadcastConnection,
  WhatsappTemplate,
} from "@/lib/adminResources";

const initialState: BroadcastActionState = { status: "idle" };

/** Kanal yang butuh media (gambar) — Instagram opensource hanya bisa foto. */
function requiresMedia(channel: BroadcastChannel) {
  return channel === "INSTAGRAM";
}

export function CampaignComposerPanel({
  connections,
  templates,
  onNotice,
  onCreated,
}: {
  connections: BroadcastConnection[];
  templates: WhatsappTemplate[];
  onNotice: (message: string) => void;
  onCreated: (campaign: BroadcastCampaignRow | null) => void;
}) {
  const [channel, setChannel] = useState<BroadcastChannel>("WHATSAPP");
  const [templateId, setTemplateId] = useState("");
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [audienceType, setAudienceType] = useState("CONSENTED_ONLY");
  const [tags, setTags] = useState("");
  const [title, setTitle] = useState("");
  const [state, setState] = useState<BroadcastActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  const activeTemplates = useMemo(
    () => templates.filter((template) => template.isActive),
    [templates],
  );

  const channelConnections = useMemo(
    () =>
      connections.filter(
        (connection) =>
          connection.channel === channel && connection.isEnabled && connection.status === "CONNECTED",
      ),
    [connections, channel],
  );

  const selectedTemplate = useMemo(
    () => activeTemplates.find((template) => template.id === templateId) ?? null,
    [activeTemplates, templateId],
  );

  /** Simpan draft kampanye. */
  const handleSave = (formData: FormData) => {
    startTransition(async () => {
      const result = await createBroadcastCampaignAction(initialState, formData);
      setState(result);
      if (result.status === "success") {
        setTitle("");
        setMessage("");
        setSubject("");
        setMediaUrl("");
        setTags("");
        onCreated(null);
        onNotice("Draft kampanye disimpan.");
      }
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleSave(new FormData(event.currentTarget));
        }}
        className="space-y-5"
      >
        {/*
         * Kanal dipilih lewat tombol (state React), bukan input biasa — jadi
         * `FormData` tak pernah ikut membawa `channel` dan backend menolak
         * request dengan "Invalid enum value". Hidden input ini yang
         * meneruskan kanal terpilih ke server action.
         */}
        <input type="hidden" name="channel" value={channel} />
        {/* Langkah 1 — Kanal */}
        <section className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-charcoal-500">
            Langkah 1 — Kanal
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {CHANNEL_ORDER.map((item) => {
              const Icon = CHANNEL_ICONS[item];
              const isActive = item === channel;
              const count = connections.filter(
                (connection) => connection.channel === item && connection.isEnabled,
              ).length;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setChannel(item);
                    setConnectionId("");
                    // Template hanya relevan untuk WhatsApp.
                    if (item !== "WHATSAPP") setTemplateId("");
                  }}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border px-3 py-2.5 text-left transition ${
                    isActive
                      ? "border-desert-400/30 bg-desert-400/10"
                      : "border-white/10 bg-white/[0.03] hover:border-white/20"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      isActive
                        ? "bg-desert-400/20 text-desert-200"
                        : "bg-charcoal-700/60 text-charcoal-300"
                    }`}
                  >
                    <Icon size={14} />
                  </span>
                  <span className="text-xs font-medium text-charcoal-100">
                    {CHANNEL_LABELS[item]}
                  </span>
                  <span className="text-[10px] text-charcoal-500">
                    {count} akun aktif
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Langkah 2 — Pengirim & Audiens */}
        <section className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-charcoal-500">
            Langkah 2 — Pengirim & Audiens
          </p>

          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs text-charcoal-400">
                Akun pengirim
              </span>
              <select
                name="connectionId"
                value={connectionId}
                onChange={(event) => setConnectionId(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
              >
                <option value="">Auto-route (pakai priority & bobot)</option>
                {channelConnections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.label} — {PROVIDER_LABELS[connection.provider]}
                  </option>
                ))}
              </select>
              {channelConnections.length === 0 && (
                <p className="mt-1.5 text-[11px] text-amber-300/80">
                  Belum ada akun {CHANNEL_LABELS[channel]} yang terhubung. Pilih
                  kanal lain atau tautkan akun dulu.
                </p>
              )}
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs text-charcoal-400">Audiens</span>
              <select
                name="audienceType"
                value={audienceType}
                onChange={(event) => setAudienceType(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
              >
                {Object.entries(AUDIENCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-charcoal-500">
                Hanya kontak yang menyetujui agar bisa dikirimi pesan.
              </p>
            </label>
          </div>

          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs text-charcoal-400">
              Filter tag
            </span>
            <input
              name="tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="contoh: inquiry, vip, lead"
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
            />
          </label>
        </section>

        {/* Langkah 3 — Pesan */}
        <section className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-charcoal-500">
            Langkah 3 — Pesan
          </p>

          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs text-charcoal-400">
                Judul/internal
              </span>
              <input
                name="title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                minLength={3}
                placeholder="mis. Promo proyek Q4"
                className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
              />
            </label>

            {channel === "EMAIL" && (
              <label className="block">
                <span className="mb-1.5 block text-xs text-charcoal-400">
                  Subjek email
                </span>
                <input
                  name="subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="Subjek email"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
                />
              </label>
            )}
          </div>

          {channel === "WHATSAPP" && activeTemplates.length > 0 && (
            <label className="mt-3 block">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs text-charcoal-400">
                <FileText size={13} />
                Template pesan
              </span>
              <select
                name="templateId"
                value={templateId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setTemplateId(nextId);
                  const next = activeTemplates.find((item) => item.id === nextId);
                  // Memilih template mengisi isi pesan supaya admin tetap
                  // bisa menyunting sebelum menyimpan draft.
                  if (next) setMessage(next.content);
                }}
                className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
              >
                <option value="">Tanpa template (tulis manual)</option>
                {activeTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                    {template.category ? ` (${template.category})` : ""}
                  </option>
                ))}
              </select>
              {selectedTemplate && (
                <p className="mt-1.5 text-[11px] text-charcoal-500">
                  Variabel:{" "}
                  {selectedTemplate.variables.join(", ") || "tidak ada"}
                </p>
              )}
            </label>
          )}

          <label className="mt-3 block">
            <span className="mb-1.5 block text-xs text-charcoal-400">Isi pesan</span>
            <textarea
              name="message"
              rows={7}
              required
              minLength={5}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Tulis pesan, atau pilih template di atas."
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
            />
          </label>

          <label className="mt-3 block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs text-charcoal-400">
              <ImageIcon size={13} />
              URL gambar lampiran
            </span>
            <input
              name="mediaUrl"
              type="url"
              value={mediaUrl}
              onChange={(event) => setMediaUrl(event.target.value)}
              placeholder="https://…/foto.jpg"
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-charcoal-500">
              {requiresMedia(channel)
                ? "WAJIB untuk Instagram — modul opensource hanya bisa mengunggah foto."
                : "Opsional. WhatsApp mengirim gambar sebagai lampiran, Threads menempelkannya ke post."}
            </p>
          </label>
        </section>

        {state.status !== "idle" && state.message && (
          <p
            className={`rounded-xl border px-4 py-3 text-sm ${
              state.status === "success"
                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                : "border-red-400/25 bg-red-500/10 text-red-200"
            }`}
          >
            {state.message}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
          >
            <Save size={14} />
            {isPending ? "Menyimpan..." : "Simpan draft"}
          </button>
          <p className="inline-flex items-center gap-1.5 text-[11px] text-charcoal-500">
            <Info size={12} />
            Draft tersimpan di antrean. Tekan {"Kirim"} pada item antrean untuk
            benar-benar mengirim.
          </p>
        </div>
      </form>

      {/* Ringkasan konfigurasi — selalu terlihat agar admin tidak lupa. */}
      <aside className="h-fit space-y-3 rounded-2xl border border-white/10 bg-charcoal-900/50 p-4 xl:sticky xl:top-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-charcoal-400">
          Ringkasan
        </p>
        <dl className="space-y-2.5 text-xs">
          <div>
            <dt className="text-charcoal-500">Kanal</dt>
            <dd className="mt-0.5 font-medium text-charcoal-100">
              {CHANNEL_LABELS[channel]}
            </dd>
          </div>
          <div>
            <dt className="text-charcoal-500">Pengirim</dt>
            <dd className="mt-0.5 font-medium text-charcoal-100">
              {connectionId
                ? (connections.find((item) => item.id === connectionId)?.label ??
                  "—")
                : "Auto-route"}
            </dd>
          </div>
          <div>
            <dt className="text-charcoal-500">Audiens</dt>
            <dd className="mt-0.5 font-medium text-charcoal-100">
              {AUDIENCE_LABELS[audienceType]}
              {tags ? ` · ${tags}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-charcoal-500">Panjang pesan</dt>
            <dd className="mt-0.5 font-medium text-charcoal-100">
              {message.length} karakter
            </dd>
          </div>
          <div>
            <dt className="text-charcoal-500">Media</dt>
            <dd className="mt-0.5 font-medium text-charcoal-100">
              {mediaUrl ? "Ada lampiran gambar" : "Tanpa lampiran"}
            </dd>
          </div>
        </dl>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-charcoal-400">
          <p className="flex items-center gap-1.5 font-medium text-charcoal-200">
            <Send size={12} />
            Pengiriman bertahap
          </p>
          <p className="mt-1">
            Sistem mengirim per batch dengan jeda antar akun, lalu otomatis
            memakai akun lain bila satu akun gagal. Detail penerima per
            kampanye bisa dilihat di tab Antrean.
          </p>
        </div>
      </aside>
    </div>
  );
}
