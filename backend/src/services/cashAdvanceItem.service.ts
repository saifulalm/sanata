import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { toDecimal } from "@/utils/money";
import { parseDateOnly } from "@/utils/date";
import { itemTotal } from "@/services/cashAdvance/calc";
import {
  budgetEntriesToJson,
  normalisasiBudgetEntries,
  type CashAdvanceBudgetEntries,
} from "@/services/cashAdvance/budget";
import type { CashAdvanceActor } from "@/services/cashAdvance.service";
import type {
  CashAdvanceDocumentInput,
  CashAdvanceItemInput,
} from "@/validators/cashAdvanceItem.validator";

/**
 * Service rincian item ration & metadata dokumen cetak DBM.
 *
 * Rincian item adalah rincian dari uang muka, bukan sumber nominalnya:
 * nominal DBM tetap dihitung dari persentase × nilai kontrak, sedangkan
 * rincian item dipakai untuk menunjukkan apa saja yang dibiayai dari uang
 * muka itu. Tiga aturan yang dijaga di sini:
 *
 *   1. **Total baris selalu dihitung server** dari jumlah × harga satuan.
 *      Nilai `total` dari klien diabaikan sepenuhnya — kalau tidak, pemakai
 *      bisa mencatat item seharga Rp 1 dengan total Rp 1.000.000.
 *   2. **Rincian terkunci begitu DBM dikirim.** Setelah atasan memeriksa,
 *      mengubah rincian berarti persetujuan yang tercatat melekat pada
 *      dokumen yang bukan lagi dokumen yang dibaca saat memutuskan.
 *   3. **Hanya pengaju DBM itu atau Admin yang boleh menyunting**, sama
 *      seperti aturan isi DBM yang sudah ada.
 */

/** Status DBM saat isi dokumen masih boleh disunting. */
const EDITABLE_STATUSES = ["DRAFT", "REJECTED"];

/** Alokasi yang dikenal. Nilai lain diabaikan saat rekonsiliasi. */
const ALLOCATIONS = ["SITE", "OFFICE"] as const;

/**
 * Pola nomor PDF DBM: `<urutan>/<jenis>/<kode proyek>`, contoh
 * `001/DBM/SNT-RSP-PP`.
 *
 * Pola ini dijaga di service, bukan hanya di validator: service bisa dipanggil
 * langsung dari tempat lain, jadi penjaga kedua tidak boleh dianggap
 * berlebihan.
 */
const DOCUMENT_NUMBER_PATTERN = /^\d{3}\/DBM\/[A-Z0-9-]+$/;

/**
 * Periksa apakah isi DBM masih boleh disunting.
 *
 * Pesannya memakai frasa "tidak dapat diubah" supaya pemakai langsung paham
 * apa yang mengunci suntingan, bukan hanya melihat kode galat.
 */
function assertEditable(status: string) {
  if (!EDITABLE_STATUSES.includes(status)) {
    throw ApiError.badRequest(
      "Rincian item DBM yang sudah dikirim tidak dapat diubah — batalkan lalu buat DBM baru bila perlu"
    );
  }
}

/**
 * Periksa kepemilikan: apakah pelaku berhak mengubah dokumen ini.
 *
 * DBM adalah milik pengajunya. Orang lain boleh menyentuhnya hanya kalau dia
 * Admin — sehingga pengajuan milik satu orang tidak bisa diubah oleh editor
 * lain yang kebetulan punya akses endpoint yang sama.
 */
function assertOwnership(existing: { requestedById: string }, actor: CashAdvanceActor) {
  if (existing.requestedById !== actor.id && actor.role !== "ADMIN") {
    throw ApiError.forbidden("DBM ini milik pengaju lain — hanya Admin yang dapat mengubahnya");
  }
}

/** Baris item yang dibaca dari database. */
type ItemRow = Prisma.CashAdvanceItemGetPayload<Record<string, never>>;

/**
 * Serialisasi satu baris item.
 *
 * Semua angka dikirim sebagai string — presisi rupiah, dan pola yang sama
 * dipakai `cashAdvance.service.ts`.
 */
