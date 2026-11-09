/**
 * Pembantu tautan kontak.
 *
 * Semua nomor telepon, WhatsApp, dan email pada situs publik berasal dari
 * CMS (`site-content`). Fungsi ini membersihkan dan memformat nilainya supaya
 * tautan yang dihasilkan selalu sah — `tel:` tanpa "+" atau `wa.me` tanpa
 * nomor tidak pernah muncul.
 *
 * Nilai lama `tel:+628****2662` pernah tertanam di header dan membuat
 * tautan telepon mati; karena itu format dinormalkan di satu tempat.
 */

/**
 * Nama ikon kontak.
 *
 * Ikon harus dikirim sebagai nama, bukan komponen. `SiteHeader` adalah
 * Server Component sedangkan `EnhancedHeader` adalah Client Component —
 * fungsi komponen tidak bisa melewati batas RSC, sehingga mengirim
 * `icon: Phone` berakhir dengan error "Functions cannot be passed directly
 * to Client Components".
 */
export type ContactIconName = "phone" | "whatsapp" | "email";

export interface ContactLink {
  label: string;
  value: string;
  href: string;
  external?: boolean;
  /** Nama ikon yang ditampilkan di samping tautan. */
  icon?: ContactIconName;
}

/** Buang semua karakter selain angka. */
export function digitsOnly(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/**
 * Nomor WhatsApp harus format internasional tanpa "+" dan tanpa "0" di awal.
 * "0812-3456-7890" → "6281234567890".
 */
export function normalizeWhatsappNumber(raw: string | null | undefined): string {
  const digits = digitsOnly(raw);
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.length <= 10) return "62" + digits;
  return digits;
}

/** Nomor telepon untuk `tel:` — international, hanya angka dan "+". */
export function normalizePhone(raw: string | null | undefined): string {
  const digits = digitsOnly(raw);
  if (!digits) return "";
  if (digits.startsWith("62")) return "+" + digits;
  if (digits.startsWith("0")) return "+62" + digits.slice(1);
  return "+" + digits;
}

/**
 * Tautan WhatsApp dengan pesan awal opsional.
 *
 * Nomor dinormalkan lebih dulu agar `wa.me` selalu berisi nomor
 * internasional yang sah — tanpa ini tautan bisa menjadi `wa.me/0812…`
 * yang tidak pernah sampai ke WhatsApp.
 */
export function whatsappLink(
  raw: string | null | undefined,
  message?: string | null
): string {
  const number = normalizeWhatsappNumber(raw);
  if (!number) return "";
  const base = `https://wa.me/${number}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
