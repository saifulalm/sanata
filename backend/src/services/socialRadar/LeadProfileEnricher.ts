/**
 * Lead Profile Enricher — pengayaan profil prospek + ekstraksi kontak.
 *
 * Modul ini mengambil data profil (bio, nama, jumlah pengikut) dari hasil
 * scraping Social Radar, lalu:
 *
 * 1. **Mengekstrak nomor WhatsApp** dari bio, cuplikan komentar, dan URL
 *    eksternal memakai parser Indonesia. Hasil dinormalisasi ke format
 *    `628xxxxxxxxxx` supaya siap dipakai adapter WhatsApp.
 * 2. **Mengekstrak alamat email** dari sumber yang sama.
 * 3. **Mengklasifikasikan intensi lead** (`HOT_LEAD` / `ASKING_INFO` /
 *    `GENERAL_DISCUSSION`) dari kata kunci khas pasar Indonesia.
 *
 * Semua fungsi di sini murni (tanpa I/O) kecuali `enrichLeadProfile` yang
 * melakukan fetch profil — sisanya mudah diuji.
 */

/** Label intensi lead. */
export type LeadIntent =
  | "HOT_LEAD"
  | "ASKING_INFO"
  | "GENERAL_DISCUSSION";

/** Sumber profil. */
export type LeadSourceType = "POST_AUTHOR" | "COMMENTER";

/** Hasil parsing kontak dari satu sumber teks. */
export interface ExtractedContact {
  whatsapp: string | null;
  email: string | null;
}

/**
 * Kata kunci yang menandakan lead panas (niat beli/butuh produk).
 *
 * Dipakai bersama-sama (bukan OR-keras) supaya frasa umum seperti "saya cari"
 * tidak otomatis menjadi hot lead — butuh minimal dua sinyal kuat ATAU satu
 * sinyal kuat + satu sinyal pendukung.
 */
const HOT_LEAD_KEYWORDS: string[] = [
  "butuh",
  "mau beli",
  "mau pesan",
  "pesan",
  "bukarak",
  "punya",
  "toko",
  "kontraktor",
  "bekerja",
  "spesialis",
  "komisi",
  "gaji",
  "dibutuh",
  "melamar",
  "sewa",
  "beli",
  "harga borongan",
  "borongan",
];

/** Kata kunci yang menandakan prospek sedang menanyakan informasi. */
const ASKING_INFO_KEYWORDS: string[] = [
  "info",
  "harga",
  "rekomendasi",
  "rekomendasikan",
  "dimana",
  "di mana",
  "cari",
  "dimintai",
  "request",
  "tanya",
  "cek",
  "ada tidak",
  "ada gak",
  "gimana",
  "bagaimana",
  "berapa",
  "murah",
  "terbaik",
  "terbaiknya",
  "referensi",
  "review",
  "testimoni",
];

/**
 * Pola URL WhatsApp.
 *
 * Menangkap tiga bentuk yang umum dipakai orang Indonesia:
 * - `https://wa.me/628123456789`
 * - `https://api.whatsapp.com/send?phone=628123456789`
 * - `https://whatsapp.com/628123456789`
 */