function serializeItem(row: ItemRow) {
  return {
    id: row.id,
    order: row.order,
    itemDate: row.itemDate ? row.itemDate.toISOString().slice(0, 10) : null,
    description: row.description,
    post: row.post ?? null,
    category: row.category ?? null,
    quantity: toDecimal(row.quantity ?? 0).toString(),
    unit: row.unit,
    unitPrice: toDecimal(row.unitPrice ?? 0).toString(),
    total: toDecimal(row.total ?? 0).toString(),
    allocation: row.allocation ?? null,
    accommodation: row.accommodation ?? null,
    otherAmount: row.otherAmount ? toDecimal(row.otherAmount).toString() : null,
    itemStatus: row.itemStatus ?? null,
    evidence: row.evidence ?? null,
    note: row.note ?? null,
  };
}

export type CashAdvanceItem = ReturnType<typeof serializeItem>;

/**
 * Daftar rincian item sebuah DBM, urut according nomor baris.
 */
export async function listCashAdvanceItems(cashAdvanceId: string): Promise<CashAdvanceItem[]> {
  const rows = await prisma.cashAdvanceItem.findMany({
    where: { cashAdvanceId },
    orderBy: { order: "asc" },
  });
  return rows.map(serializeItem);
}

/**
 * Siapkan data baris item dari input klien.
 *
 * `total` dihitung di sini, bukan diterima dari klien. `itemDate` dikonversi
 * dari `YYYY-MM-DD` menjadi waktu tengah malam UTC supaya tanggal yang
 * dicetak sama dengan yang diketik pemakai.
 */
function prepareItemData(input: CashAdvanceItemInput) {
  return {
    itemDate: input.itemDate ? parseDateOnly(input.itemDate) : null,
    description: input.description.trim(),
    post: input.post?.trim() || null,
    category: input.category?.trim() || null,
    quantity: toDecimal(input.quantity),
    unit: input.unit.trim(),
    unitPrice: toDecimal(input.unitPrice),
    total: itemTotal(input.quantity, input.unitPrice),
    allocation: input.allocation ?? null,
    accommodation: input.accommodation?.trim() || null,
    otherAmount: input.otherAmount === undefined || input.otherAmount === null
      ? null
      : toDecimal(input.otherAmount),
    itemStatus: input.itemStatus?.trim() || null,
    evidence: input.evidence?.trim() || null,
    note: input.note?.trim() || null,
  };
}

/**
 * Baca DBM induk beserta status dan pemiliknya.
 *
 * Pemanggilan di dalam transaksi memakai `tx` yang sama, supaya pemeriksaan
 * status dan penulisan item terjadi pada snapshot yang sama.
 *
 * Field metadata cetak ikut diambil karena penyuntingan metadata memakai
 * pola "field yang tak dikirim mempertahankan nilai lama" — jadi nilai lamanya
 * harus ada di tangan server, bukan dibaca ulang lewat query kedua.
 */
async function readCashAdvance(
  tx: Prisma.TransactionClient,
  cashAdvanceId: string
): Promise<{
  id: string;
  status: string;
  requestedById: string;
  documentNumber: string | null;
  rmDate: Date | null;
  invoiceDueDate: Date | null;
  signerName: string | null;
  signerTitle: string | null;
  approverName: string | null;
  approverTitle: string | null;
  directorName: string | null;
  directorTitle: string | null;
  signPlace: string | null;
  signatureDate: Date | null;
}> {
  const row = await tx.cashAdvance.findUnique({
    where: { id: cashAdvanceId },
    select: {
      id: true,
      status: true,
      requestedById: true,
      documentNumber: true,
      rmDate: true,
      invoiceDueDate: true,
      signerName: true,
      signerTitle: true,
      approverName: true,
      approverTitle: true,
      directorName: true,
      directorTitle: true,
      signPlace: true,
      signatureDate: true,
    },
  });
  if (!row) throw ApiError.notFound("DBM tidak ditemukan");
  return row;
}

/**
 * Tambah satu baris rincian item.
 *
 * Nomor baris (`order`) diambil dari baris terakhir yang ada, ditambah satu.
 * Penulisan dan pembacaan baris terakhir berjalan di dalam transaksi yang
 * mengunci baris DBM, supaya dua penambahan yang datang bersamaan tidak
 * memakai nomor baris yang sama.
 */
