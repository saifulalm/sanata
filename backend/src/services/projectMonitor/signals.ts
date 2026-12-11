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
  /**
   * Kategori ini HANYA jadi penanda gerbang bila teks juga memuat salah
   * satu PENANDA_ANGGARAN (lihat isProjectSignal).
   *
   * Dipakai untuk RENCANA_UMUM: frasa "bangun rumah" terlalu umum untuk
   * jadi gerbang mentah, tapi kalau teksnya juga menyebut anggaran atau
   * ukuran (juta, luas, lantai, dst) itu lead proyek yang nyata.
   */
  gerbangDenganPenanda?: boolean;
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
  // Orangnya yang sedang membangun — lead proyek yang konkret.
  "saya bangun", "bangun ruko",
  // "proyek" hanya sah bila digabung konteks konstruksi; kata "proyek"
  // sendiri bukan token objek (lihat TOKEN_KONSTRUKSI).
  "proyek bangun", "proyek renovasi",
];

/**
 * Frasa umum yang menaikkan skor, dan HANYA jadi penanda gerbang bila
 * teks sekaligus menyebut penanda anggaran/ukuran.
 *
 * "bangun rumah" muncul di mana-maja — termasuk artikel berita dan
 * judul video. Kalau frasa ini menjadi penanda gerbang mentah, setiap
 * berita konstruksi jadi prospek. Tapi kalau teksnya sekaligus menyebut
 * anggaran ("budget 300 juta", "luas 100 m2"), itu lead proyek NYATA.
 */
const RENCANA_UMUM: string[] = ["bangun rumah", "bikin rumah", "bangun baru", "rumah baru"];

/** Frasa rencana umum yang murni generik — tak pernah jadi penanda gerbang. */
const RENCANA_UMUM_GENERIK: string[] = ["rumah kekurangan"];

/**
 * Penanda orang yang menawarkan jasa konstruksi.
 *
 * Frasa "jasa bangun" / "jasa renovasi" adalah gerbang: orang yang
 * menawarkan jasa memang sedang mengerjakan proyek, dan menyebutnya
 * biasanya digabung dengan objek bangunan ("jasa bangun rumah borongan").
 */
const JASA_KONSTRUKSI: string[] = [
  "jasa bangun", "jasa renovasi", "kami terima bangun", "menerima bangun",
];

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
const MENYEBUT_ANGGARAN: string[] = ["juta", "jt", "miliar", "lantai", "m2", "m²", "meter"];

/** Penanda negatif — bukan orang yang sedang membangun. */
const PENANDA_NEGATIF: string[] = [
  "rencana tahun depan", "mungkin someday", "someday", "canva", "properti",
  "buku", "novel", "resep", "tutorial photoshop",
];

/**
 * Penanda konten INSTRUKSIONAL — orang sedang membaca/membagikan
 * tutorial, bukan sedang membangun.
 *
 * "10 tips bangun rumah murah untuk inception" bukan lead: yang bicara
 * adalah penulis artikel.
 *
 * Hanya KATA NOMINA FIRMATANG yang boleh jadi penanda: "tips",
 * "panduan", "tutorial", "checklist", "contoh". Kata "cara" dan
 * "aplikasi" sengaja DIHAPUS — keduanya bukan penanda artikel yang
 * andal: "Cara saya bangun rumah" adalah lead orang yang sedang
 * membangun, dan "Aplikasi epoxy lantai untuk renovasi kamar" adalah
 * orang yang sedang mengerjakan proyek.
 */
const PENANDA_INSTRUKSIONAL: string[] = [
  "tips", "panduan", "tutorial", "checklist", "contoh", "ide ",
];

/**
 * Penanda anggaran/ukuran — menyatakan angka ongkos atau dimensi bangunan.
 *
 * Dipakai sebagai syarat tambahan untuk frasa RENCANA_UMUM: "bangun
 * rumah" + "300 juta" = lead proyek nyata; "bangun rumah" sendirian
 * = judul artikel.
 */
const PENANDA_ANGGARAN: string[] = [
  "budget", "borongan", "anggaran", "rencana biaya", "juta", "jt", "miliar",
  "milyar", "luas", "luas tanah", "m2", "m²", "meter", "rupiah", "angsuran",
  "perkiraan",
  // "lantai" = penyebutan jumlah lantai, termasuk penanda ukuran menurut
  // Spec §6.1 ("2 lantai", "120 m2"). Tanpa ini, "Bangun rumah 2 lantai"
  // ikut ter-reject karena "bangun rumah" butuh penanda anggaran/ukuran.
  "lantai",
];

