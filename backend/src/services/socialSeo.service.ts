/**
 * Checker Social SEO per platform.
 *
 * Modul murni — tanpa Prisma, tanpa axios, tanpa fs — supaya bisa diuji
 * tanpa layanan apa pun dan hasilnya deterministik.
 *
 * Dua sumber kebenaran:
 * 1. `socialSeoSlop.service.ts` — heuristik deteksi "AI slop" pada caption.
 * 2. Tabel spesifikasi field per platform di bawah — satu konfigurasi
 *    immutable, bukan rantai `if` yang bercabang.
 */

import { detectSlop, type SlopResult } from "@/services/socialSeoSlop.service";

/** Platform yang didukung checker. */
export type SocialSeoPlatform =
  | "instagram"
  | "tiktok"
  | "threads"
  | "facebook"
  | "youtube"
  | "linkedin";

/** Status tiap pemeriksaan — sama seperti `seo.service.ts`. */
export type SocialSeoCheckStatus = "good" | "warning" | "bad";

export interface SocialSeoCheck {
  /** Id stabil untuk field yang diperiksa. */
  id: string;
  /** Label Bahasa Indonesia untuk UI. */
  label: string;
  status: SocialSeoCheckStatus;
  message: string;
}

export type SocialSeoFieldKey =
  | "caption" | "altText" | "nameField" | "bio" | "subtitle" | "onScreenText"
  | "postBody" | "pageName" | "location" | "title" | "description"
  | "headline" | "about" | "skills";

/** Satu field yang wajib diisi per platform. */
export interface SocialSeoFieldSpec {
  /** Kunci field — sama dengan kunci di `SocialSeoInput`. */
  key: SocialSeoFieldKey;
  label: string;
  /** Field wajib terisi; kalau kosong → `bad`. Kalau opsional & kosong → `warning`. */
  required: boolean;
  /** Panjang minimum (karakter). */
  minLength?: number;
  /** Panjang maksimum (karakter). */
  maxLength?: number;
  /** Batas jumlah hashtag untuk field ini. */
  maxHashtags?: number;
  /** Platform tempat field ini berlaku. */
  onlyFor?: SocialSeoPlatform[];
}

export interface SocialSeoInput {
  platform: SocialSeoPlatform;
  /** Caption / isi post utama. */
  caption?: string | null;
  altText?: string | null;
  nameField?: string | null;
  bio?: string | null;
  subtitle?: string | null;
  onScreenText?: string | null;
  postBody?: string | null;
  pageName?: string | null;
  location?: string | null;
  title?: string | null;
  description?: string | null;
  headline?: string | null;
  about?: string | null;
  skills?: string | null;
  /** Target keyword — satu frasa utama. */
  primaryKeyword?: string | null;
  /** Caption post terbaik terakhir sebagai pembanding. */
  bestPreviousCaptions?: string[];
  /** Metadata apakah konten ini dibuat AI (hanya ditampilkan). */
  isAiGenerated?: boolean;
  /** Keputusan pengguna: konten wajib diberi label AI. */
  requiresAiLabel?: boolean;
}

export interface SocialSeoAnalysis {
  platform: SocialSeoPlatform;
  /** Skor 0–100. */
  score: number;
  /** Grade ringkas. */
  grade: "baik" | "cukup" | "kurang";
  checks: SocialSeoCheck[];
  /** Hasil deteksi AI slop — diisi Task 6. */
  slop: SlopResult;
  /** True bila konten butuh label AI. */
  needsAiLabel: boolean;
}

/** Semua platform yang didukung, urutan tetap (dipakai UI). */
const SEMUA_PLATFORM: SocialSeoPlatform[] = [
  "instagram",
  "tiktok",
  "threads",
  "facebook",
  "youtube",
  "linkedin",
];

/**
 * Tabel spesifikasi field per platform.
 *
 * Field yang tidak tercantum untuk sebuah platform tidak menghasilkan check.
 * `nameField`, `bio`, dan `location` sengaja opsional (kosong → `warning`):
 * field profil sering dikosongkan admin yang sedang fokus pada satu post.
 */
