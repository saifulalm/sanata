import { describe, expect, it } from "vitest";
import {
  enrichLeadProfile,
  extractContactInfo,
  type RawLeadProfile,
} from "@/services/socialRadar/LeadProfileEnricher";

/** Profil dasar dengan bio, cuplikan konteks, dan URL eksternal. */
const PROFIL: RawLeadProfile = {
  platform: "MASTODON",
  username: "budi",
  bioText: "Kontraktor rumah. WA 0812-3456-7890",
  externalUrl: "https://contoh.id/profil",
  contextSnippet: "Hubungi kami di 0812-9999-0000 untuk info lebih lanjut",
};

/** Cuplikan konteks dengan nomor dalam format berbeda. */
const PROFIL_SNIPPET_ONLY: RawLeadProfile = {
  platform: "MASTODON",
  username: "siti",
  bioText: null,
  externalUrl: null,
  contextSnippet: "Kontak 0813-1111-2222",
};

describe("enrichLeadProfile dengan contactSources", () => {
  it("perilaku lama: tanpa parameter, ketiga sumber dipindai", () => {
    const hasil = enrichLeadProfile(PROFIL);
    // Nomor di bio terdeteksi.
    expect(hasil.extractedWhatsapp).toBe("6281234567890");
  });

  it("memakai sumber bio saja bila diminta", () => {
    const hasil = enrichLeadProfile(PROFIL, ["bio"]);
    expect(hasil.extractedWhatsapp).toBe("6281234567890");
  });

  it("tidak memindai cuplikan konteks saat contactSources tak memuat snippet", () => {
    // Nomor di cuplikan konteks TAK boleh terbaca — di jalur riset, cuplikan
    // adalah isi artikel yang sering memuat nomor redaksi.
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["bio", "externalUrl"]);
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("memindai cuplikan konteks bila snippet diminta secara eksplisit", () => {
    const hasil = enrichLeadProfile(PROFIL_SNIPPET_ONLY, ["snippet"]);
    expect(hasil.extractedWhatsapp).toBe("6281311112222");
  });

  it("skor intensi tetap memakai cuplikan konteks walau kontak tak dipindai", () => {
    // Klasifikasi bukan kontak — keduanya memang terpisah.
    const hasil = enrichLeadProfile(
      {
        ...PROFIL_SNIPPET_ONLY,
        contextSnippet: "Mau bangun rumah, berapa biayanya?",
      },
      ["bio", "externalUrl"]
    );
    expect(hasil.intentLabel).toBe("ASKING_INFO");
    expect(hasil.extractedWhatsapp).toBeNull();
  });

  it("daftar sumber kosong menghasilkan tak ada kontak", () => {
    const hasil = enrichLeadProfile(PROFIL, []);
    expect(hasil.extractedWhatsapp).toBeNull();
    expect(hasil.extractedEmail).toBeNull();
  });
});

describe("ekstraksi nomor Indonesia berbagai format", () => {
  /**
   * Format nomor yang lazim dipakai orang Indonesia dalam bio & caption.
   * Semuanya harus menjadi satu nomor kanonik yang sama.
   */
  const formatYangSama = [
    "0812-3456-7890",
    "081234567890",
    "0812 3456 7890",
    "+62 812-3456-7890",
    "+6281234567890",
    "6281234567890",
    "81234567890",
  ];

  it("semua format menghasilkan satu nomor kanonik yang sama", () => {
    const hasil = formatYangSama.map((teks) => extractContactInfo([teks]).whatsapp);
    for (const nomor of hasil) {
      expect(nomor).toBe("6281234567890");
    }
  });

  it("format dengan tanda hubung di tengah dikenali", () => {
    // Pola lama tak bisa menangkap ini —(group 4-3-3 tak cocok).
    expect(extractContactInfo(["WA 0812-3456-7890"]).whatsapp).toBe(
      "6281234567890"
    );
  });

  it("nomor tanpa awalan 62/0 tetap dinormalisasi ke prefiks 62", () => {
    expect(extractContactInfo(["WA 81234567890"]).whatsapp).toBe("6281234567890");
  });

  it("angka biasa bukan nomor telepon tak dianggap kontak", () => {
    // Tahun, angka ribuan, dan harga rupiah bukan nomor telepon.
    expect(extractContactInfo(["tahun 2024 dan 2025"]).whatsapp).toBeNull();
    expect(extractContactInfo(["Harga Rp 8.500.000"]).whatsapp).toBeNull();
  });

  it("angka rupiah panjang tak dianggap nomor telepon", () => {
    // Budget konstruksi sering ditulis angka panjang tanpa pemisah:
    // "800000000" (800 juta). Pola `8` + 7-12 digit tertangkap sebagai
    // nomor → satu kontak marketing PALSU muncul di daftar prospek.
    // Nomor WA Indonesia yang sah punya panjang 10-13 digit dan sering
    // ditulis dengan pemisah, jadi pola ini harus memfilter angka mentah
    // yang jauh.
    expect(extractContactInfo(["Budget proyek 800000000 rupiah"]).whatsapp)
      .toBeNull();
    expect(extractContactInfo(["Qty 800000000 unit"]).whatsapp).toBeNull();
    expect(extractContactInfo(["Harga 85000000"]).whatsapp).toBeNull();
  });

  it("nomor WA yang sah tanpa pemisah tetap dikenali", () => {
    // Penegasan: penyaringan angka rupiah tak boleh merusak nomor sah.
    expect(extractContactInfo(["081234567890"]).whatsapp).toBe("6281234567890");
    expect(extractContactInfo(["6281234567890"]).whatsapp).toBe("6281234567890");
  });
});
