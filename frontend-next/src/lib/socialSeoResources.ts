/**
 * Sumber data Social SEO untuk sisi browser.
 *
 * Modul ini TIDAK memakai `import "server-only"` — hanya boleh diimpor dari
 * Client Component, karena pemanggilannya lewat `adminFetch` yang membaca
 * cookie access token dari browser.
 *
 * Aturan penting:
 * 1. `adminFetch` menambah prefix `NEXT_PUBLIC_API_URL` yang berakhiran
 *    `/api`. Jadi path di sini SELALU relatif tanpa `/api` — kalau menulis
 *    `/api/ai/seo/...` hasilnya jadi dobel prefix dan request 404.
 * 2. `searchShare` TIDAK pernah dikirim ke backend — nilainya selalu hasil
 *    kalkulasi server.
 */

/** Platform yang didukung checker Social SEO. */
export type SocialSeoPlatform =
  | "instagram"
  | "tiktok"
  | "threads"
  | "facebook"
  | "youtube"
  | "linkedin";

/** Kunci field yang bisa diisi pada form. */
export type SocialSeoFieldKey =
  | "caption"
  | "altText"
  | "nameField"
  | "bio"
  | "subtitle"
  | "onScreenText"
  | "postBody"
  | "pageName"
  | "location"
  | "title"
  | "description"
  | "headline"
  | "about"
  | "skills";

/** Spesifikasi satu field per platform. */
export interface SocialSeoFieldSpec {
  key: SocialSeoFieldKey;
  label: string;
  required: boolean;
  minLength?: number;
  maxLength?: number;
  maxHashtags?: number;
  onlyFor?: SocialSeoPlatform[];
}

/** Status satu pemeriksaan dari analyzer backend. */
export type SocialSeoCheckStatus = "good" | "warning" | "bad";

export interface SocialSeoCheck {
  id: string;
  label: string;
  status: SocialSeoCheckStatus;
  message: string;
}

/** Hasil deteksi "AI slop" dari backend. */
export interface SocialSeoSlop {
  level: string;
  score: number;
  flagged: boolean;
  findings: string[];
}

/** Bentuk hasil analyzer Social SEO. */
export interface SocialSeoAnalysis {
  platform: SocialSeoPlatform;
  score: number;
  grade: "baik" | "cukup" | "kurang";
  checks: SocialSeoCheck[];
  slop: SocialSeoSlop;
  needsAiLabel: boolean;
}

/** Payload yang dikirim ke endpoint analyzer. */
export interface SocialSeoAnalyzePayload {
  platform: SocialSeoPlatform;
  caption?: string;
  altText?: string;
  nameField?: string;
  bio?: string;
  subtitle?: string;
  onScreenText?: string;
  postBody?: string;
  pageName?: string;
  location?: string;
  title?: string;
  description?: string;
  headline?: string;
  about?: string;
  skills?: string;
  primaryKeyword?: string;
  bestPreviousCaptions: string[];
  isAiGenerated: boolean;
  requiresAiLabel: boolean;
}

/** Post milik Sanata sendiri — satu-satunya post yang boleh diberi metrik. */
export interface OwnedSocialPost {
  id: string;
  platform: string;
  url?: string | null;
  isOwnedBySanata: boolean;
  totalViews?: number | null;
  searchViews?: number | null;
  searchQueries?: string[] | null;
  searchShare?: number | null;
}

/** Bentuk metrik yang dikembalikan backend. */
export interface SocialPostMetricsView {
  postId: string;
  searchViews: number | null;
  totalViews: number | null;
  searchQueries: string[] | null;
  searchShare: number | null;
  limitation: string | null;
}

/**
 * Tabel spesifikasi field per platform.
 *
 * Salinan dari `backend/src/services/socialSeo.service.ts` supaya form bisa
 * dirender sebelum request ke backend. Metadata ini BUKAN sumber aturan
 * validasi akhir — backend tetap memvalidasi ulang.
 */
export const SPESIFIKASI_FIELD: SocialSeoFieldSpec[] = [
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
  {
    key: "postBody",
    label: "Isi post",
    required: true,
    onlyFor: ["threads"],
    minLength: 10,
    maxLength: 500,
    maxHashtags: 3,
  },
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

/** Nama platform untuk dropdown (Bahasa Indonesia). */
export const LABEL_PLATFORM: Record<SocialSeoPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  threads: "Threads",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
};

/** Urutan platform yang ditampilkan di dropdown. */
export const DAFTAR_PLATFORM: SocialSeoPlatform[] = [
  "instagram",
  "tiktok",
  "threads",
  "facebook",
  "youtube",
  "linkedin",
];

/** Spesifikasi field yang berlaku untuk sebuah platform. */
export function specFieldPlatform(platform: SocialSeoPlatform): SocialSeoFieldSpec[] {
  return SPESIFIKASI_FIELD.filter(
    (spec) => !spec.onlyFor || spec.onlyFor.includes(platform)
  );
}

/** Label Bahasa Indonesia untuk grade dari backend. */
export const LABEL_GRADE: Record<SocialSeoAnalysis["grade"], string> = {
  baik: "Baik",
  cukup: "Cukup",
  kurang: "Kurang",
};
