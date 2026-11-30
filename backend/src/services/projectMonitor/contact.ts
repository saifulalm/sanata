/**
 * Ekstraksi kontak dari profil orang yang sedang membangun.
 *
 * SUMBER KONTAK HANYA: bio profil + URL eksternal.
 *
 * Caption, isi artikel, dan isi komentar **tidak pernah dipindai** —
 * nomor di sana sering milik redaksi atau nomor tukang, bukan orangnya.
 * Aturan ini mengikat seluruh modul projectMonitor.
 */

import {
  extractContactInfo,
  normalizeIndonesianPhone,
} from "@/services/socialRadar/LeadProfileEnricher";

/**
 * Ekstrak kontak yang tervalidasi dari bio & URL eksternal.
 *
 * Nomor dinormalisasi ke format kanonik `628xxxxxxxxxx` (bukan `62xxx`).
 */
export function extractProjectContact(input: {
  bioText: string | null;
  externalUrl: string | null;
}): { whatsapp: string | null; email: string | null } {
  // `extractContactInfo` sudah memfilter angka rupiah lewat
  // `normalizeIndonesianPhone` di dalamnya.
  const contact = extractContactInfo([input.bioText, input.externalUrl]);

  const whatsapp = contact.whatsapp
    ? normalizeIndonesianPhone(contact.whatsapp)
    : null;

  return { whatsapp, email: contact.email };
}
