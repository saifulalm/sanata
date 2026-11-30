/**
 * Deteksi sinyal "orang sedang membangun" — lapisan murni tanpa I/O.
 *
 * Semua aturan di sini bisa diuji tanpa jaringan maupun database.
 */

import type { ProjectRole, ProjectSignalAnalysis } from "./types";

/**
 * Satu kategori evidence beserta bobotnya.
 *
 * `bobot` dihitung MAKSIMAL SATU KALI per kategori: berapa pun frasa
 * dari kategori itu yang cocok, skor kategori tetap satu kali (lihat
 * analyzeSignal). Frasa yang cocok tetap dikumpulkan ke `matchedPhrases`
 * supaya bisa diaudit.
 */
interface KategoriEvidence {
  /** Nama kategori, untuk dokumentasi & audit. */
  nama: string;
  /** Bobot kategori, dihitung satu kali per teks. */
  bobot: number;
  /** Seluruh frasa evidence dalam kategori ini. */
  frasa: string[];
  /** Frasa dalam kategori ini yang TIDAK boleh jadi penanda gerbang. */
  frasaSkorSaja?: string[];
  /** Apakah kategori ini boleh jadi penanda gerbang signal? */
  gerbang: boolean;
}

/**
 * Frasa yang menunjukkan orang sedang mengerjakan proyek (bukan rencana).
 *
 * Ini juga salah satu grup GERBANG: match ke frasa di sini berarti teks
 * layak jadi signal — asal ada token konstruksi (lihat TOKEN_KONSTRUKSI).
 *
 * "topping", "pindah ke", dan "sudah jadi" sengaja dibuang: frasa itu
 * muncul di mana saja (game, server, langganan) dan dulu memicu
 * false-positive.
 */
const SEDANG_DIKERJAKAN: string[] = [
  "sedang bangun", "sedang renovasi", "progress", "progres", "topping up",
  "ganti atap", "bongkar", "sudah pondasi", "sudah ngecor", "sudah cor",
  "sudah pasang atap", "pembongkaran", "sudah cat", "pasang plafon",
  "keramik", "finishing",
];

/**
 * Frasa yang menunjukkan rencana konkret (punya anggaran/lingkup).
 *
 * Grup GERBANG juga. "budget" tetap ada di sini (bentuk tunggal, bukan
 * "budget bangun" / "budget renovasi") karena penyebutan anggaran dengan
 * konteks bebas ("budget 50 juta", "renovasi dapur, budget 50 juta")
 * harus tetap terbaca — tetapi "budget" sendiri HANYA menaikkan skor,
 * bukan penanda gerbang. Teks yang memuat "budget" + token konstruksi
 * tetap sah lewat frasa lain ("renovasi", "bangun 2 rumah", dst).
 */
const RENCANA_KONKRET: string[] = [
  "renovasi", "renovasi kamar", "biaya bangun", "biaya renovasi",
  "bangun 2 rumah", "butuh rab", "luas tanah", "luas bangunan", "denah",
  "desain rumah", "punya rencana", "renovat", "budget",
];

/**
 * Frasa umum yang menaikkan skor tapi BUKAN penanda signal.
 *
 * "bangun rumah" muncul di mana-mana — termasuk artikel berita dan
 * judul video. Kalau frasa ini menjadi penanda signal, setiap berita
 * konstruksi jadi prospek.
 */
const RENCANA_UMUM: string[] = ["bangun rumah", "bangun baru", "rumah kekurangan", "rumah baru"];

/**
 * Penanda orang yang sedang minta bantuan atau estimasi konstruksi.
 *
 * Hanya frasa yang spesifik konstruksi yang boleh jadi penanda gerbang.
 */
const MINTA_BANTUAN: string[] = [
  "biayanya berapa", "berapa biayanya", "rekomendasi mandor", "cari mandor",
  "butuh tukang", "estimasi biaya", "rincian biaya",
];

/**
 * Permintaan bantuan generik — hanya menaikkan skor, BUKAN gerbang.
 *
 * "gimana ya", "saya butuh", "bisa bantu", "mohon bantuan", dan
 * "tolong bantu" terlalu umum: muncul di percakapan biasa tanpa konteks
 * konstruksi apa pun.
 */
const MINTA_BANTUAN_UMUM: string[] = [
  "gimana ya", "saya butuh", "bisa bantu", "mohon bantuan", "tolong bantu",
];

/** Penanda bahwa orang menyebut angka (anggaran, luas, jumlah lantai). */
const MENYEBUT_ANGKA: string[] = ["juta", "jt", "miliar", "lantai", "m2", "m²", "meter"];

