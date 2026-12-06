import { Prisma } from "@prisma/client";
import { toDecimal } from "@/utils/money";
import { parseDateOnly } from "@/utils/date";

/**
 * Tabel anggaran per lokasi pada dokumen cetak DBM.
 *
 * Isinya berupa form isian dokumen — dua baris tetap (SITE dan OFFICE) — bukan
 * kumpulan baris yang perlu difilter atau dilaporkan. Karena itu disimpan
 * sebagai JSON pada `CashAdvance.budgetEntries`, bukan sebagai tabel terpisah
 * (pola yang sama dipakai `ProjectSubmission.attachments`).
 *
 * Modul ini adalah satu-satunya tempat yang memahami bentuk JSON tersebut,
 * supaya service, serializer, dan generator PDF tak masing-masing mengarang
 * bentuknya sendiri-sendiri.
 */
/** Lokasi yang punya baris pada tabel anggaran. */
export const BUDGET_LOCATIONS = ["SITE", "OFFICE"] as const;

/** Satu baris anggaran (satu lokasi). */
export interface BudgetEntry {
  /** Tanggal delivery (YYYY-MM-DD). */
  deliveryDate: string | null;
  /** Nomor SBM. */
  sbmNumber: string | null;
  /** Kategori (mis. PROJECT). */
  category: string | null;
  /** Nama proyek / kategori proyek. */
  project: string | null;
  /** Jumlah. */
  qty: string | null;
  /** Satuan. */
  satuan: string | null;
  /** Kolom NILAI. */
  nilai: string | null;
  /** Kolom TAMBAHAN CA. */
  tambahanCa: string | null;
  /** Kolom TOTAL MATERIAL. */
  totalMaterial: string | null;
  /** Kolom TOTAL MATERIAL + DELIVERY. */
  totalMaterialDelivery: string | null;
  /** Kolom APPROVED. */
  approved: string | null;
  /** Catatan bebas pada baris. */
  keterangan: string | null;
}

/** Seluruh tabel anggaran: satu baris per lokasi. */
export type CashAdvanceBudgetEntries = Record<
  (typeof BUDGET_LOCATIONS)[number],
  BudgetEntry | null
>;

/** Bentuk JSON yang masih longgar — hasil baca kolom JSON dari database. */
type JsonRecord = Record<string, unknown>;

/**
 * Baca satu field teks dari JSON.
 *
 * Field yang bukan string (misalnya angka yang tersimpan sebagai angka)
 * dilempar jadi teks, dan nilai kosong jadi `null` — supaya konsumen bisa
 * membedakan "tak diisi" dari "isi string kosong".
 */
function teks(nilai: unknown): string | null {
  if (nilai === null || nilai === undefined || nilai === "") return null;
  if (typeof nilai === "string") return nilai.trim() === "" ? null : nilai.trim();
  if (typeof nilai === "number" || typeof nilai === "boolean") return String(nilai);
  return null;
}

/**
 * Baca satu field uang dari JSON.
 *
 * Nilai uang dikembalikan sebagai string desimal supaya presisi rupiah
 * terjaga saat dikirim ke frontend (pola yang sama dipakai serializer DBM).
 */
function uang(nilai: unknown): string | null {
  if (nilai === null || nilai === undefined || nilai === "") return null;
  try {
    return toDecimal(nilai as never).toString();
  } catch {
    return null;
  }
}

/**
 * Normalisasi satu entri anggaran.
 *
 * Tanggal disimpan sebagai teks `YYYY-MM-DD`, bukan `Date` — kolomnya JSONB,
 * dan `Date` tak bisa disimpan utuh di sana tanpa jadi string anyway. Tanggal
 * diurai kembali ke objek `Date` hanya di sisi PDF, saat benar-benar
 * dicetak.
 */
export function normalisasiBudgetEntry(nilai: unknown): BudgetEntry | null {
  if (!nilai || typeof nilai !== "object") return null;
  const row = nilai as JsonRecord;

  const hasil: BudgetEntry = {
    deliveryDate: teks(row.deliveryDate),
    sbmNumber: teks(row.sbmNumber),
    category: teks(row.category),
    project: teks(row.project),
    qty: teks(row.qty),
    satuan: teks(row.satuan),
    nilai: uang(row.nilai),
    tambahanCa: uang(row.tambahanCa),
    totalMaterial: uang(row.totalMaterial),
    totalMaterialDelivery: uang(row.totalMaterialDelivery),
    approved: uang(row.approved),
    keterangan: teks(row.keterangan),
  };

  // Baris yang seluruhnya kosong tak berguna: dibuang supaya dokumen tidak
  // menampilkan baris hampa. Namun satu baris pun boleh kosong nilainya —
  // dokumen acuan pun mencetak "Rp -" di beberapa kolom.
  const adaIsi = Object.values(hasil).some((v) => v !== null);
  return adaIsi ? hasil : null;
}

/**
 * Normalisasi seluruh tabel anggaran.
 *
 * Lokasi yang tak punya isi disimpan sebagai `null`, bukan objek kosong —
 * supaya printer tahu baris itu memang tak diisi dan menulis "Rp -".
 */
export function normalisasiBudgetEntries(nilai: unknown): CashAdvanceBudgetEntries {
  const sumber = (nilai && typeof nilai === "object" ? nilai : {}) as JsonRecord;
  return {
    SITE: normalisasiBudgetEntry(sumber.SITE),
    OFFICE: normalisasiBudgetEntry(sumber.OFFICE),
  };
}

/**
 * Bentuk JSON yang disimpan ke kolom `budgetEntries`.
 *
 * Disimpan sebagai objek yang selalu punya kedua kunci, dengan `null` untuk
 * lokasi yang kosong. Bentuk yang seragam membuat pembacaan di masa depan
 * tak perlu membedakan antara "kolomnya belum pernah diisi" dan "baris
 * OFFICE memang kosong".
 */
export function budgetEntriesToJson(
  entries: unknown
): Prisma.InputJsonValue {
  const normal = normalisasiBudgetEntries(entries);
  return {
    SITE: (normal.SITE ?? null) as unknown as Prisma.InputJsonValue,
    OFFICE: (normal.OFFICE ?? null) as unknown as Prisma.InputJsonValue,
  };
}

/**
 * Ubah entri anggaran ke bentuk yang dipakai generator PDF.
 *
 * Tanggal diurai ke `Date` supaya bisa diformat gaya Indonesia; nominal
 * dibiarkan sebagai string karena `formatRupiah` di sisi PDF sudah menerima
 * string desimal.
 */
export function budgetEntryForPdf(
  entri: BudgetEntry | null
): {
  deliveryDate: Date | null;
  sbmNumber: string | null;
  category: string | null;
  project: string | null;
  qty: string | null;
  satuan: string | null;
  nilai: string | null;
  tambahanCa: string | null;
  totalMaterial: string | null;
  totalMaterialDelivery: string | null;
  approved: string | null;
  keterangan: string | null;
} | null {
  if (!entri) return null;
  return {
    deliveryDate: entri.deliveryDate ? parseDateOnly(entri.deliveryDate) : null,
    sbmNumber: entri.sbmNumber,
    category: entri.category,
    project: entri.project,
    qty: entri.qty,
    satuan: entri.satuan,
    nilai: entri.nilai,
    tambahanCa: entri.tambahanCa,
    totalMaterial: entri.totalMaterial,
    totalMaterialDelivery: entri.totalMaterialDelivery,
    approved: entri.approved,
    keterangan: entri.keterangan,
  };
}