const SPESIFIKASI_FIELD: SocialSeoFieldSpec[] = [
  // --- Instagram & TikTok ---
  {
    key: "caption",
    label: "Caption",
    required: true,
    onlyFor: ["instagram", "tiktok"],
    minLength: 20,
    maxLength: 2200,
    maxHashtags: 5,
  },
  {
    key: "altText",
    label: "Alt text",
    required: true,
    onlyFor: ["instagram", "facebook"],
    minLength: 10,
    maxLength: 200,
  },
  {
    key: "nameField",
    label: "Nama akun",
    required: false,
    onlyFor: ["instagram"],
    maxLength: 30,
  },
  {
    key: "bio",
    label: "Bio profil",
    required: false,
    onlyFor: ["instagram", "threads"],
    maxLength: 150,
  },
  // --- TikTok ---
  {
    key: "subtitle",
    label: "Subtitle video",
    required: true,
    onlyFor: ["tiktok"],
    maxLength: 100,
  },
  {
    key: "onScreenText",
    label: "Teks di layar",
    required: true,
    onlyFor: ["tiktok"],
    maxLength: 100,
  },
  // --- Threads ---
  {
    key: "postBody",
    label: "Isi post",
    required: true,
    onlyFor: ["threads"],
    minLength: 10,
    maxLength: 500,
    maxHashtags: 3,
  },
  // --- Facebook ---
  {
    key: "caption",
    label: "Caption",
    required: true,
    onlyFor: ["facebook"],
    minLength: 20,
    maxLength: 63206,
  },
  {
    key: "pageName",
    label: "Nama halaman",
    required: true,
    onlyFor: ["facebook"],
    maxLength: 30,
  },
  {
    key: "location",
    label: "Lokasi",
    required: false,
    onlyFor: ["facebook"],
    maxLength: 50,
  },
  // --- YouTube ---
  {
    key: "title",
    label: "Judul video",
    required: true,
    onlyFor: ["youtube"],
    minLength: 20,
    maxLength: 100,
  },
  {
    key: "description",
    label: "Deskripsi",
    required: true,
    onlyFor: ["youtube"],
    minLength: 140,
    maxLength: 160,
    maxHashtags: 3,
  },
  // --- LinkedIn ---
  {
    key: "headline",
    label: "Headline",
    required: true,
    onlyFor: ["linkedin"],
    minLength: 20,
    maxLength: 220,
  },
  {
    key: "about",
    label: "Tentang",
    required: true,
    onlyFor: ["linkedin"],
    maxLength: 156,
  },
  {
    key: "skills",
    label: "Keahlian",
    required: true,
    onlyFor: ["linkedin"],
    maxLength: 50,
  },
];

/** Field yang jadi "teks utama" tiap platform — dipakai untuk hashtag, keyword, dan slop. */
const TEKS_UTAMA: Record<SocialSeoPlatform, SocialSeoFieldKey> = {
  instagram: "caption",
  tiktok: "caption",
  threads: "postBody",
  facebook: "caption",
  youtube: "description",
  linkedin: "about",
};

/** Label Bahasa Indonesia untuk tiap field. */
const LABEL_FIELD: Record<SocialSeoFieldKey, string> = {
  caption: "Caption",
  altText: "Alt text",
  nameField: "Nama akun",
  bio: "Bio profil",
  subtitle: "Subtitle video",
  onScreenText: "Teks di layar",
  postBody: "Isi post",
  pageName: "Nama halaman",
  location: "Lokasi",
  title: "Judul video",
  description: "Deskripsi",
  headline: "Headline",
  about: "Tentang",
  skills: "Keahlian",
};

/** Normalisasi ringan: trim whitespace, ubah null/undefined jadi string kosong. */
function bersihkan(value: string | null | undefined): string {
  return (value ?? "").trim();
}

