/**
 * Rekomendasi pustaka open source untuk lapisan broadcast.
 *
 * Data ini adalah ringkasan dari riset `docs/BROADCAST-OSS-STACK.md` — versi
 * panjang dengan catatan lisensi, URL, dan jebakan integrasinya ada di sana.
 *
 * Fungsi berkas ini di panel admin:
 *
 * - memberi admin tahu **pustaka open source apa yang sudah dipakai** di
 *   aplikasi ini (OpenWA, modul media sosial, dsb.),
 * - memberi rekomendasi **pengganti yang lebih sehat** kalau pustaka yang
 *   dipakai sudah mati atau lisensinya bermasalah,
 * - menandai pustaka yang **tidak boleh dipakai** karena lisensinya tidak
 *   permisif (mis. Hippocratic / AGPL untuk produk proprietary).
 *
 * Tidak ada akses jaringan di sini — aman dipakai di server maupun klien.
 */

import {
  Ban,
  CheckCircle2,
  ExternalLink,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { BroadcastChannel } from "@/lib/adminResources";

/** Kategori rekomendasi per pustaka. */
export type OssAdoption =
  /** Sudah dipakai di aplikasi ini. */
  | "IN_USE"
  /** Dipakai, tapi pustakanya berhenti develops / di-arsipkan — perlu rencana migrasi. */
  | "STALE"
  /** Alternatif yang lebih sehat, belum dipakai. */
  | "RECOMMENDED"
  /** Alternatif ke API resmi / lisensi permissive. */
  | "OFFICIAL"
  /** Jangan dipakai — lisensi tidak permisif atau proyeknya mati. */
  | "AVOID";

export interface OssEntry {
  /** Nama proyek. */
  name: string;
  /** Peran singkat dalam stack. */
  role: string;
  /** Lisensi. */
  license: string;
  /** Perkiraan popularitas (stars) saat riset. */
  stars: string;
  /** Kategori adopsi. */
  adoption: OssAdoption;
  /** URL repo resmi. */
  url: string;
  /** Kanal yang memakai pustaka ini. */
  channels: BroadcastChannel[];
  /** Catatan integrator singkat. */
  note: string;
}

/** Pustaka per kanal — dipakai untuk memfilter tampilan per kanal. */
export const OSS_STACK: OssEntry[] = [
  {
    name: "OpenWA",
    role: "Gateway WhatsApp self-hosted (REST + webhook)",
    license: "MIT",
    stars: "1.2k",
    adoption: "IN_USE",
    url: "https://github.com/openwa/wa-automate",
    channels: ["WHATSAPP"],
    note: "Gateway yang sedang dipakai. API session/QR-nya stabil.",
  },
  {
    name: "WAHA",
    role: "Gateway WhatsApp alternatif (REST + Swagger)",
    license: "Apache-2.0",
    stars: "7.8k",
    adoption: "RECOMMENDED",
    url: "https://github.com/devlikeapro/waha",
    channels: ["WHATSAPP"],
    note:
      "Lisensi Apache-2.0 murni dan API session/QR paling mirip OpenWA — adapter pengiriman tinggal ganti base URL.",
  },
  {
    name: "Baileys",
    role: "Socket-level WhatsApp Web (tanpa browser)",
    license: "MIT",
    stars: "11.6k",
    adoption: "RECOMMENDED",
    url: "https://github.com/WhiskeySockets/Baileys",
    channels: ["WHATSAPP"],
    note:
      "Paling ringan kalau gateway tak harus berdiri sendiri. Perhatikan: versi 7 masih release candidate.",
  },
  {
    name: "wa-multi-session",
    role: "Multi-session WhatsApp di atas Baileys",
    license: "MIT",
    stars: "254",
    adoption: "RECOMMENDED",
    url: "https://github.com/mimamch/wa-multi-session",
    channels: ["WHATSAPP"],
    note: "Bagus kalau butuh multi-session dengan Redis/SQLite adapter.",
  },
  {
    name: "open-wa / wa-automate",
    role: "Easy API WhatsApp embedded",
    license: "Hippocratic + Do Not Harm v1.1",
    stars: "3.7k",
    adoption: "AVOID",
    url: "https://github.com/open-wa/wa-automate-nodejs",
    channels: ["WHATSAPP"],
    note:
      "Lisensi TIDAK permisif — membebani kewajiban non-komersial. Jangan dipakai untuk kode produk Sanata.",
  },
  {
    name: "Evolution API",
    role: "Gateway multi-channel + event bus",
    license: "Apache-2.0 + syarat tambahan",
    stars: "10.1k",
    adoption: "RECOMMENDED",
    url: "https://github.com/evolution-foundation/evolution-api",
    channels: ["WHATSAPP"],
    note:
      "Sangat lengkap, tapi lisensinya bukan Apache-2.0 murni — baca LICENSE sebelum dipakai. Butuh Redis + DB.",
  },
  {
    name: "nodemailer",
    role: "Pengiriman email via SMTP",
    license: "MIT",
    stars: "16k",
    adoption: "IN_USE",
    url: "https://github.com/nodemailer/nodemailer",
    channels: ["EMAIL"],
    note: "Sudah terpasang. Volume blast besar perlu antrean (lihat tab Stack).",
  },
  {
    name: "MJML",
    role: "Compiler template email responsif",
    license: "MIT",
    stars: "18.3k",
    adoption: "RECOMMENDED",
    url: "https://github.com/mjmlio/mjml",
    channels: ["EMAIL"],
    note:
      "Tanpa MJML, HTML blast dipotong di Gmail. Tambah ini kalau email jadi kanal utama.",
  },
  {
    name: "React Email",
    role: "Komponen email React + preview di browser",
    license: "MIT",
    stars: "19.9k",
    adoption: "RECOMMENDED",
    url: "https://github.com/resend/react-email",
    channels: ["EMAIL"],
    note: "Cocok dengan frontend Next.js/React yang sudah dipakai.",
  },
  {
    name: "Mailpit",
    role: "Server SMTP testing (tangkap email, jangan kirim)",
    license: "MIT",
    stars: "10.9k",
    adoption: "RECOMMENDED",
    url: "https://github.com/axllent/mailpit",
    channels: ["EMAIL"],
    note: "Wajib untuk QA: arahkan ke Mailpit di dev/staging, cek template & header.",
  },
  {
    name: "listmonk",
    role: "Email blast + mailing list manager",
    license: "AGPL-3.0",
    stars: "24.3k",
    adoption: "RECOMMENDED",
    url: "https://github.com/knadh/listmonk",
    channels: ["EMAIL"],
    note:
      "Sangat cocok (PostgreSQL + REST). Jalankan sebagai service terpisah — jangan salin kodenya ke backend Sanata (AGPL).",
  },
  {
    name: "Dittofeed",
    role: "Customer engagement multi-channel + journey builder",
    license: "MIT",
    stars: "3k",
    adoption: "RECOMMENDED",
    url: "https://github.com/dittofeed/dittofeed",
    channels: ["EMAIL", "WHATSAPP"],
    note: "MIT + self-host + Docker. Alternatif=listmonk tanpa kewajiban AGPL.",
  },
  {
    name: "grammY",
    role: "Framework bot Telegram",
    license: "MIT",
    stars: "3.8k",
    adoption: "RECOMMENDED",
    url: "https://github.com/grammyjs/grammY",
    channels: ["TELEGRAM"],
    note:
      "Untuk broadcast saja, HTTP sendMessage sudah cukup. grammY baru perlu kalau mau webhook + percakapan dua arah.",
  },
  {
    name: "telegram-bot-api",
    role: "Server Bot API Telegram self-hosted",
    license: "BSL-1.0",
    stars: "4.5k",
    adoption: "RECOMMENDED",
    url: "https://github.com/tdlib/telegram-bot-api",
    channels: ["TELEGRAM"],
    note:
      "Bisa unduh file tanpa limit. BSL-1.0 bukan OSI murni — cek dulu sebelum dipakai di produk tertutup.",
  },
  {
    name: "instagram-private-api",
    role: "Reverse-engineered Instagram API",
    license: "MIT",
    stars: "2.6k",
    adoption: "STALE",
    url: "https://github.com/dilame/instagram-private-api",
    channels: ["INSTAGRAM"],
    note:
      "Commit terakhir 2024-08-09. Dipakai sementara, tapi jangan investasi baru — pindah ke Graph API resmi.",
  },
  {
    name: "threads-api",
    role: "Reverse-engineered Threads API",
    license: "MIT",
    stars: "1.5k",
    adoption: "STALE",
    url: "https://github.com/junhoyeo/threads-api",
    channels: ["THREADS"],
    note:
      "Sudah di-arsipkan atas permintaan Meta. Jangan dipakai untuk fitur baru.",
  },
  {
    name: "Meta Graph API",
    role: "API resmi Instagram / Threads / Facebook",
    license: "API resmi Meta",
    stars: "—",
    adoption: "OFFICIAL",
    url: "https://developers.facebook.com/docs/graph-api",
    channels: ["INSTAGRAM", "THREADS", "FACEBOOK"],
    note:
      "instagram_content_publish, threads_content_publish, dan Page token. Arahkan semua integrasi media sosial ke sini.",
  },
  {
    name: "Postiz",
    role: "Social media scheduling + analytics multi-platform",
    license: "AGPL-3.0",
    stars: "9.4k",
    adoption: "RECOMMENDED",
    url: "https://github.com/gitroomhq/postiz-app",
    channels: ["INSTAGRAM", "THREADS", "FACEBOOK"],
    note: "Paling lengkap untuk kalender sosial. Jalankan terpisah (AGPL).",
  },
  {
    name: "Mixpost",
    role: "Social media scheduling (alternatif ringan)",
    license: "MIT",
    stars: "2.6k",
    adoption: "RECOMMENDED",
    url: "https://github.com/inovector/mixpost",
    channels: ["INSTAGRAM", "THREADS", "FACEBOOK"],
    note: "MIT dan lebih ringan dari Postiz.",
  },
  {
    name: "pg-boss",
    role: "Antrean kerja di PostgreSQL (tanpa infra baru)",
    license: "MIT",
    stars: "4.1k",
    adoption: "RECOMMENDED",
    url: "https://github.com/timgit/pg-boss",
    channels: [],
    note:
      "Rekomendasi utama untuk antrean broadcast: Sanata sudah Postgres + Prisma, jadi nol infra tambahan. Adapter Prisma, cron/RRULE, dead-letter queue, retry backoff.",
  },
  {
    name: "BullMQ",
    role: "Antrean kerja kelas industri (Redis)",
    license: "MIT",
    stars: "9.6k",
    adoption: "RECOMMENDED",
    url: "https://github.com/taskforcesh/bullmq",
    channels: [],
    note:
      "Pakai kalau Redis memang tersedia. Rate limiter per job penting untuk WhatsApp & Telegram.",
  },
  {
    name: "bull-board",
    role: "Dashboard UI untuk monitoring antrean",
    license: "MIT",
    stars: "3.5k",
    adoption: "RECOMMENDED",
    url: "https://github.com/felixmosh/bull-board",
    channels: [],
    note: "Mount di /admin/queues kalau memakai BullMQ.",
  },
  {
    name: "node-cron",
    role: "Scheduler in-process + anti-overlap",
    license: "ISC",
    stars: "3.3k",
    adoption: "IN_USE",
    url: "https://github.com/node-cron/node-cron",
    channels: [],
    note: "Sudah terpasang. Pakai fitur anti-overlap + koordinasi multi-instance.",
  },
  {
    name: "Croner",
    role: "Cron zero-dependency, timezone-aware",
    license: "MIT",
    stars: "2.6k",
    adoption: "RECOMMENDED",
    url: "https://github.com/Hexagon/croner",
    channels: [],
    note: "Lebih rapi soal timezone Asia/Jakarta dan pause/resume.",
  },
  {
    name: "ntfy",
    role: "Push notifikasi ke HP admin",
    license: "Apache-2.0",
    stars: "35.5k",
    adoption: "RECOMMENDED",
    url: "https://github.com/binwiederhier/ntfy",
    channels: [],
    note:
      "Paling murah integrasi — satu curl ke topic. Pakai untuk alert kampanye gagal & kedalaman antrean.",
  },
  {
    name: "Gotify",
    role: "Server push self-hosted + web UI + REST",
    license: "MIT",
    stars: "16.2k",
    adoption: "RECOMMENDED",
    url: "https://github.com/gotify/server",
    channels: [],
    note: "Kalau butuh notifikasi rich dengan tombol aksi.",
  },
  {
    name: "Umami",
    role: "Analitik web privacy-first",
    license: "MIT",
    stars: "40.1k",
    adoption: "RECOMMENDED",
    url: "https://github.com/umami-software/umami",
    channels: [],
    note:
      "Untuk traffic landing page. Metrik kampanye (terkirim/gagal per kanal) lebih baik dihitung sendiri di Postgres.",
  },
  {
    name: "Ollama",
    role: "Model AI lokal untuk draft caption",
    license: "MIT",
    stars: "130k",
    adoption: "RECOMMENDED",
    url: "https://github.com/ollama/ollama",
    channels: [],
    note:
      "Lokal berarti data klien konstruksi tidak keluar ke pihak ketiga. Hubungkan lewat LiteLLM bila butuh satu endpoint multi-model.",
  },
  {
    name: "LiteLLM",
    role: "Proxy satu endpoint ke banyak model AI",
    license: "MIT",
    stars: "20k",
    adoption: "RECOMMENDED",
    url: "https://github.com/BerriAI/litellm",
    channels: [],
    note: "Bermasalah bila model besarnya Microsoft. Gunakan model Apache/MIT/BSD.",
  },
];

/** Badge visual per kategori adopsi. */
export const OSS_ADOPTION_META: Record<
  OssAdoption,
  { label: string; badge: string; icon: LucideIcon }
> = {
  IN_USE: {
    label: "Dipakai",
    badge: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200",
    icon: CheckCircle2,
  },
  OFFICIAL: {
    label: "API Resmi",
    badge: "border-sky-400/25 bg-sky-500/12 text-sky-200",
    icon: CheckCircle2,
  },
  RECOMMENDED: {
    label: "Rekomendasi",
    badge: "border-desert-400/25 bg-desert-400/12 text-desert-200",
    icon: TriangleAlert,
  },
  STALE: {
    label: " perlu migrasi",
    badge: "border-amber-400/25 bg-amber-500/12 text-amber-200",
    icon: TriangleAlert,
  },
  AVOID: {
    label: "Hindari",
    badge: "border-red-400/25 bg-red-500/12 text-red-200",
    icon: Ban,
  },
};

/** Ringkasan jumlah per kategori — dipakai untuk bar ringkas di panel. */
export function summarizeOssStack(entries: OssEntry[]) {
  return entries.reduce<Record<OssAdoption, number>>(
    (acc, entry) => {
      acc[entry.adoption] += 1;
      return acc;
    },
    { IN_USE: 0, OFFICIAL: 0, RECOMMENDED: 0, STALE: 0, AVOID: 0 },
  );
}

/** Ikon tautan eksternal — dipakai konsisten di seluruh panel. */
export const ExternalLinkIcon = ExternalLink;
