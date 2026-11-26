/**
 * Kamus keyword tematik + filter relevansi konstruksi.
 *
 * Dua hal yang ditangani modul ini:
 *
 * 1. **Ekspansi keyword** — "bangun rumah" terlalu sempit. Satu frasa saja
 *    membuat hasil sedikit dan mudah miss. Kamus di bawah memetakan tema
 *    umum ke variasi frasa yang dipakai orang Indonesia di media sosial.
 *
 * 2. **Filter relevansi** — hasil dari sumber berita umum sering tak
 *    berhubungan dengan konstruksi. Item yang judul + deskripsinya tak
 *    memuat istilah konstruksi dibuang supaya admin tidak kewalahan oleh
 *    hasil tak relevan.
 */

/**
 * Istilah yang menandai sebuah topik sebagai konstruksi.
 *
 * Semua huruf kecil — pencocokan dilakukan pada teks yang sudah lowercase.
 * Kata dasar dicantumkan berurutan agar varian turunan (mis. "bangunnya",
 * "dibangun") tetap dikenali.
 *
 * DIBAGI dua tingkat:
 *
 * - `STRONG_TERMS` — kata yang menandai konteks konstruksi. Satu saja
 *   sudah cukup untuk menyatakan teks relevan. Termasuk kata dasar
 *   "rumah" — memang kata umum, tapi bersama konteks lain (renovasi,
 *   bangun, biaya) ia tetap penanda kuat. "Rumah Minimal 30 Juta"
 *   adalah topik konstruksi yang sah.
 * - `WEAK_TERMS` — kata yang terlalu umum sehingga hanya menambah skor
 *   relevansi, tidak menentukan lolos/tidak: "desain" (logo),
 *   "listrik" (listrik PLN), "sni", "k3", "arp", "dak", "apu", "atap".
 *
 * Pemisahan ini mencegah false positive: "Resep Spam" dan "Desain ulang
 * logo" tidak lagi lolos hanya karena memuat "dapur" atau "desain".
 */
export const STRONG_TERMS: string[] = [
  "bangun",
  "bangunnya",
  "bangunannya",
  "dibangun",
  "dibangunnya",
  "membangun",
  "membangunnya",
  "bangunan",
  "rumah",
  "rumahnya",
  "perumah",
  "perumahnya",
  "hunian",
  "konstruksi",
  "konstruksinya",
  "kontraktor",
  "renovasi",
  "renovasinya",
  "merenovasi",
  "renovate",
  "rab",
  "denah",
  "keramik",
  "bata",
  "semen",
  "tukang",
  "mandor",
  "borongan",
  "beton",
  "pondasi",
  "genteng",
  "plester",
  "hebel",
  "gipsum",
  "plafon",
  "pagar",
  "material bangunan",
  "biaya bangun",
  "biaya pembangunan",
  "anggaran bangun",
  "biaya renovasi",
  "keselamatan kerja",
  "rumah tinggal",
];

/** Istilah umum — menambah skor, tidak menentukan kelulusan filter. */
export const WEAK_TERMS: string[] = [
  "atap",
  "dak",
  "apu",
  "k3",
  "sni",
  "arp",
  "listrik",
  "plumbing",
  "desain",
];

/** Seluruh istilah konstruksi (kuat + lemah). */
export const CONSTRUCTION_TERMS: string[] = [...STRONG_TERMS, ...WEAK_TERMS];

/**
 * Mengescape karakter khusus regex.
 *
 * Dipakai supaya istilah yang mengandung spasi atau karakter regex
 * (mis. "K3 (2023)") tetap aman disisipkan ke pola.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Memeriksa apakah teks memuat sebuah istilah dengan batas kata.
 *
 * Batas kata (`\b`) wajib dipakai. Pencocokan substring biasa keliru:
 * kata "dapur" mengandung "apu", sehingga teks "(resep) dapur" ikut
 * dianggap relevan konstruksi. Batas kata mencegah false positive itu.
 *
 * Frasa majemuk ("material bangunan") juga cocok sebagai satu kesatuan.
 */
function containsTerm(haystack: string, term: string): boolean {
  return new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(haystack);
}

/**
 * Menentukan apakah sebuah teks relevan dengan dunia konstruksi.
 *
 * Mengembalikan `true` bila teks memuat salah satu istilah konstruksi.
 *
 * Yang dipakai di sini adalah `STRONG_TERMS` saja. Istilah lemah ("rumah",
 * "desain", "atap") terlalu umum dan membuat berita non-konstruksi lolos —
 * "Desain ulang logo" bukan topik konstruksi.
 */