const WA_URL_PATTERNS: RegExp[] = [
  /wa\.me\/(\d{9,15})/gi,
  /api\.whatsapp\.com\/send\?[^"'\s]*?phone=(\d{9,15})/gi,
  /whatsapp\.com\/(\d{9,15})/gi,
  /chat\.whatsapp\.com\/(\d{9,15})/gi,
];

/**
 * Pola nomor telepon Indonesia di dalam teks bebas.
 *
 * Menangkap:
 * - `081234567890`, `+628****6789`, `628123456789`
 * - nomor dengan spasi / tanda hubung: `0812-3456-7890`, `0812 3456 7890`
 *
 * Bentuk penulisan Indonesia selalu "grup 3-4-3" atau "4-4-3" dan
 * pemisah bisa berupa spasi, tanda hubung, atau keduanya. Pola lama memakai
 * grup tetap `(3)(3)(3)` sehingga tak pernah bisa menangkap `0812-3456-7890`
 * (grup 4-3-3) — nomor yang justru paling lazim ditulis orang. Pola baru
 * memakai satu grup digit bebas `\d` per posisi supaya semua pembagian
 * kelompok dikenali.
 *
 * Panjang divalidasi 9–15 digit (rentang operator Indonesia + internasional).
 */
const PHONE_PATTERN =
  /(?<!\d)(?:\+?62[\s-]?|0[\s-]?)?8(?:[\s-]?\d){7,12}(?!\d)/g;

/** Pola alamat email. */
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/**
 * Deteksi angka rupiah yang salah tangkap sebagai nomor telepon.
 *
 * MASALAH
 * ------
 * Pola nomor bebas menangkap angka panjang yang ditulis tanpa pemisah,
 * misalnya "800000000" (800 juta rupiah). Angka seperti ini sering
 * muncul di caption atau cuplikan konteks — hasilnya satu kontak
 * marketing PALSU masuk daftar prospek.
 *
 * PENANDA
 * -------
 * Nomor telepon Indonesia yang sah nyaris tak pernah berakhiran deretan
 * nol panjang. Jadi deretan nol di ekor (>= 6 digit) plus panjang total
 * >= 8 digit adalah ciri kuat angka bulat (harga, qty, budget), bukan
 * nomor telepon.
 *
 * Nomor yang ditulis dengan pemisah (spasi/tanda hubung) TIDAK ikut
 * disaring — "0812-000-0000" yang ditulis manusia tetap dianggap nomor.
 *
 * @param raw Teks hasil tangkapan pola nomor.
 * @returns `true` bila teks itu kemungkinan besar angka rupiah.
 */
function isLikelyRupiahAmount(raw: string): boolean {
  // Ada pemisah humanis → admin sengaja menulis nomor, bukan angka bulat.
  if (/[\s-]/.test(raw)) return false;

  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return false;

  const trailingZeros = /0+$/.exec(digits)?.[0].length ?? 0;
  return trailingZeros >= 6;
}

/**
 * Normalisasi nomor telepon mentah menjadi format WhatsApp Indonesia.
 *
 * Aturan:
 * - Buang semua karakter non-digit.
 * - `62...` → tetap `62...`.
 * - `0...` → ganti awalan `0` menjadi `62`.
 * - `8...` (tanpa awalan) → tambahkan `62`.
 * - Nomor non-Indonesia (tidak diawali 62/0) dibuang.
 * - Angka rupiah (mis. "800000000") dibuang — bukan nomor telepon.
 *
 * @returns Nomor dalam format `628xxx`, atau `null` bila tidak valid.
 */
export function normalizeIndonesianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (isLikelyRupiahAmount(raw)) return null;

  const digits = raw.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return null;

  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;

  return null;
}

/**
 * Mengekstrak nomor WhatsApp dan email dari sekumpulan teks.
 *
 * Semua input digabung jadi satu corpus lalu di-scan — sehingga nomor yang
 * terpecah di beberapa sumber tetap terdeteksi.
 */
export function extractContactInfo(
  sources: Array<string | null | undefined>
): ExtractedContact {
  const corpus = sources.filter(Boolean).join("\n");
  if (!corpus.trim()) return { whatsapp: null, email: null };

  let whatsapp: string | null = null;

  // Prioritas 1: URL WhatsApp eksplisit — ini yang paling reliable.
  for (const pattern of WA_URL_PATTERNS) {
    pattern.lastIndex = 0;
    const match = pattern.exec(corpus);
    if (match) {
      whatsapp = normalizeIndonesianPhone(match[1]);
      if (whatsapp) break;
    }
  }

  // Prioritas 2: pola nomor telepon bebas.
  if (!whatsapp) {
    PHONE_PATTERN.lastIndex = 0;
    let match = PHONE_PATTERN.exec(corpus);
    while (match) {
      const normalized = normalizeIndonesianPhone(match[0]);
      if (normalized) {
        whatsapp = normalized;
        break;
      }
      match = PHONE_PATTERN.exec(corpus);
    }
  }

  // Prioritas 3: URL WhatsApp juga bisa muncul sebagai `wa.me/62...` tanpa
  // skema http — sudah tertangkap pola `wa.me\/(\d+)`.

  let email: string | null = null;
  EMAIL_PATTERN.lastIndex = 0;
  const emailMatch = EMAIL_PATTERN.exec(corpus);
  if (emailMatch) email = emailMatch[0].toLowerCase();

  return { whatsapp, email };
}

/**
 * Menghitung skor intensi lead dari teks bio + komentar.
 *
 * Skor:
 * - +2 untuk setiap kata kunci "hot lead"
 * - +1 untuk setiap kata kunci "asking info"
 * - ≥4 → HOT_LEAD, ≥1 → ASKING_INFO, selain itu GENERAL_DISCUSSION.
 */