/** Penanda negatif — bukan orang yang sedang membangun. */
const PENANDA_NEGATIF: string[] = [
  "rencana tahun depan", "mungkin someday", "someday", "canva", "properti",
  "buku", "novel", "resep", "tutorial photoshop",
];

/**
 * TOKEN KONSTRUKSI — kata kunci yang menandai adanya objek bangunan.
 *
 * Tanpa salah satu token ini, teks dianggap BUKAN signal walaupun
 * skornya tinggi. Ini yang menolak false-positive seperti
 * "Budget Kluadi 30 juta" atau "budget makan 20 juta": frasa evidence
 * bisa cocok, tapi tidak ada objek bangunan yang dibicarakan.
 */
const TOKEN_KONSTRUKSI: string[] = [
  "rumah", "bangun", "renovasi", "dapur", "kitchen", "pondasi", "atap",
  "lantai", "luas tanah", "denah", "keramik", "plafon", "bongkar",
  "pembongkaran", "proyek",
];

/**
 * Daftar kategori evidence — SATU sumber kebenaran.
 *
 * Dipakai baik oleh analyzeSignal (skor) maupun isProjectSignal (gerbang),
 * supaya keduanya tidak pernah berbeda pendapat soal frasa mana yang
 * relevan.
 */
const KATEGORI_EVIDENCE: KategoriEvidence[] = [
  { nama: "SEDANG_DIKERJAKAN", bobot: 40, frasa: SEDANG_DIKERJAKAN, gerbang: true },
  {
    nama: "RENCANA_KONKRET",
    bobot: 25,
    frasa: RENCANA_KONKRET,
    // "budget" hanya menaikkan skor, bukan penanda gerbang.
    frasaSkorSaja: ["budget"],
    gerbang: true,
  },
  // RENCANA_UMUM sengaja TIDAK jadi gerbang — hanya menaikkan skor.
  { nama: "RENCANA_UMUM", bobot: 25, frasa: RENCANA_UMUM, gerbang: false },
  { nama: "MINTA_BANTUAN", bobot: 15, frasa: MINTA_BANTUAN, gerbang: true },
  // MINTA_BANTUAN_UMUM juga TIDAK jadi gerbang — hanya menaikkan skor.
  { nama: "MINTA_BANTUAN_UMUM", bobot: 15, frasa: MINTA_BANTUAN_UMUM, gerbang: false },
  { nama: "MENYEBUT_ANGKA", bobot: 15, frasa: MENYEBUT_ANGKA, gerbang: false },
  { nama: "PENANDA_NEGATIF", bobot: -20, frasa: PENANDA_NEGATIF, gerbang: false },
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

/**
 * Menghitung skor & peran untuk satu teks bukti.
 *
 * Skor per kategori: setiap kategori evidence dihitung MAKSIMAL SATU KALI,
 * bukan per frasa. Jadi "sudah pondasi, sudah ngecor, sudah cat" tetap 40,
 * bukan 120.
 */
export function analyzeSignal(text: string): ProjectSignalAnalysis {
  const haystack = (text ?? "").toLowerCase();
  const matchedPhrases: string[] = [];

  let score = 0;

  for (const kategori of KATEGORI_EVIDENCE) {
    const kena = kategori.frasa.filter((phrase) => haystack.includes(phrase));
    if (kena.length === 0) continue;
    // Semua frasa yang cocok tetap dicatat untuk audit...
    matchedPhrases.push(...kena);
    // ...tapi bobot kategori hanya dihitung satu kali.
    score += kategori.bobot;
  }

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
 * GERBANG DUA SYARAT:
 * (a) ada match ke salah satu grup frasa evidence GERBANG, DAN
 * (b) teks memuat minimal satu TOKEN KONSTRUKSI.
 *
 * Tanpa token konstruksi, teks apa pun bukan signal — betapapun skornya.
 * Ini yang menolak "Budget Kluadi 30 juta" dan "budget makan 20 juta".
 */
export function isProjectSignal(text: string): boolean {
  const haystack = (text ?? "").toLowerCase();

  // Syarat (b): minimal satu token konstruksi.
  const adaTokenKonstruksi = TOKEN_KONSTRUKSI.some((token) => haystack.includes(token));
  if (!adaTokenKonstruksi) return false;

  // Syarat (a): match ke salah satu grup frasa GERBANG.
  const adaFrasaGerbang = KATEGORI_EVIDENCE.some((kategori) => {
    if (!kategori.gerbang) return false;
    const skorSaja = kategori.frasaSkorSaja ?? [];
    return kategori.frasa.some(
      (phrase) => !skorSaja.includes(phrase) && haystack.includes(phrase),
    );
  });

  return adaFrasaGerbang;
}
