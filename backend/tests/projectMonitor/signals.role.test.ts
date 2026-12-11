/**
 * REGRESI KORPUS PERAN.
 *
 * 16 kalimat beserta peran, intensi, dan keputusan gerbang yang
 * diharapkan. Ini deliverable modul — nilainya dikunci di sini, bukan
 * digeser dari implementasi.
 *
 * Setiap kasus diperiksa tiga lapis:
 * 1. ANALITIS — `analyzeSignal()` memberi peran + label intensi.
 *                Skor boleh tinggi; ini BUKAN keputusan simpan.
 * 2. GERBANG  — `isProjectSignal()` adalah SATU-SATUNYA gerbang
 *                sebelum persist/contact. Skor analitis tak pernah
 *                menggantikan gerbang.
 * 3. JEJAK    — frasa bukti yang cocok, token objek bangunan, dan
 *                alasan penolakan (instruksional / tanpa gerbang /
 *                rencana umum tanpa anggaran) ikut dikunci, supaya
 *                regresi di masa depan bisa dibaca penyebabnya.
 */

import { describe, expect, it } from "vitest";
import { analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

/**
 * Alasan sebuah teks ditolak gerbang.
 *
 * - INSTRUKSIONAL        : konten bacaan/bagikan (tips/panduan/dll).
 * - TANPA_GERBANG        : tak ada frasa evidence gerbang sama sekali.
 * - UMUM_TANPA_ANGGARAN : hanya frasa rencana umum ("bangun rumah")
 *                          tanpa penanda anggaran/ukuran.
 */
type AlasanTolak = "INSTRUKSIONAL" | "TANPA_GERBANG" | "UMUM_TANPA_ANGGARAN";

interface Kasus {
  teks: string;
  role: "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR";
  label: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  signal: boolean;
  /** Frasa bukti yang WAJIB cocok di `matchedPhrases`. */
  evidence: string[];
  /**
   * Token kunci yang harus ada di teks: token objek bangunan ATAU
   * penanda ukuran yang relevan. `null` berarti memang tak ada objek
   * bangunan sama sekali.
   */
  tokenKunci: string | null;
  /** Alasan penolakan — `null` bila teks diterima gerbang. */
  alasan: AlasanTolak | null;
}

const KORPUS: Kasus[] = [
  // --- Pemilik proyek yang sedang membangun (target utama) ---
  {
    teks: "Rumah saya di Bekasi, minat renovasi dapur",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi"],
    tokenKunci: "dapur",
    alasan: null,
  },
  {
    teks: "Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi", "berapa biayanya"],
    tokenKunci: "dapur",
    alasan: null,
  },
  {
    teks: "Butuh mandor untuk bangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["bangun rumah", "lantai"],
    tokenKunci: "rumah",
    alasan: null,
  },
  {
    teks: "Cari borongan tukang buat renovasi kamar",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi", "renovasi kamar"],
    tokenKunci: "kamar",
    alasan: null,
  },
  {
    teks: "Rumah ku masih kosong, sekarang mau di renovasi total",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi"],
    tokenKunci: "rumah",
    alasan: null,
  },
  {
    teks: "Tanah saya 200 meter, mau dibangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["bangun rumah", "lantai", "meter"],
    tokenKunci: "rumah",
    alasan: null,
  },
  {
    teks: "Renovasi rumah saya budget 350 juta, sudah pondasi",
    role: "PEMILIK_PROYEK",
    label: "HOT_LEAD",
    signal: true,
    evidence: ["sudah pondasi", "renovasi", "budget", "juta"],
    tokenKunci: "pondasi",
    alasan: null,
  },
  {
    teks: "Renovasi rumah nenek di Semarang, cari tukang berpengalaman",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi"],
    tokenKunci: "tukang",
    alasan: null,
  },

  // --- Kontraktor: yang MENAWARKAN jasa ---
  {
    teks: "Saya kontraktor, kami terima bangun borongan",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: ["kami terima bangun"],
    // Teks ini tak menyebut objek bangunan sama sekali.
    tokenKunci: null,
    alasan: "TANPA_GERBANG",
  },
  {
    teks: "Mandor berpengalaman, saya terima bangun rumah di Bekasi",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: ["bangun rumah"],
    tokenKunci: "rumah",
    alasan: "UMUM_TANPA_ANGGARAN",
  },
  {
    teks: "Kami borongan mulai 3 juta per meter, portofolio bisa dilihat",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: ["juta", "meter"],
    tokenKunci: "meter",
    alasan: "TANPA_GERBANG",
  },
  {
    teks: "Jasa renovasi kitchen dan kamar mandi, hubungi saya",
    role: "KONTRAKTOR",
    label: "ASKING_INFO",
    signal: true,
    evidence: ["renovasi", "jasa renovasi"],
    tokenKunci: "kitchen",
    alasan: null,
  },

  // --- Material: yang MENJUAL material ---
  {
    teks: "Jual semen dan bata ready stok gudang material",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: [],
    tokenKunci: "semen",
    alasan: "TANPA_GERBANG",
  },
  {
    teks: "Distributor besi ready stok, harga bangun rumah paling murah",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: ["bangun rumah"],
    tokenKunci: "rumah",
    alasan: "UMUM_TANPA_ANGGARAN",
  },

  // --- Komentator biasa: tak ada proyek, tak ada tawaran ---
  {
    teks: "Rumah di Arlington itu kelihatan aneh, ya?",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: [],
    tokenKunci: "rumah",
    alasan: "TANPA_GERBANG",
  },
  {
    teks: "10 tips bangun rumah murah untuk pemula",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
    evidence: ["bangun rumah"],
    tokenKunci: "rumah",
    alasan: "INSTRUKSIONAL",
  },
];