/** Deteksi string yang isinya hanya emoji/simbol — dianggap kosong. */
function containsEmojiOnly(text: string): boolean {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return true;
  // Buang emoji, simbol, whitespace, dan penanda umum (#, *).
  const sisa = trimmed
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, "")
    .replace(/[#*_~`]/g, "")
    .replace(/\s/g, "");
  // Sisa kosong → isinya cuma emoji/simbol, dianggap kosong.
  return sisa.length === 0;
}

/** Menghitung jumlah hashtag pada teks. */
function countHashtags(text: string): number {
  if (!text) return 0;
  const cocok = text.match(/#[\p{L}\p{N}_]+/gu);
  return cocok ? cocok.length : 0;
}

/** Token kata dari teks (huruf kecil, tanpa tanda baca). */
function tokenKata(text: string): string[] {
  return bersihkan(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Menghitung jumlah topik berbeda yang dibahas pada teks.
 *
 * Keyword dipilah jadi token; token pertama jadi "kepala" topik (mis. "renovasi")
 * dan token sisanya jadi qualify (mis. "dapur"). Setiap kemunculan kepala topik
 * diikuti kata berbeda dihitung sebagai topik terpisah. Contoh: caption yang
 * menyebut "renovasi dapur" dan "renovasi kamar" → 2 topik → `warning`.
 */
function countPrimaryTopicMentions(text: string, primaryKeyword: string): number {
  const tokenKeyword = tokenKata(primaryKeyword);
  if (tokenKeyword.length === 0) return 0;
  const kepala = tokenKeyword[0];
  const tokenTeks = tokenKata(text);

  const pengikut = new Set<string>();
  let ditemukan = false;
  for (let i = 0; i < tokenTeks.length; i += 1) {
    if (tokenTeks[i] !== kepala) continue;
    ditemukan = true;
    const berikutnya = tokenTeks[i + 1];
    if (berikutnya) pengikut.add(berikutnya);
  }
  if (!ditemukan) return 0;
  return pengikut.size > 0 ? pengikut.size : 1;
}

/** Spesifikasi field yang berlaku untuk sebuah platform. */
export function socialSeoPlatformSpecs(platform: SocialSeoPlatform): SocialSeoFieldSpec[] {
  return SPESIFIKASI_FIELD.filter((spec) => !spec.onlyFor || spec.onlyFor.includes(platform));
}

/** Daftar seluruh platform yang didukung. */
export function socialSeoAllPlatforms(): SocialSeoPlatform[] {
  return [...SEMUA_PLATFORM];
}

/** Mengambil nilai field dari input. */
function nilaiField(input: SocialSeoInput, key: SocialSeoFieldKey): string {
  switch (key) {
    case "caption": return bersihkan(input.caption);
    case "altText": return bersihkan(input.altText);
    case "nameField": return bersihkan(input.nameField);
    case "bio": return bersihkan(input.bio);
    case "subtitle": return bersihkan(input.subtitle);
    case "onScreenText": return bersihkan(input.onScreenText);
    case "postBody": return bersihkan(input.postBody);
    case "pageName": return bersihkan(input.pageName);
    case "location": return bersihkan(input.location);
    case "title": return bersihkan(input.title);
    case "description": return bersihkan(input.description);
    case "headline": return bersihkan(input.headline);
    case "about": return bersihkan(input.about);
    case "skills": return bersihkan(input.skills);
  }
}

/** Membangun seluruh check untuk satu platform. */
function buildSocialSeoChecks(input: SocialSeoInput): SocialSeoCheck[] {
  const checks: SocialSeoCheck[] = [];
  const platform = input.platform;
  const keyUtama = TEKS_UTAMA[platform];
  const teksUtama = nilaiField(input, keyUtama);

  // 1. Kelengkapan & panjang tiap field yang berlaku untuk platform ini.
  for (const spec of socialSeoPlatformSpecs(platform)) {
    const nilai = nilaiField(input, spec.key);
    const kosong = nilai.length === 0 || containsEmojiOnly(nilai);
    const label = spec.label || LABEL_FIELD[spec.key];

    if (kosong) {
      checks.push({
        id: spec.key,
        label,
        status: spec.required ? "bad" : "warning",
        message: spec.required
          ? `${label} wajib diisi untuk platform ini.`
          : `${label} belum diisi — lengkapi bila tersedia.`,
      });
      continue;
    }

    if (spec.minLength !== undefined && nilai.length < spec.minLength) {
      checks.push({
        id: spec.key,
        label,
        status: "warning",
        message: `${label} terlalu pendek (${nilai.length}/${spec.minLength} karakter) — perluas sedikit.`,
      });
      continue;
    }

    if (spec.maxLength !== undefined && nilai.length > spec.maxLength) {
      checks.push({
        id: spec.key,
        label,
        status: "warning",
        message: `${label} terlalu panjang (${nilai.length}/${spec.maxLength} karakter) — shorten agar tidak terpotong.`,
      });
      continue;
    }

    checks.push({
      id: spec.key,
      label,
      status: "good",
      message: `${label} sudah terisi dengan panjang yang wajar.`,
    });
  }

  // 2. Batas hashtag — pada field utama platform.
  const specHashtag = socialSeoPlatformSpecs(platform).find((s) => s.key === keyUtama);
  const batasHashtag = specHashtag?.maxHashtags;
  if (batasHashtag !== undefined) {
    const jumlah = countHashtags(teksUtama);
    checks.push({
      id: "hashtagCount",
      label: "Jumlah hashtag",
      status: jumlah > batasHashtag ? "warning" : "good",
      message:
        jumlah > batasHashtag
          ? `Caption memuat ${jumlah} hashtag, batas ${batasHashtag} — kurangi agar tetap terbaca.`
          : `Caption memuat ${jumlah} hashtag (batas ${batasHashtag}) — sudah tepat.`,
    });
  }

  // 3. Fokus keyword — hanya saat primaryKeyword terisi.
  const primaryKeyword = bersihkan(input.primaryKeyword);
  if (primaryKeyword) {
    const topik = countPrimaryTopicMentions(teksUtama, primaryKeyword);
    checks.push({
      id: "keywordFocus",
      label: "Fokus keyword",
      status: topik > 1 ? "warning" : "good",
      message:
        topik > 1
          ? `Caption membahas ${topik} topik sekaligus (keyword: "${primaryKeyword}") — fokuskan ke satu topik.`
          : `Caption konsisten pada satu topik ("${primaryKeyword}").`,
    });

    // 3b. Keyword di 5 kata pertama judul — khusus YouTube.
    if (platform === "youtube") {
      const judul = nilaiField(input, "title");
      const tokenJudul = tokenKata(judul);
      const limaAwal = tokenJudul.slice(0, 5);
      const tokenKeyword = tokenKata(primaryKeyword);
      const kepala = tokenKeyword[0];
      // Judul harus dibuka oleh keyword, dan seluruh token keyword harus
      // berada di lima token pertama.
      const ada =
        kepala !== undefined &&
        tokenJudul[0] === kepala &&
        tokenKeyword.every((t) => limaAwal.includes(t));
      checks.push({
        id: "keywordInTitle",
        label: "Keyword di judul",
        status: ada ? "good" : "warning",
        message: ada
          ? `Keyword "${primaryKeyword}" membuka judul dan berada di lima kata pertama.`
          : `Keyword "${primaryKeyword}" belum membuka judul / tidak ada di lima kata pertama judul.`,
      });
    }
  }

  return checks;
}

/** Menghitung skor & grade dari daftar check. */
function scoreChecks(checks: SocialSeoCheck[]): { score: number; grade: SocialSeoAnalysis["grade"] } {
  if (checks.length === 0) return { score: 0, grade: "kurang" };
  const bobot = checks.reduce((total, c) => {
    if (c.status === "good") return total + 1;
    if (c.status === "warning") return total + 0.5;
    return total;
  }, 0);
  const score = Math.round((bobot / checks.length) * 100);
  const grade: SocialSeoAnalysis["grade"] =
    score >= 80 ? "baik" : score >= 55 ? "cukup" : "kurang";
  return { score, grade };
}

/**
 * Analisis Social SEO untuk satu platform.
 *
 * Hasil `slop` berasal dari heuristik deterministik pada caption utama;
 * modul ini tidak membaca database dan tidak memanggil layanan apa pun.
 */
export function analyzeSocialSeo(input: SocialSeoInput): SocialSeoAnalysis {
  const platform = input.platform;
  const checks = buildSocialSeoChecks(input);
  const { score, grade } = scoreChecks(checks);
  const teksUtama = nilaiField(input, TEKS_UTAMA[platform]);
  const slop = detectSlop(teksUtama, { bestPreviousCaptions: input.bestPreviousCaptions ?? [] });

  return {
    platform,
    score,
    grade,
    checks,
    slop,
    needsAiLabel: input.requiresAiLabel ?? input.isAiGenerated ?? false,
  };
}
