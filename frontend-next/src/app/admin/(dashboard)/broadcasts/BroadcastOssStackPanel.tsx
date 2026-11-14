"use client";

/**
 * Panel "Stack Open Source" — rekomendasi pustaka untuk lapisan broadcast.
 *
 * Panel ini menjawab pertanyaan yang selalu muncul saat menambah kanal
 * baru: "pustaka apa yang sebaiknya dipakai, dan yang lama masih layak?"
 *
 * Isinya:
 *
 * - **Ringkasan** — jumlah pustaka per kategori (dipakai, perlu migrasi,
 *   rekomendasi, API resmi, hindari).
 * - **Filter kanal** — admin hanya perlu melihat rekomendasi untuk kanal yang
 *   sedang dituju, bukan seluruh daftar pustaka.
 * - **Daftar** — tiap proyek beserta lisensi, peran, dan catatan integrator.
 * - **Peringatan lisensi** — pustaka dengan lisensi non-permisif (Hippocratic,
 *   AGPL, BSL) ditandai jelas agar tidak tanpa sengaja dipakai di produk.
 *
 * Data statis (tanpa akses jaringan) — aman dipakai di server maupun klien.
 */

import { useMemo, useState } from "react";
import { ExternalLink, Filter, Layers, ShieldAlert } from "lucide-react";
import { CHANNEL_LABELS } from "./broadcastMeta";
import {
  OSS_ADOPTION_META,
  OSS_STACK,
  summarizeOssStack,
  type OssAdoption,
} from "./broadcastOssStack";
import type { BroadcastChannel } from "@/lib/adminResources";

/** Filter kanal — "LAYER" Means lapisan pendukung yang bukan milik kanal. */
type OssFilter = BroadcastChannel | "LAYER" | "ALL";

const FILTERS: Array<{ value: OssFilter; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "TELEGRAM", label: "Telegram" },
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "THREADS", label: "Threads" },
  { value: "FACEBOOK", label: "Facebook" },
  { value: "LAYER", label: "Lapisan pendukung" },
];

/** Lisensi yang perlu perhatian khusus sebelum dipakai di produk proprietary. */
const RESTRICTED_LICENSE = /AGPL|Hippocratic|BSL|Do Not Harm/i;

/**
 * Panel stack open source.
 */
export function BroadcastOssStackPanel() {
  const [filter, setFilter] = useState<OssFilter>("ALL");

  const filtered = useMemo(() => {
    if (filter === "ALL") return OSS_STACK;
    if (filter === "LAYER") {
      return OSS_STACK.filter((entry) => entry.channels.length === 0);
    }
    return OSS_STACK.filter((entry) => entry.channels.includes(filter));
  }, [filter]);

  const totals = useMemo(() => summarizeOssStack(OSS_STACK), []);
  const filteredTotals = useMemo(() => summarizeOssStack(filtered), [filtered]);

  return (
    <div className="space-y-5">
      {/* Ringkasan jumlah per kategori — sekilas terbaca status seluruh stack. */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {(Object.keys(OSS_ADOPTION_META) as OssAdoption[]).map((key) => {
          const meta = OSS_ADOPTION_META[key];
          const Icon = meta.icon;
          return (
            <div
              key={key}
              className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${meta.badge}`}
                >
                  <Icon size={11} />
                  {meta.label}
                </span>
                <span className="text-lg font-semibold text-charcoal-50">
                  {totals[key]}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Peringatan lisensi — hal yang paling mudah terlewat dan paling berisiko. */}
      <section className="rounded-2xl border border-amber-400/20 bg-amber-500/[0.05] p-4">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-amber-200">
          <ShieldAlert size={14} />
          Perhatian lisensi
        </p>
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-charcoal-300">
          <li>
            <strong className="text-charcoal-100">Hippocratic / Do Not Harm</strong> —
            membebani kewajiban non-komersial. Jangan dipakai untuk kode produk
            Sanata.
          </li>
          <li>
            <strong className="text-charcoal-100">AGPL-3.0</strong> — boleh dipakai
            sebagai service terpisah (listmonk, Postiz), tapi kodenya tak boleh
            disalin ke backend Sanata.
          </li>
          <li>
            <strong className="text-charcoal-100">BSL-1.0</strong> — lisensinya
            restrictive, bukan OSI murni. Periksa dulu sebelum dipakai di produk
            tertutup.
          </li>
          <li>
            <strong className="text-charcoal-100">Evolution API</strong> — lisensinya
            Apache-2.0 <em>plus syarat tambahan</em> (brand preservation +
            usage notification). Baca LICENSE-nya.
          </li>
        </ul>
      </section>

      {/* Filter kanal */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-500">
          <Filter size={13} />
          Kanal
        </span>
        {FILTERS.map((item) => {
          const isActive = item.value === filter;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                isActive
                  ? "border-desert-400/35 bg-desert-400/15 text-desert-200"
                  : "border-white/10 bg-white/[0.03] text-charcoal-400 hover:text-charcoal-100"
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <span className="ml-auto text-[11px] text-charcoal-500">
          {filtered.length} pustaka
          {filter !== "ALL" && ` · ${filteredTotals.RECOMMENDED} rekomendasi`}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
          <Layers size={22} className="mx-auto text-charcoal-500" />
          <p className="mt-3 text-sm font-medium text-charcoal-100">
            Tidak ada pustaka pada filter ini
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-charcoal-400">
            Ubah filter kanal untuk melihat rekomendasi lapisan lain.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {filtered.map((entry) => {
            const meta = OSS_ADOPTION_META[entry.adoption];
            const Icon = meta.icon;
            const isRestricted = RESTRICTED_LICENSE.test(entry.license);
            return (
              <article
                key={entry.name}
                className="flex flex-col rounded-2xl border border-white/10 bg-charcoal-900/50 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-charcoal-50">
                      {entry.name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-charcoal-400">
                      {entry.role}
                    </p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${meta.badge}`}
                  >
                    <Icon size={11} />
                    {meta.label}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-charcoal-300">
                    {entry.license}
                  </span>
                  {entry.stars !== "—" && (
                    <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-charcoal-400">
                      {entry.stars} stars
                    </span>
                  )}
                  {entry.channels.map((channel) => (
                    <span
                      key={channel}
                      className="rounded-lg border border-desert-400/20 bg-desert-400/10 px-2 py-0.5 text-desert-200"
                    >
                      {CHANNEL_LABELS[channel]}
                    </span>
                  ))}
                </div>

                <p className="mt-3 flex-1 text-xs leading-relaxed text-charcoal-300">
                  {entry.note}
                </p>

                <a
                  href={entry.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal-400 transition hover:text-desert-200"
                >
                  <ExternalLink size={12} />
                  Buka repo
                </a>

                {isRestricted && (
                  <p className="mt-2 rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
                    Lisensi perlu perhatian khusus — baca LICENSE sebelum dipakai.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