/**
 * Penanda anggaran yang perlu batas kata saat dicocokkan.
 *
 * "jt" jangan sampai nyangkut di kata lain, dan "m²" TIDAK boleh memakai
 * batas kata: superscript dua bukan karakter kata dalam Regex, sehingga
 * pola "\bm²\b" tak pernah cocok — "m²" karena itu dicocokkan polos.
 *
 * "m2" juga dicocokkan POLOS (tan'spa batas kata) supaya "100m2" dan
 * "100 m2" diperlakukan sama. "harga" tidak ada di sini karena "harga"
 * bukan lagi penanda anggaran.
 */
const PENANDA_ANGGARAN_BATAS_KATA: string[] = [
  "jt", "juta", "luas", "meter", "lantai",
];

/**
 * TOKEN KONSTRUKSI — kata kunci yang menandai adanya objek bangunan.
 *
 * Tanpa salah satu token ini, teks dianggap BUKAN signal walaupun
 * skornya tinggi. Ini yang menolak false-positive seperti
 * "Budget Kluadi 30 juta" atau "budget makan 20 juta": frasa evidence
 * bisa cocok, tapi tidak ada objek bangunan yang dibicarakan.
 *
 * Token ini WAJIB objek/konteks konstruksi — BUKAN kata kerja. "bangun"
 * dan "renovasi" sengaja TIDAK ada di sini: keduanya sudah merupakan
 * frasa gerbang, sedangkan sebagai token akan membuat "Renovasi bridal
 * makeup studio" terbaca sebagai signal.
 *
 * Token pendek ("lantai", "atap", "jt", "meter") dicocokkan dengan
 * batas kata supaya tidak nyangkut di kata lain ("lantai mobil",
 * "menyatap", "diameter").
 */
const TOKEN_KONSTRUKSI: string[] = [
  "rumah", "kamar", "dapur", "atap", "pondasi", "lantai", "denah", "keramik",
  "plafon", "ruang", "dinding", "semen", "bata", "mandor", "tukang", "beton",
  // "proyek" SENGAJA TIDAK ada di sini: kata itu generik dan sering dipakai
  // di luar konstruksi ("proyek software", "proyek aplikasi"), sehingga
  // sebagai token objek ia memancing pesan WA ke orang yang salah.
  // Frasa "proyek bangun" / "proyek renovasi" tetap sah sebagai evidence.
  "bongkar", "pembongkaran", "luas tanah", "rubble", "gudang",
  "pabrik", "perumers", "kitchen", "toilet", "ruko",
];

/**
 * Kata kendaraan — "lantai" yang diikuti salah satu kata ini BUKAN objek
 * bangunan, melainkan lantai kendaraan ("lantai mobil", "lantai truck",
 * "lantai bus"). Token "lantai" tetap dipakai, tapi dikecualikan untuk
 * kombinasi ini supaya "Renovasi lantai mobil" tak terbaca sebagai signal.
 */
const KATA_KENDARAAN: string[] = [
  "mobil", "truck", "truk", "bus", "motor", "van", "kereta", "sepeda",
  "pesawat",
];

/**
 * Token yang perlu batas kata (\b) saat dicocokkan.
 *
 * Tanpa batas kata, "lantai" akan nyangkut di "lantai mobil", "atap" di
 * "menyatap", dan "meter" di "diameter".
 */
const TOKEN_BATAS_KATA: string[] = [
  "lantai", "atap", "jt", "meter", "bata", "semen", "beton", "ruang",
];

/**
 * Mencocokkan token konstruksi dengan batas kata bila tokennya pendek.
 *
 * Token panjang (mis. "rumah", "perummers") tak perlu batas kata karena
 * tidak pernah jadi bagian dari kata lain yang relevan.
 */
function adaTokenKonstruksi(haystack: string): boolean {
  return TOKEN_KONSTRUKSI.some((token) => {
    // "lantai" hanya sah bila bukan lantai kendaraan ("lantai mobil").
    if (token === "lantai") {
      const polaKendaraan = KATA_KENDARAAN.map(escapeRegExp).join("|");
      return new RegExp(`\\blantai\\b(?!\\s+(?:${polaKendaraan})\\b)`).test(haystack);
    }
    if (TOKEN_BATAS_KATA.includes(token)) {
      return new RegExp(`\\b${escapeRegExp(token)}\\b`).test(haystack);
    }
    return haystack.includes(token);
  });
}

/** Meloloskan karakter Regex yang mungkin muncul di token. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Mendeteksi konten instruksional (tips/panduan/tutorial/checklist/contoh).
 *
 * Kata pendek dicocokkan dengan batas kata supaya "ide" tak menabrak
 * kata lain.
 */
