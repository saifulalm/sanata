/**
 * Metadata bersama untuk halaman "Perangkat Tertaut".
 *
 * Halaman ini sudah menyatukan tiga jenis entitas yang sifatnya berbeda jauh:
 * perangkat WhatsApp (nomor bisnis yang ditautkan lewat QR), akun media
 * sosial (profil Instagram/Threads/Facebook), dan kredensial API (rahasia
 * layanan pihak ketiga). Semuanya dulu ditumpuk dalam satu deretan panel
 * sehingga admin sulit tahu "ini kategori apa".
 *
 * Berkas ini menjadi sumber tunggal untuk:
 * - definisi kategori besar (tab),
 * - label + ikon per platform media sosial,
 * - label + ikon per penyedia kredensial.
 *
 * Tidak ada akses jaringan di sini — berkas aman dipakai di server maupun
 * komponen sisi klien.
 */

import {
  Bot,
  Facebook,
  Instagram,
  KeyRound,
  Mail,
  MessageCircle,
  Rss,
  Send,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import type { ApiCredentialProvider } from "@/lib/devicesApi";
import type { SocialPlatform } from "@/lib/socialResources";

/** Tiga kategori utama halaman perangkat tertaut. */
export type DeviceCategory = "whatsapp" | "social" | "credentials";

export interface CategoryMeta {
  key: DeviceCategory;
  /** Label pendek untuk tab. */
  label: string;
  /** Penjelasan singkat di bawah judul tab. */
  description: string;
  icon: LucideIcon;
}

/**
 * Definisi kategori.
 *
 * Urutan mengikuti urutan kerja admin: pesan WhatsApp dulu (paling sering
 * dipakai operasional), lalu akun media sosial, lalu kredensial API.
 */
export const CATEGORY_META: CategoryMeta[] = [
  {
    key: "whatsapp",
    label: "WhatsApp",
    description:
      "Nomor WhatsApp bisnis yang ditautkan lewat pemindaian QR atau kode pairing.",
    icon: Smartphone,
  },
  {
    key: "social",
    label: "Media Sosial",
    description:
      "Akun Instagram, Threads, dan Facebook yang terhubung lewat login sesi.",
    icon: ShieldCheck,
  },
  {
    key: "credentials",
    label: "Kredensial API",
    description:
      "Kunci akses layanan pihak ketiga. Disimpan terenkripsi di server dan tidak pernah dikirim penuh ke peramban.",
    icon: KeyRound,
  },
];

/** Label, ikon, dan warna aksen tiap platform media sosial. */
export const SOCIAL_PLATFORM_META: Record<
  SocialPlatform,
  { label: string; icon: LucideIcon; accent: string; ring: string }
> = {
  INSTAGRAM: {
    label: "Instagram",
    icon: Instagram,
    accent: "text-pink-400",
    ring: "bg-pink-500/12 text-pink-300",
  },
  THREADS: {
    label: "Threads",
    icon: Rss,
    accent: "text-charcoal-100",
    ring: "bg-charcoal-700/70 text-charcoal-100",
  },
  FACEBOOK: {
    label: "Facebook",
    icon: Facebook,
    accent: "text-blue-400",
    ring: "bg-blue-500/12 text-blue-300",
  },
};

/** Urutan platform saat ditampilkan — sesuai urutan di daftar dialog. */
export const SOCIAL_PLATFORM_ORDER: SocialPlatform[] = [
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
];

/** Label, ikon, dan petunjuk singkat per penyedia kredensial API. */
export const PROVIDER_META: Record<
  ApiCredentialProvider,
  { label: string; icon: LucideIcon; hint: string }
> = {
  AI: {
    label: "Asisten Virtual AI",
    icon: Bot,
    hint: "Digunakan widget asisten virtual untuk menjawab pengunjung.",
  },
  WHATSAPP_GATEWAY: {
    label: "Gateway WhatsApp",
    icon: MessageCircle,
    hint: "Kunci akses ke gateway OpenWA untuk pengiriman pesan.",
  },
  EMAIL: {
    label: "Email / SMTP",
    icon: Mail,
    hint: "Kredensial pengiriman email (SMTP atau transactional mail).",
  },
  META_WEBHOOK: {
    label: "Callback Meta",
    icon: Facebook,
    hint: "App secret dan verify token untuk callback Messenger/Instagram.",
  },
  TELEGRAM_WEBHOOK: {
    label: "Webhook Telegram",
    icon: Send,
    hint: "Secret token webhook bot Telegram.",
  },
  OTHER: {
    label: "Lainnya",
    icon: KeyRound,
    hint: "Integrator lain, mis. pemetaan atau analitik.",
  },
};

/**
 * Metadata penyedia dengan cadangan.
 *
 * Data bisa berisi penyedia yang belum dikenal (mis. ditambahkan di backend
 * tanpa pembaruan frontend). Menjalankan `PROVIDER_META[provider]`
 * langsung akan menghasilkan `undefined` dan membuat halaman crash.
 */
export function getProviderMeta(
  provider: string
): { label: string; icon: LucideIcon; hint: string } {
  return (
    PROVIDER_META[provider as ApiCredentialProvider] ?? {
      label: provider,
      icon: KeyRound,
      hint: "Penyedia belum dikenali. Edit kredensial ini untuk menyesuaikan.",
    }
  );
}