export async function createCashAdvanceItem(
  cashAdvanceId: string,
  input: CashAdvanceItemInput,
  actor: CashAdvanceActor
): Promise<CashAdvanceItem> {
  const created = await prisma.$transaction(async (tx) => {
    const dbm = await readCashAdvance(tx, cashAdvanceId);
    assertEditable(dbm.status);
    assertOwnership(dbm, actor);

    // Kunci baris DBM: pembacaan baris terakhir dan penulisan item berikutnya
    // tidak boleh saling menyela.
    await tx.$queryRaw`SELECT id FROM "cash_advances" WHERE id = ${cashAdvanceId} FOR UPDATE`;

    const last = await tx.cashAdvanceItem.aggregate({
      where: { cashAdvanceId },
      _max: { order: true },
    });

    return tx.cashAdvanceItem.create({
      data: {
        ...prepareItemData(input),
        cashAdvanceId,
        order: (last._max.order ?? 0) + 1,
      },
    });
  });

  return serializeItem(created);
}

/**
 * Sunting satu baris rincian item.
 *
 * Item dibaca lebih dulu untuk tahu DBM induknya — tanpa itu, service tak
 * bisa memeriksa apakah rincian masih boleh disunting.
 */
export async function updateCashAdvanceItem(
  itemId: string,
  input: CashAdvanceItemInput,
  actor: CashAdvanceActor
): Promise<CashAdvanceItem> {
  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.cashAdvanceItem.findUnique({
      where: { id: itemId },
      select: { id: true, cashAdvanceId: true },
    });
    if (!item) throw ApiError.notFound("Rincian item tidak ditemukan");

    const dbm = await readCashAdvance(tx, item.cashAdvanceId);
    assertEditable(dbm.status);
    assertOwnership(dbm, actor);

    await tx.$queryRaw`SELECT id FROM "cash_advances" WHERE id = ${dbm.id} FOR UPDATE`;

    return tx.cashAdvanceItem.update({
      where: { id: itemId },
      data: prepareItemData(input),
    });
  });

  return serializeItem(updated);
}

/**
 * Hapus satu baris rincian item.
 *
 * Menghapus rincian tak mengubah nominal DBM — nominal tetap persentase ×
 * nilai kontrak, jadi penghapusan di sini tidak boleh mengubahmutu-money DBM.
 */
export async function deleteCashAdvanceItem(
  itemId: string,
  actor: CashAdvanceActor
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const item = await tx.cashAdvanceItem.findUnique({
      where: { id: itemId },
      select: { id: true, cashAdvanceId: true },
    });
    if (!item) throw ApiError.notFound("Rincian item tidak ditemukan");

    const dbm = await readCashAdvance(tx, item.cashAdvanceId);
    assertEditable(dbm.status);
    assertOwnership(dbm, actor);

    await tx.$queryRaw`SELECT id FROM "cash_advances" WHERE id = ${dbm.id} FOR UPDATE`;

    await tx.cashAdvanceItem.delete({ where: { id: itemId } });
  });
}

/**
 * Simpan metadata dokumen cetak: nomor PDF, tanggal RM, batas invoice, dan
 * blok tanda tangan.
 *
 * Nomor PDF diperiksa keunikannya di sini supaya pesan galatnya menyebut
 * nomornya, bukan sekadar melempar pelanggaran indeks dari basis data. Kolomnya
 * juga `@unique` — indeks itu penjamin terakhir bila dua orang mengetik nomor
 * yang sama pada saat yang sama.
 */