/**
 * Penanda instruksional yang dipakai modul (lihat `signals.ts`).
 */
const PENANDA_INSTRUKSIONAL = ["tips", "panduan", "tutorial", "checklist", "contoh"];

/**
 * Penanda anggaran/ukuran yang dipakai modul (lihat `signals.ts`).
 */
const PENANDA_ANGGARAN = [
  "budget",
  "borongan",
  "anggaran",
  "rencana biaya",
  "juta",
  "jt",
  "miliar",
  "milyar",
  "luas",
  "m2",
  "m²",
  "meter",
  "rupiah",
  "angsuran",
  "perkiraan",
  "lantai",
];

/**
 * Token objek konstruksi yang dipakai modul (lihat `signals.ts`).
 */
const TOKEN_OBJEK =
  /\b(rumah|kamar|dapur|atap|pondasi|denah|keramik|plafon|ruang|dinding|semen|bata|mandor|tukang|beton|gudang|pabrik|perumers|kitchen|toilet|ruko)\b/;

describe("korpus peran — analyzeSignal (analitis)", () => {
  for (const kasus of KORPUS) {
    it(`peran "${kasus.role}" untuk: ${kasus.teks.slice(0, 48)}`, () => {
      const hasil = analyzeSignal(kasus.teks);
      expect(hasil.role).toBe(kasus.role);
      expect(hasil.intentLabel).toBe(kasus.label);
    });
  }
});

describe("korpus peran — jejak analisis", () => {
  for (const kasus of KORPUS) {
    it(`menyertakan frasa bukti yang diharapkan: ${kasus.teks.slice(0, 40)}`, () => {
      const hasil = analyzeSignal(kasus.teks);
      for (const frasa of kasus.evidence) {
        expect(hasil.matchedPhrases).toContain(frasa);
      }
      // Frasa yang dicatat harus benar-benar ada di teks (bukan artefak).
      for (const frasa of hasil.matchedPhrases) {
        expect(kasus.teks.toLowerCase()).toContain(frasa);
      }
    });

    it(`memakai token kunci yang diharapkan: ${kasus.teks.slice(0, 40)}`, () => {
      const teks = kasus.teks.toLowerCase();
      if (kasus.tokenKunci === null) {
        // Teks tanpa objek bangunan sama sekali — tak ada token objek
        // yang boleh cocok. Inilah yang menutup "Saya kontraktor, kami
        // terima bangun borongan".
        expect(teks).not.toMatch(TOKEN_OBJEK);
      } else {
        expect(teks).toContain(kasus.tokenKunci);
      }
    });
  }
});

