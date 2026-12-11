/**
 * REGRESI KORPUS PERAN.
 *
 * 16 kalimat beserta peran & intensi yang diharapkan. Ini deliverable
 * modul — nilainya dikunci di sini, bukan digeser dari implementasi.
 */

import { describe, expect, it } from "vitest";
import { analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

interface Kasus {
  teks: string;
  role: "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR";
  label: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  signal: boolean;
}

const KORPUS: Kasus[] = [
  // --- Pemilik proyek yang sedang membangun (target utama) ---
  {
    teks: "Rumah saya di Bekasi, minat renovasi dapur",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Butuh mandor untuk bangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Cari borongan tukang buat renovasi kamar",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Rumah ku masih kosong, sekarang mau di renovasi total",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Tanah saya 200 meter, mau dibangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Renovasi rumah saya budget 350 juta, sudah pondasi",
    role: "PEMILIK_PROYEK",
    label: "HOT_LEAD",
    signal: true,
  },
  {
    teks: "Renovasi rumah nenek di Semarang, cari tukang berpengalaman",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },

  // --- Kontraktor: yang MENAWARKAN jasa ---
  {
    teks: "Saya kontraktor, kami terima bangun borongan",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Mandor berpengalaman, saya terima bangun rumah di Bekasi",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Kami borongan mulai 3 juta per meter, portofolio bisa dilihat",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Jasa renovasi kitchen dan kamar mandi, hubungi saya",
    role: "KONTRAKTOR",
    label: "ASKING_INFO",
    signal: true,
  },

  // --- Material: yang MENJUAL material ---
  {
    teks: "Jual semen dan bata ready stok gudang material",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Distributor besi ready stok, harga bangun rumah paling murah",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },

  // --- Komentator biasa: tak ada proyek, tak ada tawaran ---
  {
    teks: "Rumah di Arlington itu kelihatan aneh, ya?",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "10 tips bangun rumah murah untuk pemula",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
];

describe("korpus peran — analyzeSignal", () => {
  for (const kasus of KORPUS) {
    it(`peran "${kasus.role}" untuk: ${kasus.teks.slice(0, 48)}`, () => {
      const hasil = analyzeSignal(kasus.teks);
      expect(hasil.role).toBe(kasus.role);
      expect(hasil.intentLabel).toBe(kasus.label);
    });
  }
});

describe("korpus peran — isProjectSignal", () => {
  for (const kasus of KORPUS) {
    it(`signal ${kasus.signal ? "tersimpan" : "ditolak"} untuk: ${kasus.teks.slice(0, 48)}`, () => {
      expect(isProjectSignal(kasus.teks)).toBe(kasus.signal);
    });
  }
});
