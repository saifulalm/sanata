"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Loader2, Send, Save, Users } from "lucide-react";
import Link from "next/link";
import {
  createMarketingCampaignAction,
  type MarketingActionState,
} from "../../actions";
import {
  MARKETING_CHANNELS,
  MARKETING_CHANNEL_KEYS,
  type MarketingChannelKey,
} from "@/lib/marketingChannels";
import type { MarketingConnection } from "@/lib/marketing";
import {
  connectionStatusLabel,
  isUsableForSending,
} from "@/lib/marketingConnections";

/**
 * Formulir pembuatan kampanye.
 *
 * Kanal menentukan field mana yang relevan: kampanye email memerlukan
 * subjek, sedangkan WhatsApp/Instagram/Telegram tidak. Formulir hanya
 * menampilkan input yang memang dipakai backend supaya tidak ada data yang
 * diam-diam terkirim ke kolom yang keliru.
 */

const AUDIENCES = [
  { value: "ALL_CONTACTS", label: "Semua kontak" },
  { value: "SUBSCRIBERS", label: "Kontak subscribed" },
  { value: "TAGGED", label: "Kontak bertag" },
  { value: "BROADCAST_LIST", label: "Daftar kontak" },
] as const;

const initialState: MarketingActionState = { status: "idle" };

