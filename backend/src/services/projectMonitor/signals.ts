/**
 * Deteksi sinyal "orang sedang membangun" — lapisan murni tanpa I/O.
 *
 * Semua aturan di sini bisa diuji tanpa jaringan maupun database.
 */

import type { ProjectRole, ProjectSignalAnalysis } from "./types";

/** Frasa yang menunjukkan orang sedang mengerjakan proyek (bukan rencana). */
const SEDANG_DIKERJAKAN = [
  "sedang bangun", "sedang renovasi", "progress", "progres", "sudah jadi",
  "topping up", "topping", "pindah ke", "ganti atap", "bongkar",
  "sudah pondasi", "sudah ngecor", "sudah cor", "sudah pasang atap",
  "finishing", "pembongkaran", "sudah cat", "pasang plafon", "keramik",
];

/**
 * Frasa yang menunjukkan rencana konkret (punya anggaran/lingkup).
 *
 * "budget" dipakai dalam bentuk tunggal (bukan "budget bangun" /
 * "budget renovasi") karena dessen sudah mencakup keduanya — dan agar
 * penyebutan anggaran dengan konteks bebas ("budget 50 juta",
 * "renovasi dapur, budget 50 juta") tetap terdeteksi sebagai rencana konkret.
 */
const RENCANA_KONKRET = [
  "budget", "biaya bangun", "biaya renovasi",
  "renovasi kamar", "bangun 2 rumah", "butuh rab",
  "luas tanah", "luas bangunan", "denah", "desain rumah", "punya rencana",
  "renovat",
];

/**
 * Frasa umum yang menaikkan skor tapi BUKAN penanda signal.
 *
 * "bangun rumah" muncul di mana-mana — termasuk artikel berita dan
 * judul video. Kalau frasa ini menjadi penanda signal, setiap berita
 * konstruksi jadi prospek.
 */
const RENCANA_UMUM = ["bangun rumah", "bangun baru", "rumah kekurangan", "rumah baru"];

/** Penanda orang yang sedang minta bantuan atau estimasi. */
const MINTA_BANTUAN = [
  "biayanya berapa", "berapa biayanya", "rekomendasi mandor", "cari mandor",
  "butuh tukang", "gimana ya", "mohon bantuan", "bisa bantu", "saya butuh",
  "tolong bantu", "estimasi biaya", "rincian biaya",
];

/** Penanda bahwa orang menyebut angka (anggaran, luas, jumlah lantai). */
const MENYEBUT_ANGKA = [
  "juta", "jt", "miliar", "miliar", "lantai", "m2", "m²", "meter",
];

/** Penanda negatif — bukan orang yang sedang membangun. */
const PENANDA_NEGATIF = [
  "rencana tahun depan", "mungkin someday", "someday", "canva", "properti",
  "buku", "novel", "resep", "tutorial photoshop",
];

/** Penanda orang yang memiliki proyek (bukan kontraktor). */
const PEMILIK_PROYEK = [
  "rumah saya", "tanah saya", "bangun rumah saya", "renovasi rumah saya",
  "rumah orang tua", "rumah nenek", "rumah ibu",
];

/** Penanda orang yang menawarkan jasa konstruksi. */
const KONTRAKTOR = [
  "jasa bangun", "jasa renovasi", "borongan", "mandor", "kami terima bangun",
  "menerima bangun", "portofolio", "proyek kami", "saya kontraktor",
];

/** Penaka orang yang menjual material. */
const MATERIAL = [
  "harga semen", "jual bata", "distributor", "gudang material", "ready stok",
  "jual Agregat", "jual besi", "toko material", "supplier",
];

/**
 * Normalisasi handle orang menjadi bentuk kanonik.
 *
 * Handle bisa datang dari beberapa bentuk: "@user", "@user/post/ID",
 * "@user@user" (handle ganda, temuan probe nyata), atau URL profil penuh.
 */