export function isConstructionRelevant(text: string): boolean {
  const haystack = text.toLowerCase();
  if (!haystack.trim()) return false;
  return STRONG_TERMS.some((term) => containsTerm(haystack, term));
}

/**
 * Menentukan apakah teks memuat frasa keyword yang spesifik.
 *
 * Dipakai sebagai syarat TAMBAHAN (bukan pengganti) filter konstruksi:
 * frasa keyword sepanjang ≥ 8 karakter dianggap sangat spesifik, tapi
 * teks tetap harus menyiratkan konteks konstruksi.
 *
 * Tanpa syarat ini, keyword generik seperti "dapur" membuat "Resep Spam"
 * lolos — persis false positive yang harus dihindari.
 */
export function hasSpecificKeywordPhrase(
  text: string,
  keywords: string[]
): boolean {
  const haystack = text.toLowerCase();
  return keywords.some((keyword) => {
    const needle = keyword.trim().toLowerCase();
    if (needle.length < 8) return false;
    return haystack.includes(needle);
  });
}

/**
 * Tema → variasi frasa.
 *
 * Kunci adalah tema generik; nilainya daftar variasi. Pencarian memakai
 * SEMUA variasi, lalu hasilnya digabung dan didedup.
 */
const KEYWORD_THEMES: Record<string, string[]> = {
  "bangun rumah": [
    "biaya bangun rumah",
    "anggaran bangun rumah",
    "biaya pembangunan rumah",
    "RAB bangunan",
    "renovasi rumah",
    "bangun rumah 2 lantai",
    "biaya renovasi rumah",
    "anggaran pembangunan rumah",
  ],
  renovasi: [
    "biaya renovasi rumah",
    "renovasi rumah minimalist",
    "biaya renovasi kamar",
    "renovasi dapur",
  ],
  biaya: ["biaya bangun rumah", "biaya pembangunan rumah", "biaya renovasi rumah"],
  material: ["material bangunan", "harga semen", "harga bata", "harga besi"],
  rab: ["RAB bangunan", "contoh RAB rumah", "cara hitung RAB"],
};

/** Kata kunci yang terlalu umum untuk diekspansi. */
const GENERIC_BASES = new Set([
  "bangun",
  "rumah",
  "biaya",
  "renovasi",
  "rab",
  "material",
  "konstruksi",
]);

/**
 * Memperluas kata kunci dasar menjadi daftar variasi.
 *
 * Kata kunci asli selalu jadi elemen pertama. Bila kata kunci dasar cocok
 * dengan sebuah tema, seluruh variasi tema itu ditambahkan. Bila tidak ada
 * tema yang cocok, hasilnya hanya kata kunci asli — tidak mengarang query.
 */
export function expandKeywords(base: string): string[] {
  const trimmed = base.trim();
  if (!trimmed) return [];

  const normalized = trimmed.toLowerCase();
  const results: string[] = [trimmed];

  for (const [theme, variations] of Object.entries(KEYWORD_THEMES)) {
    if (normalized.includes(theme) || theme.includes(normalized)) {
      results.push(...variations);
    }
  }

  // Kata kunci umum ("rumah") juga mendapat tema "bangun rumah" supaya
  // pencarian yang tak generik tetap sampai ke frasa yang relevan.
  if (GENERIC_BASES.has(normalized)) {
    results.push(...KEYWORD_THEMES["bangun rumah"]);
  }

  // Buang duplikat sambil menjaga urutan.
  return Array.from(new Set(results));
}

/**
 * Menghitung skor relevansi 0-100 terhadap daftar keyword.
 *
 * Frasa yang cocok utuh diberi bobot lebih besar daripada kecocokan
 * kata per kata, karena "biaya bangun rumah" jauh lebih informatif
 * daripada kata "biaya" saja.
 */
export function scoreResearchRelevance(text: string, keywords: string[]): number {
  const haystack = text.toLowerCase();
  if (!haystack.trim() || keywords.length === 0) return 0;

  let score = 0;
  for (const keyword of keywords) {
    const needle = keyword.trim().toLowerCase();
    if (!needle) continue;
    if (haystack.includes(needle)) {
      score += 30;
      continue;
    }
    // Fallback: sebagian besar kata kunci muncul → skor kecil.
    const words = needle.split(/\s+/).filter((w) => w.length > 2);
    if (words.length === 0) continue;
    const hits = words.filter((w) => haystack.includes(w)).length;
    score += (hits / words.length) * 10;
  }

  return Math.min(100, Math.round(score));
}
