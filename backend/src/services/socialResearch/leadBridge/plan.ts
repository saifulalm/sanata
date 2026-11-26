/**
 * Perencana promotion hasil riset menjadi prospek.
 *
 * Semua fungsi di berkas ini **murni** (tanpa I/O): ia menerima item
 * riset dan menghasilkan rencana lead + laporan item yang dilewati.
 * Dengan begitu aturan "sumber mana yang boleh dipromosikan" bisa diuji
 * tanpa database dan tanpa jaringan.
 *
 * Aturan eligibilitas:
 * - `MASTODON_TAG` — `author` = akun orang. Dipromosikan.
 * - `RSS_FEED` — `author` = penulis artikel. Dipromosikan bila ada.
 * - `BING_NEWS`, `TELEGRAM_CHANNEL`, `YOUTUBE_CHANNEL` — `author` = newsroom
 *   atau nama channel, bukan orang. Tak dipromosikan.
 *
 * Pemisahan sumber kontak: nomor WA/email **hanya** diambil dari kontak
 * yang dipublikasikan penulis (bio profil & field kontak profil). Isi
 * artikel (judul/deskripsi) adalah bahan sapaan — bukan sumber kontak,
 * karena nomor di deskripsi berita sering milik redaksi.
 */

import {
  extractContactInfo,
  scoreLeadIntent,
} from "@/services/socialRadar/LeadProfileEnricher";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Sumber riset yang boleh dipromosikan jadi prospek. */
export type PromotableSourceKind = "MASTODON_TAG" | "RSS_FEED";

/** Alasan sebuah item tidak dipromosikan. */
export type SkipReason = "NOT_PROMOTABLE" | "NO_AUTHOR";

/** Pemetaan `sourceKind` ke nilai `platform` untuk lead. */
const PLATFORM_BY_SOURCE: Record<string, string> = {
  MASTODON_TAG: "MASTODON",
  RSS_FEED: "RSS",
  TELEGRAM_CHANNEL: "TELEGRAM",
  YOUTUBE_CHANNEL: "YOUTUBE",
  BING_NEWS: "BING_NEWS",
};

/**
 * Memetakan `sourceKind` ke nilai `platform` untuk lead.
 *
 * Nilai `platform` TAK boleh memakai `ResearchItem.source` — itu label
 * tampilan (mis. "#bangunrumah" atau URL feed) yang berbeda-beda per
 * sumber, sehingga dedup `@@unique([platform, username])` tak pernah
 * terjadi lintas sumber.
 */
export function normalizeLeadPlatform(sourceKind: string): string {
  return PLATFORM_BY_SOURCE[sourceKind] ?? sourceKind;
}

/**
 * Membersihkan nama penulis menjadi username lead.
 *
 * Tanda "@" (akun) dan "#" (tag) dibuang; spasi dipangkas.
 */