export function normalizeHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;

  let value = raw.trim();
  if (!value) return null;

  // Buang URL profil penuh menjadi bagian handle saja.
  value = value.replace(/^https?:\/\/[^/]+\//i, "");

  // Buang segment setelah handle (post, reel, dsb).
  value = value.split(/[/?#]/)[0];

  // Buang "@" di depan dan "@" yang menggandakan handle.
  value = value.replace(/^@+/, "").replace(/@+/g, "");

  value = value.trim().toLowerCase();

  if (!value) return null;
  // Handle yang tak masuk akal (mis. hanya angka pendek) ditolak.
  if (!/^[a-z0-9._]{2,40}$/.test(value)) return null;

  return value;
}

/**
 * Mengubah kata kunci menjadi daftar tag yang bisa dipakai sebagai tag platform.
 *
 * Tag platform tidak boleh memuat spasi, jadi "bangun rumah" → "bangunrumah".
 */
export function deriveTags(keyword: string): string[] {
  const base = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9]+/g, "");

  if (!base) return [];

  const words = keyword
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);

  const tags = new Set<string>();
  tags.add(base);
  for (const word of words) {
    if (word !== base) tags.add(word);
  }

  return Array.from(tags);
}

/**
 * Mengambil lokasi yang disebut orang, bila ada.
 *
 * Hanya kota/kabupaten/provinsi Indonesia yang dikenali — supaya frasa
 * umum seperti "di rumah" tak dianggap lokasi.
 */
const KOTA_DI_KABUPATEN = [
  "jakarta", "bandung", "surabaya", "medan", "makassar", "semarang", "yogyakarta",
  "sleman", "bandung", "bogor", "depok", "tangerang", "bekasi", "karawang",
  "cikarang", "purwakarta", "sumedang", "garut", "sukabumi", "ciamis",
  "nusa dua", "badung", "gianyar", "denpasar", "mojokerto", "malang", "kediri",
  "gresik", "sidoarjo", "malang", "solo", "surakarta", "karanganyar", "sragen",
  "sleman", "bantul", "kulon progo", "kebumen", "purworejo", "magentang",
];

/** Mengambil lokasi yang disebut dalam teks. */
export function extractLocation(text: string): string | null {
  const haystack = text.toLowerCase();
  for (const city of KOTA_DI_KABUPATEN) {
    if (haystack.includes(city)) return city;
  }
  return null;
}

/** Menghitung skor & peran untuk satu teks bukti. */
export function analyzeSignal(text: string): ProjectSignalAnalysis {
  const haystack = (text ?? "").toLowerCase();
  const matchedPhrases: string[] = [];

  let score = 0;

  const add = (phrase: string, weight: number): void => {
    if (!haystack.includes(phrase)) return;
    matchedPhrases.push(phrase);
    score += weight;
  };

  for (const phrase of SEDANG_DIKERJAKAN) add(phrase, 40);
  for (const phrase of RENCANA_KONKRET) add(phrase, 25);
  for (const phrase of RENCANA_UMUM) add(phrase, 25);
  for (const phrase of MINTA_BANTUAN) add(phrase, 15);
  for (const phrase of MENYEBUT_ANGKA) add(phrase, 15);
  for (const phrase of PENANDA_NEGATIF) add(phrase, -20);

  // Peran: whoever pertama cocok, berdasarkan prioritas.
  let role: ProjectRole = "KOMENTATOR";
  if (KONTRAKTOR.some((p) => haystack.includes(p))) {
    role = "KONTRAKTOR";
  } else if (MATERIAL.some((p) => haystack.includes(p))) {
    role = "MATERIAL";
  } else if (PEMILIK_PROYEK.some((p) => haystack.includes(p))) {
    role = "PEMILIK_PROYEK";
  }

  const intentScore = Math.max(0, Math.min(100, score));
  const intentLabel =
    intentScore >= 60 ? "HOT_LEAD" : intentScore >= 30 ? "ASKING_INFO" : "GENERAL_DISCUSSION";

  return {
    role,
    intentScore,
    intentLabel,
    locationText: extractLocation(text),
    matchedPhrases,
  };
}

/**
 * Menentukan apakah sebuah teks layak jadi signal.
 *
 * Syaratnya: ada frasa "sedang dikerjakan" ATAU "rencana konkret" ATAU
 * "minta bantuan". Artikel berita umum ("10 tips bangun rumah") tak
 * punya salah satu frasa itu, jadi tak jadi signal.
 */
export function isProjectSignal(text: string): boolean {
  const haystack = (text ?? "").toLowerCase();
  const groups = [SEDANG_DIKERJAKAN, RENCANA_KONKRET, MINTA_BANTUAN];
  return groups.some((group) => group.some((phrase) => haystack.includes(phrase)));
}
