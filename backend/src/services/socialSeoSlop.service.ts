/**
 * Deteksi "AI slop" pada caption media sosial.
 *
 * YANG DINYATAKAN DI SINI: ini heuristik, bukan klasifikasi sempurna.
 * Yang ia tangkap adalah pola generik yang terdokumentasi (riset 50 sumber),
 * bukan menilai caption secara estetis.
 *
 * Modul murni — tanpa LLM, tanpa jaringan, tanpa database — supaya bisa
 * diuji tanpa layanan apa pun dan hasilnya deterministik.
 */

export type SlopLevel = "bersih" | "perlu-perhatian" | "generik";

export interface SlopFinding {
  id: string;
  label: string;
  message: string;
}

export interface SlopResult {
  level: SlopLevel;
  score: number;
  findings: SlopFinding[];
  flagged: boolean;
}

/** Pembuka generik yang sering dipakai caption AI. */
const OPENING_GENERIC = [
  "here's what nobody tells you",
  "heres what nobody tells you",
  "everyone knows",
  "in today's world",
  "in todays world",
  "you won't believe",
  "you wont believe",
  "let that sink in",
  "this changes everything",
  "wait until you see",
];

/** Frasa filler khas caption AI. */
const GENERIC_PHRASES = [
  "dalam dunia konstruksi yang semakin berkembang",
  "di era yang semakin modern",
  "tak pernah mengecewakan",
  "tidak pernah mengecewakan",
  "solusi terbaik untuk",
  "layanan unggulan kami",
  "kami hadir untuk membantu",
  "bersama-sama kita wujudkan",
  "mari kita wujudkan",
  "komitmen kami terhadap",
];

/** Nama kota Indonesia — dipakai sebagai sinyal detail spesifik. */
const KOTA = [
  "jakarta", "bandung", "surabaya", "medan", "makassar", "semarang", "yogyakarta",
  "sleman", "bogor", "depok", "tangerang", "bekasi", "karawang", "cikarang",
  "purwakarta", "sumedang", "garut", "sukabumi", "ciamis", "denpasar", "badung",
  "gianyar", "mojokerto", "malang", "kediri", "gresik", "sidoarjo", "solo",
  "surakarta", "karanganyar", "sragen", "bantul", "kulon progo", "kebumen",
  "purworejo", "magentang",
];

/** Objek bangunan — sinyal detail spesifik. */
const OBJEK_BANGUNAN = [
  "dapur", "kamar", "atap", "pondasi", "lantai", "denah", "keramik", "plafon",
  "ruang", "dinding", "semen", "bata", "mandor", "tukang", "beton", "pintu",
  "jendela", "garasi", "teras", "tangga", "pembongkaran",
];

/** Kata filler generik — dipakai untuk deteksi "terlalu kaku". */
const KATA_FILLER = [
  "yang", "dengan", "untuk", "dari", "pada", "adalah", "akan", "dapat",
  "telah", "sudah", "hingga", "serta", "juga", "atau", "dalam",
];

function normalisasi(text: string): string {
  return (text ?? "").toLowerCase().trim();
}

/** Menghitung token unik dari teks. */
function tokenize(text: string): string[] {
  return normalisasi(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Menghitung kemiripan token (Jaccard) dua teks. */
function similaritasToken(a: string, b: string): number {
  const setA = new Set(tokenize(a));
  const setB = new Set(tokenize(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let irisan = 0;
  for (const token of setA) {
    if (setB.has(token)) irisan += 1;
  }
  return irisan / (setA.size + setB.size - irisan);
}

/** Mendeteksi apakah teks punya minimal satu detail spesifik. */
function punyaDetailSpesifik(text: string): boolean {
  const haystack = normalisasi(text);
  // Angka (termasuk nominal).
  if (/\d/.test(haystack)) return true;
  // Nominal rupiah.
  if (/\b(rp|rupiah|jt|juta|miliar|ribu)\b/.test(haystack)) return true;
  // Kota.
  if (KOTA.some((kota) => haystack.includes(kota))) return true;
  // Objek bangunan.
  if (OBJEK_BANGUNAN.some((objek) => haystack.includes(objek))) return true;
  return false;
}

/** Deteksi caption generik. */
export function detectSlop(
  caption: string,
  options?: { bestPreviousCaptions?: string[] }
): SlopResult {
  const haystack = normalisasi(caption);
  const findings: SlopFinding[] = [];

  if (!haystack) {
    return { level: "bersih", score: 0, findings: [], flagged: false };
  }

  // 1. Pembuka generik.
  const opening = OPENING_GENERIC.find((frasa) => haystack.includes(frasa));
  if (opening) {
    findings.push({
      id: "openingGeneric",
      label: "Pembuka generik",
      message: `Caption dibuka dengan pola generik "${opening}". Pembuka seperti ini mudah dikenali pembaca sebagai caption AI.`,
    });
  }

  // 2. Frasa filler AI.
  const filler = GENERIC_PHRASES.find((frasa) => haystack.includes(frasa));
  if (filler) {
    findings.push({
      id: "genericPhrase",
      label: "Frasa filler AI",
      message: `Caption memuat frasa generik "${filler}". Ganti dengan detail khusus proyek Anda.`,
    });
  }

  // 3. Tanpa detail spesifik.
  if (!punyaDetailSpesifik(caption)) {
    findings.push({
      id: "noSpecificDetail",
      label: "Tanpa detail spesifik",
      message:
        "Caption tak memuat angka, nominal, nama kota, atau objek bangunan. Tambahkan satu detail nyata agar tak bisa dipakai bisnis lain.",
    });
  }

  // 4. Terlalu mirip post terbaik sebelumnya.
  const pembanding = options?.bestPreviousCaptions ?? [];
  const palingMirip = pembanding.reduce(
    (maks, teks) => Math.max(maks, similaritasToken(caption, teks)),
    0
  );
  if (palingMirip >= 0.8) {
    findings.push({
      id: "tooUniform",
      label: "Terlalu mirip post sebelumnya",
      message: `Caption hamper identik dengan post terbaik sebelumnya (kemiripan ${Math.round(palingMirip * 100)}%). Posting caption yang sama berulang menurunkan engagement.`,
    });
  }

  // 5. Terlalu kaku saat dibaca aloud.
  const token = tokenize(caption);
  const jumlahKata = token.length;
  const kataFiller = token.filter((t) => KATA_FILLER.includes(t)).length;
  const rasioFiller = jumlahKata > 0 ? kataFiller / jumlahKata : 0;
  const kalimatTerlaluPanjang = jumlahKata > 40;
  if (kalimatTerlaluPanjang || rasioFiller >= 0.45) {
    findings.push({
      id: "tooFormal",
      label: "Terlalu kaku",
      message:
        "Caption terlalu panjang atau terlalu banyak kata penghubung — caption sulit dibaca keras-keras.",
    });
  }

  // Skor: tiap temuan menyumbang bobot yang sama.
  const BOBOT_PER_TEMUAN = 25;
  const score = Math.min(100, findings.length * BOBOT_PER_TEMUAN);

  const level: SlopLevel =
    findings.length >= 3 ? "generik" : findings.length >= 1 ? "perlu-perhatian" : "bersih";

  return {
    level,
    score,
    findings,
    flagged: findings.length >= 2,
  };
}