export function normalizeLeadUsername(author: string): string {
  return author.trim().replace(/^[@#]+/, "").trim();
}

/** Satu lead hasil pemetaan item riset. */
export interface PlannedLead {
  /** Platform lead — dari `sourceKind` yang dinormalisasi. */
  platform: string;
  /** Username lead — dari author tanpa "@"/"#". */
  username: string;
  /** Nama lengkap — jalur riset tak punya data ini. */
  fullName: string | null;
  /** URL profil — jalur riset tak punya data ini. */
  profileUrl: string | null;
  /** Bio profil penulis — sumber kontak yang sah. */
  bioText: string | null;
  /** URL eksternal profil — jalur riset tak punya data ini. */
  externalUrl: string | null;
  /** Cuplikan artikel — bahan sapaan, BUKAN sumber kontak. */
  contextSnippet: string | null;
  /** Nomor WA kanonik (hasil `normalizeIndonesianPhone`). */
  whatsapp: string | null;
  /** Surel penulis. */
  email: string | null;
  /** Label intensi lead. */
  intentLabel: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  /** Skor intensi 0-100. */
  intentScore: number;
  /** URL sumber item — dipakai untuk baris `notes` kontak. */
  sourceUrl: string;
  /** Jenis sumber item — untuk audit. */
  sourceKind: string;
}

/** Hasil perencana promotion. */
export interface PromotePlan {
  /** Keyword yang dipakai saat riset. */
  keyword: string;
  /** Lead yang layak dipromosikan, sudah unik per (platform, username). */
  leads: PlannedLead[];
  /** Item yang dilewati, beserta alasannya. */
  skipped: Array<{ url: string; reason: SkipReason; sourceKind: string }>;
  /** Jumlah item per alasan dilewati. */
  skipCounts: Record<SkipReason, number>;
}

/**
 * Membangun cuplikan konteks dari judul & deskripsi item.
 *
 * Beberapa fetcher mengisi `title` dan `description` dari TEKS YANG SAMA
 * (Mastodon: judul = 200 char pertama, deskripsi = 500 char pertama).
 * Kalau keduanya dirangkai mentah, cuplikan jadi memuat teks yang sama dua
 * kali — bahan sapaan personalisasi jadi jelek & boros.
 *
 * Jadi: kalau deskripsi sudah diawali judul, deskripsi yang dipakai.
 */
export function buildContextSnippet(
  title: string,
  description: string | null | undefined
): string {
  const judul = title.trim();
  const deskripsi = (description ?? "").trim();
  if (!deskripsi) return judul;
  if (!judul) return deskripsi;
  if (deskripsi.startsWith(judul)) return deskripsi;
  return `${judul} — ${deskripsi}`;
}

/**
 * Menyusun rencana promotion dari sekumpulan item riset.
 *
 * Item yang tak dipromokan **tidak hilang diam-diam** — semuanya masuk
 * `skipped` beserta alasannya, lalu dikumpulkan per alasan di
 * `skipCounts` supaya admin bisa melihat berapa item yang dilewati dan
 * kenapa.
 */
export function planPromotion(input: {
  items: ResearchItem[];
  keyword: string;
}): PromotePlan {
  const leads: PlannedLead[] = [];
  const skipped: Array<{ url: string; reason: SkipReason; sourceKind: string }> = [];
  const skipCounts: Record<SkipReason, number> = {
    NOT_PROMOTABLE: 0,
    NO_AUTHOR: 0,
  };

  // Kunci unik (platform, username) — lead yang sama tak boleh dobel.
  const sudahAda = new Set<string>();

  for (const item of input.items) {
    // 1. Hanya sumber yang author-nya benar-benar identitas orang.
    const bolehPromosikan =
      item.sourceKind === "MASTODON_TAG" || item.sourceKind === "RSS_FEED";
    if (!bolehPromosikan) {
      skipped.push({
        url: item.url,
        reason: "NOT_PROMOTABLE",
        sourceKind: item.sourceKind,
      });
      skipCounts.NOT_PROMOTABLE += 1;
      continue;
    }

    // 2. Tanpa penulis, tak ada identitas — dilewati, bukan disimpan
    //    sebagai lead tanpa identitas (bakal menabrak unique constraint).
    const username = item.author ? normalizeLeadUsername(item.author) : "";
    if (!username) {
      skipped.push({
        url: item.url,
        reason: "NO_AUTHOR",
        sourceKind: item.sourceKind,
      });
      skipCounts.NO_AUTHOR += 1;
      continue;
    }

    const platform = normalizeLeadPlatform(item.sourceKind);
    const kunci = `${platform}::${username}`;
    if (sudahAda.has(kunci)) {
      // Item pertama paling relevan — sisanya tak perlu diduplikasi.
      continue;
    }

    // 3. Kontak HANYA dari kontak yang dipublikasikan penulis.
    const contact = extractContactInfo([item.bioText, item.contactText]);

    // 4. Intensi boleh memakai isi artikel — klasifikasi ≠ kontak.
    const intent = scoreLeadIntent(
      [item.title, item.description].filter(Boolean).join(" ")
    );

    leads.push({
      platform,
      username,
      fullName: null,
      profileUrl: null,
      bioText: item.bioText ?? null,
      externalUrl: null,
      contextSnippet: buildContextSnippet(item.title, item.description),
      whatsapp: contact.whatsapp,
      email: contact.email,
      intentLabel: intent.intent,
      intentScore: intent.score,
      sourceUrl: item.url,
      sourceKind: item.sourceKind,
    });

    sudahAda.add(kunci);
  }

  return { keyword: input.keyword, leads, skipped, skipCounts };
}