export function scoreLeadIntent(text: string | null | undefined): {
  intent: LeadIntent;
  score: number;
  matched: string[];
} {
  const haystack = (text ?? "").toLowerCase();
  if (!haystack.trim()) {
    return { intent: "GENERAL_DISCUSSION", score: 0, matched: [] };
  }

  const matched: string[] = [];
  let score = 0;

  for (const keyword of HOT_LEAD_KEYWORDS) {
    if (haystack.includes(keyword)) {
      score += 2;
      matched.push(keyword);
    }
  }

  for (const keyword of ASKING_INFO_KEYWORDS) {
    if (haystack.includes(keyword)) {
      score += 1;
      matched.push(keyword);
    }
  }

  const intent: LeadIntent =
    score >= 4 ? "HOT_LEAD" : score >= 1 ? "ASKING_INFO" : "GENERAL_DISCUSSION";

  return { intent, score, matched };
}

/** Data profil mentah hasil scraping, sebelum dienrich. */
export interface RawLeadProfile {
  platform: string;
  username: string;
  fullName?: string | null;
  profileUrl?: string | null;
  bioText?: string | null;
  externalUrl?: string | null;
  followersCount?: number | null;
  contextSnippet?: string | null;
  sourceType?: LeadSourceType;
  sourcePostId?: string | null;
}

/** Hasil enrichment — siap disimpan ke `ScrapedLeadProfile`. */
export interface EnrichedLeadProfile extends RawLeadProfile {
  extractedWhatsapp: string | null;
  extractedEmail: string | null;
  intentLabel: LeadIntent;
  intentScore: number;
  notes: string;
}

/**
 * Sumber teks yang boleh dipindai untuk mencari kontak.
 *
 * Pemisahan ini penting: pada jalur riset, cuplikan konteks = isi artikel.
 * Deskripsi berita sering memuat nomor redaksi atau customer service —
 * kalau ikut dipindai, satu kontak palsu dibuat dari nomor newsroom.
 */
export type ContactSource = "bio" | "snippet" | "externalUrl";

/**
 * Meng enriching satu profil mentah menjadi profil siap simpan.
 *
 * Sumber ekstraksi kontak: bio, cuplikan konteks (post/komentar), dan
 * URL eksternal. Ketiganya digabung agar nomor yang hanya muncul di satu
 * sumber tetap terdeteksi.
 *
 * @param raw Profil mentah.
 * @param contactSources Sumber yang boleh dipindai untuk kontak.
 *   Default = ketiga sumber (perilaku lama). Jalur riset memakai
 *   `["bio", "externalUrl"]` — isi artikel (`snippet`) tak pernah dipindai.
 */
export function enrichLeadProfile(
  raw: RawLeadProfile,
  contactSources: ContactSource[] = ["bio", "snippet", "externalUrl"]
): EnrichedLeadProfile {
  const sumberKontak: Array<string | null | undefined> = [];
  if (contactSources.includes("bio")) sumberKontak.push(raw.bioText);
  if (contactSources.includes("snippet")) sumberKontak.push(raw.contextSnippet);
  if (contactSources.includes("externalUrl")) sumberKontak.push(raw.externalUrl);

  const contact = extractContactInfo(sumberKontak);

  const intentResult = scoreLeadIntent(
    [raw.contextSnippet, raw.bioText].filter(Boolean).join(" ")
  );

  const notesParts: string[] = [];
  if (intentResult.matched.length > 0) {
    notesParts.push(`Kata kunci: ${intentResult.matched.join(", ")}`);
  }
  notesParts.push(`Skor intensi: ${intentResult.score}`);

  return {
    ...raw,
    sourceType: raw.sourceType ?? "POST_AUTHOR",
    extractedWhatsapp: contact.whatsapp,
    extractedEmail: contact.email,
    intentLabel: intentResult.intent,
    intentScore: intentResult.score,
    notes: notesParts.join(" — "),
  };
}

/**
 * Menentukan apakah sebuah lead layak untuk follow-up WhatsApp.
 *
 * Syarat: punya nomor WhatsApp dan status masih PENDING.
 */
export function isWhatsappFollowupCandidate(lead: {
  extractedWhatsapp: string | null;
  followupStatus: string;
}): boolean {
  return Boolean(lead.extractedWhatsapp) && lead.followupStatus === "PENDING";
}