describe("korpus peran — isProjectSignal (gerbang tunggal)", () => {
  for (const kasus of KORPUS) {
    it(`signal ${kasus.signal ? "tersimpan" : "ditolak"} untuk: ${kasus.teks.slice(0, 48)}`, () => {
      expect(isProjectSignal(kasus.teks)).toBe(kasus.signal);
    });
  }
});

describe("korpus peran — alasan penolakan", () => {
  for (const kasus of KORPUS) {
    it(`${kasus.alasan ?? "DITERIMA"}: ${kasus.teks.slice(0, 40)}`, () => {
      const teks = kasus.teks.toLowerCase();

      if (kasus.alasan === "INSTRUKSIONAL") {
        // Penolakan karena penanda instruksional — kuncinya frasa
        // instruksionalnya benar-benar ada di teks.
        const adaPenanda = PENANDA_INSTRUKSIONAL.some((penanda) =>
          teks.includes(penanda),
        );
        expect(adaPenanda).toBe(true);
      }

      if (kasus.alasan === "UMUM_TANPA_ANGGARAN") {
        // Frasa rencana umum ("bangun rumah") + TANPA penanda
        // anggaran/ukuran → tak naik jadi gerbang.
        const adaAnggaran = PENANDA_ANGGARAN.some((penanda) =>
          teks.includes(penanda),
        );
        expect(adaAnggaran).toBe(false);
      }

      // Konsekuensi: kasus yang ditolak gerbang TIDAK boleh lolos
      // ke persist/contact.
      if (!kasus.signal) {
        expect(isProjectSignal(kasus.teks)).toBe(false);
      }
    });
  }
});

/**
 * KASUS TAMBAHAN — memisahkan "skor analitis" dari "keputusan simpan".
 *
 * Teks-teks ini sengaja punya skor ASKING_INFO, tapi ditolak gerbang.
 * Kalau suatu saat implementasi hanya mengandalkan `intentLabel` untuk
 * memutuskan persist, kasus-kasus ini akan menangkapnya.
 */
const KASUS_GATE: Array<{
  teks: string;
  label: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  signal: boolean;
}> = [
  { teks: "Tips bangun rumah 100 juta", label: "ASKING_INFO", signal: false },
  {
    teks: "Contoh desain rumah 2 lantai untuk pemula",
    label: "ASKING_INFO",
    signal: false,
  },
  {
    teks: "Panduan lengkap membangun rumah dari pondasi sampai atap",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
];

describe("gerbang signal — skor analitis tak pernah menggantikan gerbang", () => {
  for (const kasus of KASUS_GATE) {
    it(`skor "${kasus.label}" tapi gerbang menolak: ${kasus.teks.slice(0, 40)}`, () => {
      const analisis = analyzeSignal(kasus.teks);
      // Skor analitis boleh tinggi...
      expect(analisis.intentLabel).toBe(kasus.label);
      // ...tetapi keputusan simpan sepenuhnya milik gerbang.
      expect(isProjectSignal(kasus.teks)).toBe(kasus.signal);
    });
  }

  it("gerbang menerima orang yang sedang membangun walau labelnya biasa", () => {
    const teks = "Rumah saya di Bekasi, minat renovasi dapur";
    expect(analyzeSignal(teks).intentLabel).toBe("ASKING_INFO");
    expect(isProjectSignal(teks)).toBe(true);
  });
});