export function NewCampaignForm({
  templates,
  connections,
}: {
  templates: Array<{ id: string; name: string; type: string }>;
  /** Semua koneksi akun pengirim, dikelompokkan per kanal. */
  connections: MarketingConnection[];
}) {
  const [state, formAction, pending] = useActionState(
    createMarketingCampaignAction,
    initialState
  );
  const router = useRouter();

  // Koneksi dikelompokkan per kanal supaya pilihan akun.sender
  // otomatis mengikuti kanal yang dipilih admin.
  const connectionsByChannel = connections.reduce<Record<string, MarketingConnection[]>>(
    (acc, connection) => {
      (acc[connection.channel] ??= []).push(connection);
      return acc;
    },
    {}
  );

  // Hanya koneksi yang benar-benar tersambung yang boleh dipilih sebagai
  // pengirim. Koneksi bermasalah tetap ditampilkan (agar admin tahu akunnya
  // ada) tapi tidak bisa dipilih supaya kampanye tidak gagal saat dikirim.
  const usableConnections = connections.filter(isUsableForSending);
  const unusableConnections = connections.filter(
    (connection) => !isUsableForSending(connection)
  );

  // Pengelompokan per kanal untuk koneksi yang benar-benar bisa dipakai.
  const usableConnectionsByChannel = usableConnections.reduce<
    Record<string, MarketingConnection[]>
  >((acc, connection) => {
    (acc[connection.channel] ??= []).push(connection);
    return acc;
  }, {});

  return (
    <form action={formAction} className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
            <h2 className="text-sm font-semibold text-charcoal-50">Detail Kampanye</h2>
            <p className="mt-0.5 text-xs text-charcoal-400">
              Nama kampanye muncul di daftar dan laporaninternal.
            </p>

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Nama Kampanye <span className="text-red-300">*</span>
                </span>
                <input
                  name="title"
                  required
                  minLength={3}
                  maxLength={160}
                  placeholder="Contoh: Promo Renovasi Kantor"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Deskripsi Internal
                </span>
                <textarea
                  name="description"
                  rows={2}
                  maxLength={1000}
                  placeholder="Catatan untuk tim — tidak dikirim ke penerima."
                  className="w-full min-h-[72px] rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Subjek <span className="text-charcoal-500">(opsional, untuk email)</span>
                </span>
                <input
                  name="subject"
                  maxLength={200}
                  placeholder="Penawaran khususnya untuk Anda"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Isi Pesan <span className="text-red-300">*</span>
                </span>
                <textarea
                  name="content"
                  required
                  minLength={5}
                  rows={7}
                  placeholder="Tulis isi pesan. Variabel {{name}}, {{email}}, {{phone}}, {{date}}, {{time}} akan diisi otomatis."
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                />
                <span className="mt-1.5 block text-[11px] text-charcoal-500">
                  Placeholder yang tersedia: {"{{name}}"}, {"{{email}}"}, {"{{phone}}"},{" "}
                  {"{{date}}"}, {"{{time}}"}
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Template
                </span>
                <select
                  name="templateId"
                  defaultValue=""
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
                >
                  <option value="">Tanpa template</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name} ({template.type.toLowerCase()})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
            <h2 className="text-sm font-semibold text-charcoal-50">Kanal</h2>
            <div className="mt-3 space-y-2">
              {MARKETING_CHANNEL_KEYS.map((key) => {
                const meta = MARKETING_CHANNELS[key];
                const hasConnection = (connectionsByChannel[key]?.length ?? 0) > 0;
                const hasUsable = (usableConnectionsByChannel[key]?.length ?? 0) > 0;
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 p-3 transition hover:border-desert-400/30 has-[:checked]:border-desert-400/40 has-[:checked]:bg-desert-400/10"
                  >
                    <input
                      type="radio"
                      name="channel"
                      value={key}
                      defaultChecked={key === "WHATSAPP"}
                      className="mt-1 accent-[#C9AD82]"
                    />
                    <span>
                      <span className="block text-sm font-medium text-charcoal-100">
                        {meta.label}
                      </span>
                      <span className="block text-xs text-charcoal-500">
                        {meta.hint}
                      </span>
                      {!hasConnection && (
                        <span className="mt-1 block text-[11px] text-amber-300/90">
                          Belum ada akun pengirim untuk kanal ini.
                        </span>
                      )}
                      {hasConnection && !hasUsable && (
                        <span className="mt-1 block text-[11px] text-amber-300/90">
                          Akun kanal ini belum tersambung — pengiriman gagal
                          sampai akunnya disambung.
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
            <h2 className="text-sm font-semibold text-charcoal-50">Akun Pengirim</h2>
            <p className="mt-0.5 text-xs text-charcoal-400">
              Kosongkan untuk memakai seluruh akun aktif kanal tersebut.
            </p>
            <div className="mt-3">
              <select
                name="connectionId"
                defaultValue=""
                className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
              >
                <option value="">Otomatis (pilih akun aktif)</option>
                {usableConnections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.label} —{" "}
                    {MARKETING_CHANNELS[connection.channel as MarketingChannelKey]?.label ?? connection.channel}
                    {" "}({connectionStatusLabel(connection)})
                  </option>
                ))}
              </select>
              {usableConnections.length === 0 && (
                <p className="mt-2 text-[11px] text-amber-300/90">
                  Belum ada akun pengirim yang tersambung. Hubungkan akun lewat
                  menu Broadcast atau Perangkat Tertaut sebelum mengirim kampanye.
                </p>
              )}
              {unusableConnections.length > 0 && (
                <div className="mt-3 space-y-1">
                  <p className="text-[11px] font-medium text-charcoal-400">
                    Akun belum bisa dipakai:
                  </p>
                  {unusableConnections.map((connection) => (
                    <p
                      key={connection.id}
                      className="text-[11px] text-charcoal-500"
                    >
                      {connection.label} — {connectionStatusLabel(connection)}
                      {connection.statusMessage
                        ? `: ${connection.statusMessage}`
                        : ""}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
            <h2 className="text-sm font-semibold text-charcoal-50">Audiens</h2>
            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Target Kontak
                </span>
                <select
                  name="audienceType"
                  defaultValue="ALL_CONTACTS"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
                >
                  {AUDIENCES.map((audience) => (
                    <option key={audience.value} value={audience.value}>
                      {audience.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-charcoal-900/50 p-3 text-xs leading-5 text-charcoal-400">
                <Users size={14} className="mt-0.5 shrink-0 text-desert-400" />
                Hanya kontak berstatus aktif yang boleh subscribed dan menyetujui
                pemasaran akan menerima pesan.
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-white/10 bg-charcoal-800/80 p-5">
            <h2 className="text-sm font-semibold text-charcoal-50">Pengiriman</h2>
            <div className="mt-3 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Status Awal
                </span>
                <select
                  name="status"
                  defaultValue="DRAFT"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
                >
                  <option value="DRAFT">Draf — simpan dulu</option>
                  <option value="SCHEDULED">Terjadwal</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
                  Jadwal Kirim (opsional)
                </span>
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
                />
              </label>
            </div>
          </section>
        </div>
      </div>

      {state.status === "error" && state.message && (
        <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {state.message}
        </p>
      )}
      {state.status === "success" && (
        <p className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/marketing/campaigns"
          className="inline-flex items-center gap-2 text-sm text-charcoal-400 transition hover:text-charcoal-100"
        >
          <ArrowLeft size={16} /> Kembali ke daftar kampanye
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-5 py-2.5 text-sm font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-55"
          >
            {pending ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Save size={15} />
            )}
            Simpan Kampanye
          </button>
        </div>
      </div>
    </form>
  );
}
