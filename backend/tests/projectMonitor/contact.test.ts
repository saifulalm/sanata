import { describe, expect, it } from "vitest";
import { extractProjectContact } from "@/services/projectMonitor/contact";

describe("extractProjectContact", () => {
  it(" mengambil nomor WhatsApp dari bio", () => {
    const hasil = extractProjectContact({ bioText: "Konsultasi 0812-3456-7890", externalUrl: null });
    expect(hasil.whatsapp).toBe("6281234567890");
  });

  it(" mengambil nomor dari URL wa.me", () => {
    const hasil = extractProjectContact({ bioText: null, externalUrl: "https://wa.me/628123456789" });
    expect(hasil.whatsapp).toBe("628123456789");
  });

  it(" mengambil email dari bio", () => {
    const hasil = extractProjectContact({ bioText: "hubungi kami di info@contoh.id", externalUrl: null });
    expect(hasil.email).toBe("info@contoh.id");
  });

  it(" menolak angka rupiah yang bukan nomor telepon", () => {
    const hasil = extractProjectContact({ bioText: "Budget 350 juta", externalUrl: null });
    expect(hasil.whatsapp).toBeNull();
  });

  it(" mengembalikan null saat bio kosong", () => {
    const hasil = extractProjectContact({ bioText: null, externalUrl: null });
    expect(hasil.whatsapp).toBeNull();
    expect(hasil.email).toBeNull();
  });
});