function adaPenandaInstruksional(haystack: string): boolean {
  return PENANDA_INSTRUKSIONAL.some((penanda) => {
    const token = penanda.trim();
    if (penanda.endsWith(" ")) return haystack.includes(penanda);
    if (token.length <= 6) {
      return new RegExp(`\\b${escapeRegExp(token)}\\b`).test(haystack);
    }
    return haystack.includes(penanda);
  });
}

/** Mendeteksi penyebutan anggaran atau ukuran bangunan. */
function adaPenandaAnggaran(haystack: string): boolean {
  return PENANDA_ANGGARAN.some((penanda) => {
    if (PENANDA_ANGGARAN_BATAS_KATA.includes(penanda)) {
      return new RegExp(`\\b${escapeRegExp(penanda)}\\b`).test(haystack);
    }
    return haystack.includes(penanda);
  });
}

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
    // 35 (bukan 25): "minat renovasi dapur" hanya cocok satu kategori
    // evidence → 25 < ambang 30 → GENERAL_DISCUSSION → isProjectSignal
    // false → signal tak pernah tersimpan. Dengan 35, "renovasi" +
    // pertanyaan biaya mencapai ASKING_INFO (≥30).
    bobot: 35,
    frasa: RENCANA_KONKRET,
    // "budget" hanya menaikkan skor, bukan penanda gerbang.
    frasaSkorSaja: ["budget"],
    gerbang: true,
  },
  // RENCANA_UMUM HANYA jadi gerbang bila teks juga menyebut anggaran/ukuran.
  {
    nama: "RENCANA_UMUM",
    bobot: 25,
    frasa: RENCANA_UMUM,
    gerbang: false,
    gerbangDenganPenanda: true,
  },
  // Frasa rencana yang murni generik — tak pernah jadi gerbang.
  { nama: "RENCANA_UMUM_GENERIK", bobot: 25, frasa: RENCANA_UMUM_GENERIK, gerbang: false },
  { nama: "MINTA_BANTUAN", bobot: 15, frasa: MINTA_BANTUAN, gerbang: true },
  // Penawaran jasa konstruksi = gerbang: orangnya memang sedang mengerjakan
  // proyek nyata, meski menyebutnya lewat frasa umum ("jasa bangun").
  { nama: "JASA_KONSTRUKSI", bobot: 15, frasa: JASA_KONSTRUKSI, gerbang: true },
  // MINTA_BANTUAN_UMUM juga TIDAK jadi gerbang — hanya menaikkan skor.
  { nama: "MINTA_BANTUAN_UMUM", bobot: 15, frasa: MINTA_BANTUAN_UMUM, gerbang: false },
  { nama: "MENYEBUT_ANGGARAN", bobot: 15, frasa: MENYEBUT_ANGGARAN, gerbang: false },
  { nama: "PENANDA_NEGATIF", bobot: -20, frasa: PENANDA_NEGATIF, gerbang: false },
];

/**
 * Penanda orang yang memiliki proyek (bukan kontraktor).
 *
 * "punya rumah" wajib ada: kalimat "Punya rumah di Bekasi, minat renovasi
 * dapur" adalah pemilik proyek yang jelas, tapi frasa "rumah saya" tak cocok
 * sehingga sebelumnya jatuh ke KOMENTATOR.
 *
 * Frasa permintaan ("butuh mandor", "cari tukang") juga masuk daftar ini —
 * orang yang MENCARI tukang adalah pemilik proyek, bukan kontraktor.
 */
const PEMILIK_PROYEK = [
  "rumah saya", "tanah saya", "bangun rumah saya", "renovasi rumah saya",
  "rumah orang tua", "rumah nenek", "rumah ibu",
  "punya rumah", "rumah ku", "rumah ane", "rumah kami",
  "tanah ku", "tanah ane", "tanah kami",
  "butuh mandor", "cari mandor", "butuh borongan", "cari borongan",
  "butuh tukang", "cari tukang",
];

/**
 * Penanda orang yang MENAWARKAN jasa konstruksi.
 *
 * Frasa di sini tak ambigu — "jasa bangun", "kami terima bangun", "saya
 * kontraktor" semuanya menyatakan ACIK SEDANG MENYEDIAKAN jasa.
 */
const KONTRAKTOR_PENAWAR = [
  "jasa bangun", "jasa renovasi", "kami terima bangun", "menerima bangun",
  "portofolio", "proyek kami", "saya kontraktor",
];

