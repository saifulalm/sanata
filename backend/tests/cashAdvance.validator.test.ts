import { describe, expect, it } from "vitest";
import {
  cashAdvanceSchema,
  cashAdvanceUpdateSchema,
} from "@/validators/cashAdvance.validator";

/**
 * Test validasi formulir DBM.
 *
 * Fokus yang diuji:
 * - nominal DBM (rupiah absolut) adalah input utama, bukan persentase —
 *   dokumen acuan yang dipakai lapangan menyebut nominal mutlak dan tak
 *   memuat persentase sama sekali;
 * - persentase tak lagi diterima sebagai input, supaya tak ada lagi jalur
 *   yang membuat pemohon menganggap nominal bisa dihitung dari persentase;
 * - nominal harus positif dan berupa angka;
 * - nominal melebihi batas tak diuji di sini — itu urusan service
 *   (butuh nilai kontrak dari database).
 */

describe("cashAdvanceSchema", () => {
  it("menerima nominal rupiah sebagai input utama", () => {
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: 754000,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(true);
  });

  it("menerima nominal pecahan rupiah", () => {
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: 754000.5,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(true);
  });

  it("menolak persentase sebagai input", () => {
    // Persentase tak lagi menentukan nominal — server menurunkannya sendiri
    // dari nominal dan nilai kontrak.
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      percent: 10,
      amount: 754000,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak nominal negatif", () => {
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: -1,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak nominal nol", () => {
    // DBM tanpa nominal tak bermakna: uang muka nol bukan uang muka.
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: 0,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak nominal yang bukan angka", () => {
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: "754.000",
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak tanggal pengajuan tak ada", () => {
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: 754000,
    });
    expect(hasil.success).toBe(false);
  });

  it("menolak tanggal pengajuan yang bukan tanggal kalender nyata", () => {
    // 30 Februari tidak ada; `Date.parse` akan menggesernya diam-diam.
    const hasil = cashAdvanceSchema.safeParse({
      rabId: "rab-1",
      amount: 754000,
      requestDate: "2026-02-30",
    });
    expect(hasil.success).toBe(false);
  });
});

describe("cashAdvanceUpdateSchema", () => {
  it("menerima nominal rupiah", () => {
    const hasil = cashAdvanceUpdateSchema.safeParse({
      amount: 754000,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(true);
  });

  it("menolak persentase sebagai input", () => {
    const hasil = cashAdvanceUpdateSchema.safeParse({
      percent: 15,
      amount: 754000,
      requestDate: "2026-12-05",
    });
    expect(hasil.success).toBe(false);
  });
});