export async function updateCashAdvanceDocument(
  cashAdvanceId: string,
  input: CashAdvanceDocumentInput,
  actor: CashAdvanceActor
): Promise<{
  documentNumber: string | null;
  rmDate: string | null;
  invoiceDueDate: string | null;
  signerName: string | null;
  signerTitle: string | null;
  approverName: string | null;
  approverTitle: string | null;
  directorName: string | null;
  directorTitle: string | null;
  signPlace: string | null;
  signatureDate: string | null;
  budgetEntries: CashAdvanceBudgetEntries | null;
}> {
  const updated = await prisma.$transaction(async (tx) => {
    const dbm = await readCashAdvance(tx, cashAdvanceId);
    assertEditable(dbm.status);
    assertOwnership(dbm, actor);

    // Nomor PDF hanya divalidasi kalau klien mengirimnya. Kalau tak
    // dikirim, nomor lama dipertahankan (lihat catatan "field yang tak
    // dikirim" di bawah).
    const documentNumber =
      input.documentNumber === undefined
        ? undefined
        : input.documentNumber?.trim() || null;

    if (documentNumber) {
      if (!DOCUMENT_NUMBER_PATTERN.test(documentNumber)) {
        throw ApiError.badRequest(
          `Nomor PDF "${documentNumber}" tidak valid — formatnya harus 001/DBM/KODE-PROYEK`
        );
      }

      const bentrok = await tx.cashAdvance.findFirst({
        where: { documentNumber, id: { not: cashAdvanceId } },
        select: { id: true },
      });
      if (bentrok) {
        throw ApiError.conflict(`Nomor PDF "${documentNumber}" sudah dipakai dokumen lain`);
      }
    }

    await tx.$queryRaw`SELECT id FROM "cash_advances" WHERE id = ${cashAdvanceId} FOR UPDATE`;

    // Field yang tak dikirim (undefined) mempertahankan nilai yang sudah ada;
    // field yang dikirim sebagai null berarti "dikosongkan" (isian dihapus
    // pemakai). Pemisahan ini penting karena tabel anggaran dan metadata
    // cetak disimpan lewat endpoint yang sama: satu layar boleh menyimpan
    // tabel budget tanpa sengaja menghapus nomor PDF.
    //
    // `budgetEntries` sendiri mengikuti aturan yang sama — tak dikirim berarti
    // tabelnya tak berubah.
    const budgetEntries =
      input.budgetEntries === undefined
        ? undefined
        : budgetEntriesToJson(input.budgetEntries);

    /**
     * Field teks: `undefined` mempertahankan nilai lama, `null` berarti
     * dikosongkan, string kosong juga berarti dikosongkan.
     */
    const teks = (
      nilai: string | null | undefined,
      lama: string | null
    ): string | null =>
      nilai === undefined ? lama : nilai === null ? null : nilai.trim() || null;

    return tx.cashAdvance.update({
      where: { id: cashAdvanceId },
      data: {
        documentNumber,
        rmDate:
          input.rmDate === undefined
            ? undefined
            : input.rmDate
              ? parseDateOnly(input.rmDate)
              : null,
        invoiceDueDate:
          input.invoiceDueDate === undefined
            ? undefined
            : input.invoiceDueDate
              ? parseDateOnly(input.invoiceDueDate)
              : null,
        signerName: teks(input.signerName, dbm.signerName),
        signerTitle: teks(input.signerTitle, dbm.signerTitle),
        approverName: teks(input.approverName, dbm.approverName),
        approverTitle: teks(input.approverTitle, dbm.approverTitle),
        directorName: teks(input.directorName, dbm.directorName),
        directorTitle: teks(input.directorTitle, dbm.directorTitle),
        signPlace: teks(input.signPlace, dbm.signPlace),
        signatureDate:
          input.signatureDate === undefined
            ? undefined
            : input.signatureDate
              ? parseDateOnly(input.signatureDate)
              : null,
        ...(budgetEntries !== undefined ? { budgetEntries } : {}),
      },
      select: {
        documentNumber: true,
        rmDate: true,
        invoiceDueDate: true,
        signerName: true,
        signerTitle: true,
        approverName: true,
        approverTitle: true,
        directorName: true,
        directorTitle: true,
        signPlace: true,
        signatureDate: true,
        budgetEntries: true,
      },
    });
  });

  return {
    documentNumber: updated.documentNumber ?? null,
    rmDate: updated.rmDate ? updated.rmDate.toISOString().slice(0, 10) : null,
    invoiceDueDate: updated.invoiceDueDate ? updated.invoiceDueDate.toISOString().slice(0, 10) : null,
    signerName: updated.signerName ?? null,
    signerTitle: updated.signerTitle ?? null,
    approverName: updated.approverName ?? null,
    approverTitle: updated.approverTitle ?? null,
    directorName: updated.directorName ?? null,
    directorTitle: updated.directorTitle ?? null,
    signPlace: updated.signPlace ?? null,
    signatureDate: updated.signatureDate ? updated.signatureDate.toISOString().slice(0, 10) : null,
    budgetEntries: normalisasiBudgetEntries(updated.budgetEntries),
  };
}

/** Alokasi item yang dikenal — dipakai ekspor untuk validasi ulang di frontend. */
export const CASH_ADVANCE_ITEM_ALLOCATIONS = ALLOCATIONS;