/**
 * Frasa AMBIGU — bisa berarti "saya menyediakan" ATAU "saya mencari".
 *
 * "mandor" dan "borongan" masuk sini, bukan ke daftar penawar: "Butuh
 * mandor untuk bangun rumah 2 lantai" adalah pemilik proyek yang sedang
 * MENCARI mandor — justru target utama Sanata — bukan kontraktor.
 */
const KONTRAKTOR_AMBIGU = ["mandor", "borongan"];

/**
 * Konteks penawaran — syarat agar frasa ambigu dibaca sebagai tawaran.
 *
 * Tanpa salah satu frasa ini, kemunculan "mandor"/"borongan" dibaca sebagai
 * permintaan, bukan tawaran.
 */
const KONTRAKTOR_KONTEKS = [
  "saya mandor", "mandor berpengalaman", "mandor profesional", "saya borongan",
  "borongan mulai", "kami borongan", "kami terima", "menerima bangun",
  "saya terima", "saya kontraktor", "jasa ", "portofolio", "proyek kami",
  "layanan kami",
];

/**
 * Permintaan jasa — menang atas frasa ambigu.
 *
 * "Butuh mandor berpengalaman" adalah pemilik yang mencari, bukan
 * kontraktor yang menawarkan. Permintaan harus diperiksa SEBELUM konteks
 * penawaran.
 */
const PERMINTAAN_JASA = [
  "butuh mandor", "cari mandor", "butuh borongan", "cari borongan",
  "butuh tukang", "cari tukang", "mencari mandor", "mencari tukang",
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
  "sleman", "bogor", "depok", "tangerang", "bekasi", "karawang",
  "cikarang", "purwakarta", "sumedang", "garut", "sukabumi", "ciamis",
  "nusa dua", "badung", "gianyar", "denpasar", "mojokerto", "malang", "kediri",
  "gresik", "sidoarjo", "solo", "surakarta", "karanganyar", "sragen",
  "bantul", "kulon progo", "kebumen", "purworejo", "magentang",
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
  const adaPenawar = KONTRAKTOR_PENAWAR.some((p) => haystack.includes(p));
  const adaAmbig = KONTRAKTOR_AMBIGU.some((p) => haystack.includes(p));
  const adaKonteks = KONTRAKTOR_KONTEKS.some((p) => haystack.includes(p));
  const adaPermintaan = PERMINTAAN_JASA.some((p) => haystack.includes(p));
  // Permintaan menang atas frasa ambigu.
  if (adaPenawar || (adaAmbig && adaKonteks && !adaPermintaan)) {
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
 * GERBANG TIGA SYARAT:
 * (a) ada match ke salah satu grup frasa evidence GERBANG, DAN
 * (b) teks memuat minimal satu TOKEN KONSTRUKSI, DAN
 * (c) teks BUKAN konten instruksional (tips/cara/panduan/tutorial).
 *
 * Tanpa token konstruksi, teks apa pun bukan signal — betapapun skornya.
 * Ini yang menolak "Budget Kluadi 30 juta" dan "budget makan 20 juta".
 *
 * Syarat (c) menolak konten bacaan/bagikan: "10 tips bangun rumah murah
 * untuk pemula" bukan lead, begitu juga "Panduan lengkap membangun
 * rumah dari pondasi sampai atap".
 *
 * Frasa RENCANA_UMUM ("bangun rumah") HANYA menjadi gerbang bila teks
 * sekaligus menyebut penanda anggaran/ukuran — jadi "Budget bangun rumah
 * 300 juta" tetap signal, sedangkan "rencana bangun rumah" saja tidak.
 */
export function isProjectSignal(text: string): boolean {
  const haystack = (text ?? "").toLowerCase();

  // Syarat (c): konten instruksional bukan signal.
  if (adaPenandaInstruksional(haystack)) return false;

  // Syarat (b): minimal satu token konstruksi.
  if (!adaTokenKonstruksi(haystack)) return false;

  // Syarat (a): match ke salah satu grup frasa GERBANG.
  const adaAnggaran = adaPenandaAnggaran(haystack);
  const adaFrasaGerbang = KATEGORI_EVIDENCE.some((kategori) => {
    const skorSaja = kategori.frasaSkorSaja ?? [];
    const kena = kategori.frasa.filter(
      (phrase) => !skorSaja.includes(phrase) && haystack.includes(phrase),
    );
    if (kena.length === 0) return false;
    if (kategori.gerbang) return true;
    // Kategori gerbang bersyarat: butuh penanda anggaran/ukuran.
    if (kategori.gerbangDenganPenanda) return adaAnggaran;
    return false;
  });

  return adaFrasaGerbang;
}
