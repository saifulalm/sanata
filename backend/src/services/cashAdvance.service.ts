import { Prisma, type CashAdvanceAdjustmentStatus, type CashAdvanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, toDecimal } from "@/utils/money";
import { isoDate, parseDateOnly, startOfUtcDay } from "@/utils/date";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { allocateDocumentNumber } from "@/services/documentNumber.service";
import {
  advanceLimitError,
  contractValueOf,
  derivePercent,
  effectiveAdvanceOffset,
  type AdjustmentDirection,
} from "@/services/cashAdvance/calc";
import { normalisasiBudgetEntries } from "@/services/cashAdvance/budget";
import type {
  CashAdvanceDisburseInput,
  CashAdvanceInput,
  CashAdvanceReviewInput,
  CashAdvanceUpdateInput,
} from "@/validators/cashAdvance.validator";

/**
 * Service DBM (Deklarasi Cash Advance / uang muka).
 *
 * DBM adalah bagian dari nilai kontrak yang dibayarkan di muka agar kontraktor
 * bisa mulai bekerja. Yang membuat modul ini bukan formulirnya, melainkan tiga
 * aturan yang dijaga supaya tidak bisa dilanggar dari mana pun:
 *
 *   1. Nominal uang muka adalah **angka rupiah mutlak** yang diketik pemohon.
 *      Dokumen acuan yang dipakai lapangan (surat deklarasi uang muka) menyebut
 *      nominal mutlak — "Rp 754.000" — dan tak memuat persentase sama sekali,
 *      sehingga persentase tak bisa lagi menentukan besaran uang yang keluar.
 *      Persentase tetap dihitung server dari nominal ÷ nilai kontrak, tapi ia
 *      hanya **catatan turunan** untuk laporan.
 *   2. Total DBM pada satu proyek tidak boleh melebihi nilai kontrak. Batas ini
 *      diperiksa saat pembuatan dan diperiksa ulang saat persetujuan, karena
 *      dua DBM bisa sama-sama menunggu keputusan dan baru disetujui bergantian.
 *      Batas inilah penjaga yang tersisa setelah nominal berpindah ke sisi
 *      pemohon — tanpa itu, nominal DBM bisa melampaui nilai kontrak proyek.
 *   3. Setelah disetujui, isi DBM tidak bisa diubah dan nilai kontrak acuannya
 *      dibekuan — sehingga riwayat nominal tetap berarti meski RAB dirubah
 *      di kemudian hari.
 *
 * Transisi status dijaga di satu tempat (`ALLOWED_TRANSITIONS`). Tanpa itu,
 * tombol di panel admin menjadi satu-satunya pengaman.
 */

/** Transisi status yang diizinkan. */
const ALLOWED_TRANSITIONS: Record<CashAdvanceStatus, CashAdvanceStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED_INTERNAL", "REJECTED", "DRAFT", "CANCELLED"],
  APPROVED_INTERNAL: ["CAIR", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  CANCELLED: [],
  CAIR: [],
};

/**
 * Pelaku yang menjalankan aksi terhadap sebuah DBM.
 *
 * `id` dipakai untuk memeriksa kepemilikan dokumen (hanya pengaju atau Admin
 * yang boleh mengubahnya), `role` dipakai untuk memeriksa kewenangan khusus
 * seperti pembatalan DBM yang sudah disetujui.
 */
export type CashAdvanceActor = {
  id: string;
  role: string;
};

/**
 * Status DBM yang boleh dibatalkan oleh Editor.
 *
 * DBM yang sudah `APPROVED_INTERNAL` tidak termasuk: pembatalannya
 * melepas kuota nilai kontrak yang sedang dipakai (`reservedAmount` hanya
 * menghitung `APPROVED_INTERNAL` dan `CAIR`), sehingga pembatalan seperti
 * ini membuka jalan bagi total DBM melampaui nilai kontrak. Karena itu
 * pembatalan DBM yang sudah disetujui hanya boleh dilakukan Admin.
 */
const EDITOR_CANCELABLE_STATUSES: CashAdvanceStatus[] = ["DRAFT", "SUBMITTED", "REJECTED"];

/**
 * Periksa kepemilikan: apakah pelaku berhak mengubah dokumen ini.
 *
 * DBM adalah milik pengajunya. Orang lain boleh menyentuhnya hanya kalau
 * dia Admin — sehingga pengajuan milik satu orang tidak bisa diubah atau
 * dibatalkan oleh editor lain yang kebetulan punya akses endpoint yang sama.
 */
function assertOwnership(
  existing: { requestedById: string },
  actor: CashAdvanceActor,
  pesan = "DBM ini milik pengaju lain — hanya Admin yang dapat mengubahnya"
) {
  if (existing.requestedById !== actor.id && actor.role !== "ADMIN") {
    throw ApiError.forbidden(pesan);
  }
}

function assertTransition(from: CashAdvanceStatus, to: CashAdvanceStatus) {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw ApiError.badRequest(`DBM tidak dapat berpindah dari ${from} ke ${to}`);
  }
}

/**
 * Status penyesuaian yang sudah mengikat.
 *
 * `APPROVED_INTERNAL` sudah disetujui atasan dan tak bisa dibatalkan, jadi
 * ia harus menggigit sejak disetujui — bukan sejak dicairkan. `CAIR` jelas
 * sudah mengikat. Dua status inilah yang dipakai untuk menghitung offset
 * efektif DBM, sama dengan batas bawah per-DBM.
 *
 * Tipenya mutabel (bukan `as const`) supaya cocok dengan tipe filter Prisma
 * yang menuntut array biasa.
 */
const BINDING_ADJUSTMENT_STATUSES: CashAdvanceAdjustmentStatus[] = [
  "APPROVED_INTERNAL",
  "CAIR",
];

const include = {
  requestedBy: { select: { id: true, name: true } },
  reviewedBy: { select: { id: true, name: true } },
  rab: { select: { id: true, number: true, title: true, clientName: true } },
  items: { orderBy: { order: "asc" as const } },
  // Penyesuaian yang mengikat dipakai untuk menghitung offset efektif DBM.
  adjustments: {
    where: { status: { in: BINDING_ADJUSTMENT_STATUSES } },
    select: { direction: true, amount: true },
  },
} as const;

type CashAdvanceRow = Prisma.CashAdvanceGetPayload<{ include: typeof include }>;

/**
 * Serialisasi satu baris rincian item.
 *
 * Angka dikirim sebagai string supaya presisi rupiah terjaga, sama dengan
 * nominal DBM di atas.
 */
function serializeItem(row: CashAdvanceRow["items"][number]) {
  return {
    id: row.id,
    order: row.order,
    itemDate: row.itemDate ? isoDate(startOfUtcDay(row.itemDate)) : null,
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

/**
 * Nominal DBM harus berupa angka dan lebih besar dari nol.
 *
 * Validator Zod sudah menjaganya, tapi service bisa dipanggil langsung dari
 * tempat lain — jadi penjaga kedua di sini bukan berlebihan. Tanpa itu,
 * nominal negatif atau nol bisa tersimpan dan merusak rekonsiliasiRECAP:
 * sisa anggaran jadi lebih besar dari anggaran itu sendiri.
 */
function assertAmountValid(amount: number | null | undefined) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw ApiError.badRequest("Nominal DBM harus berupa angka dan lebih besar dari nol");
  }
}

/**
 * Angka dari baris database.
 *
 * Kolom `amount` dan `contractValue` bersifat wajib di basis data, tapi baris
 * dari mock test boleh belum memuat semuanya. Nilai yang hilang diperlakukan
 * sebagai nol agar serialisasi tidak menjatuhkan seluruh dokumen.
 */
function angka(nilai: Prisma.Decimal | string | number | null | undefined) {
  return toDecimal(nilai ?? 0);
}

function serialize(row: CashAdvanceRow) {
  return {
    id: row.id,
    number: row.number,
    rabId: row.rabId,
    rab: row.rab,
    // Persentase adalah catatan turunan — null kalau nilainya belum bisa
    // dihitung (misalnya nilai kontrak nol).
    percent: row.percent === null || row.percent === undefined ? null : angka(row.percent).toString(),
    amount: money(angka(row.amount)).toString(),
    contractValue: money(angka(row.contractValue)).toString(),
    requestDate: row.requestDate ? isoDate(startOfUtcDay(row.requestDate)) : null,
    disbursedAt: row.disbursedAt ? isoDate(startOfUtcDay(row.disbursedAt)) : null,
    transferRef: row.transferRef ?? null,
    status: row.status,
    notes: row.notes ?? null,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy.name,
    reviewedByName: row.reviewedBy?.name ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNote: row.reviewNote ?? null,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    // Nomor PDF & blok tanda tangan untuk dokumen cetak.
    documentNumber: row.documentNumber ?? null,
    rmDate: row.rmDate ? isoDate(startOfUtcDay(row.rmDate)) : null,
    invoiceDueDate: row.invoiceDueDate ? isoDate(startOfUtcDay(row.invoiceDueDate)) : null,
    signerName: row.signerName ?? null,
    signerTitle: row.signerTitle ?? null,
    approverName: row.approverName ?? null,
    approverTitle: row.approverTitle ?? null,
    directorName: row.directorName ?? null,
    directorTitle: row.directorTitle ?? null,
    signPlace: row.signPlace ?? null,
    signatureDate: row.signatureDate ? isoDate(startOfUtcDay(row.signatureDate)) : null,
    // Tabel anggaran per lokasi untuk dokumen cetak.
    budgetEntries: normalisasiBudgetEntries(row.budgetEntries),
    // Offset efektif: nominal DBM ditambah penyesuaian yang mengikat.
    // Angka inilah yang benar-benar memotong termin — bukan `amount`.
    effectiveAmount: effectiveAdvanceOffset(
      row.amount,
      (row.adjustments ?? []).map((adj) => ({
        direction: adj.direction as AdjustmentDirection,
        amount: adj.amount,
      }))
    ).toString(),
    // Rincian item ration — urut menurut nomor baris.
    items: (row.items ?? []).map(serializeItem),
  };
}

export type CashAdvance = ReturnType<typeof serialize>;

/**
 * Total DBM yang sudah "memakai" kuota nilai kontrak.
 *
 * Hanya DBM yang sudah disetujui atasan dan yang sudah dicairkan yang menghitung:
 * DBM yang masih draft atau ditolak belum, sehingga belum boleh memblokir DBM lain.
 *
 * Pembacaan ini selalu memakai filter status eksplisit dan selalu dijalankan di
 * dalam transaksi yang mengunci baris RAB proyek, supaya dua DBM pada proyek
 * yang sama tidak bisa membaca kuota yang sama lalu sama-sama lolos.
 */
async function reservedAmount(tx: Prisma.TransactionClient, rabId: string, excludeId?: string) {
  const reserved = await tx.cashAdvance.aggregate({
    where: {
      rabId,
      status: { in: ["APPROVED_INTERNAL", "CAIR"] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    _sum: { amount: true },
  });
  return money(toDecimal(reserved._sum.amount ?? 0));
}

/**
 * Kunci baris RAB proyek sampai transaksi selesai.
 *
 * Penguncian baris proyek membuat dua permintaan DBM pada proyek yang sama
 * saling menunggu: yang kedua baru membaca kuota DBM setelah yang pertama
 * selesai menulis. Tanpa ini, keduanya bisa membaca kuota yang sama dan
 * total DBM melampaui nilai kontrak.
 */
async function lockRab(tx: Prisma.TransactionClient, rabId: string) {
  await tx.$queryRaw`SELECT id FROM "Rab" WHERE id = ${rabId} FOR UPDATE`;
}

/** Daftar status DBM yang dikenal — dipakai memfilter query daftar. */
const CASH_ADVANCE_STATUSES: CashAdvanceStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
];

export async function listCashAdvances(query: {
  page?: unknown;
  pageSize?: unknown;
  rabId?: string;
  status?: string;
  search?: string;
}) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  // Status yang tak dikenal diabaikan, bukan diteruskan ke Prisma: enum yang
  // tak sah akan jadi galat 500, sementara filter yang tak sengaja jadi kosong
  // lebih membingungkan lagi.
  const status = CASH_ADVANCE_STATUSES.find((s) => s === query.status);

  const where: Prisma.CashAdvanceWhereInput = {
    ...(query.rabId ? { rabId: query.rabId } : {}),
    ...(status ? { status } : {}),
    ...(query.search
      ? { number: { contains: query.search, mode: "insensitive" } }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.cashAdvance.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include }),
    prisma.cashAdvance.count({ where }),
  ]);

  return { items: rows.map(serialize), meta: buildMeta(page, pageSize, total) };
}

export async function getCashAdvance(id: string) {
  const row = await prisma.cashAdvance.findUnique({ where: { id }, include });
  if (!row) throw ApiError.notFound("DBM tidak ditemukan");
  return serialize(row);
}

/**
 * Buat DBM baru.
 *
 * Nilai kontrak diambil dari `Rab.subtotal` — belum termasuk PPN — lalu
 * dibekukan di dalam dokumen. Nominal dihitung server dari persentase yang
 * diminta.
 *
 * Pembuatan dan pemeriksaan batasnya berjalan di dalam satu transaksi yang
 * mengunci baris RAB proyek: jumlah DBM dibatasi oleh nilai kontrak RAB saat
 * ini, sedangkan nominal tiap DBM memakai nilai kontrak beku saat dokumen
 * dibuat. Kunci baris memastikan dua DBM pada proyek yang sama tidak bisa
 * sama-sama membaca kuota yang sama lalu sama-sama lolos.
 */
export async function createCashAdvance(input: CashAdvanceInput, userId: string) {
  assertAmountValid(input.amount);

  const created = await prisma.$transaction(async (tx) => {
    const rab = await tx.rab.findUnique({
      where: { id: input.rabId },
      select: { id: true, subtotal: true },
    });
    if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

    // Kunci proyek dulu: quota DBM dibaca setelah semua DBM lain pada proyek
    // yang sama yang sedang berjalan selesai menulis.
    await lockRab(tx, input.rabId);

    // Batas DBM memakai nilai kontrak RAB saat ini.
    const contractValueNow = contractValueOf(rab);
    // Nominal adalah angka mutlak dari pemohon, dibulatkan sebagai uang.
    const amount = money(toDecimal(input.amount));

    // Batas jumlah DBM per proyek: inilah penjaga yang tersisa setelah
    // nominal berpindah ke sisi pemohon. Tanpa batas ini, uang muka bisa
    // melebihi nilai kontrak proyek.
    const used = await reservedAmount(tx, input.rabId);
    if (used.plus(amount).greaterThan(contractValueNow)) {
      throw ApiError.badRequest(advanceLimitError(contractValueNow.minus(used), amount));
    }

    // Persentase diturunkan dari nominal terhadap nilai kontrak — catatan
    // turunan untuk laporan, tak pernah menentukan nominal.
    const percent = derivePercent(amount, contractValueNow);

    // Nomor dialokasikan di dalam transaksi: nomor yang sudah terpakai tidak
    // boleh tersisa bila pembuatan DBMnya batal.
    const number = await allocateDocumentNumber("DBM", tx);

    return tx.cashAdvance.create({
      data: {
        number,
        rabId: input.rabId,
        percent,
        amount,
        contractValue: contractValueNow,
        requestDate: parseDateOnly(input.requestDate),
        notes: input.notes ?? null,
        requestedById: userId,
      },
      include,
    });
  });

  return serialize(created);
}

/**
 * Sunting isi DBM.
 *
 * Hanya boleh saat masih draft atau setelah ditolak. Setelah atasan memeriksa,
 * mengubah isinya berarti persetujuan yang tercatat melekat pada dokumen yang
 * bukan lagi dokumen yang dibaca saat memutuskan.
 *
 * Nilai kontrak acuan diambil dari dokumen yang ada, bukan dihitung ulang dari
 * RAB sekarang: begitulah persentase turunan lama tetap berarti meski RAB
 * dirubah.
 *
 * Batas jumlah DBM per proyek diperiksa ulang saat penyunting: sejak DBM
 * dibuat, DBM lain pada proyek yang sama bisa saja menyetujui kuota dan
 * menyisakan sisa yang tak cukup untuk nominal baru ini.
 */
export async function updateCashAdvance(
  id: string,
  input: CashAdvanceUpdateInput,
  actor: CashAdvanceActor
) {
  assertAmountValid(input.amount);

  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: {
      id: true,
      rabId: true,
      status: true,
      number: true,
      amount: true,
      contractValue: true,
      requestedById: true,
    },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  // Hanya pengaju DBM ini atau Admin yang boleh menyuntingnya.
  assertOwnership(existing, actor);

  if (!["DRAFT", "REJECTED"].includes(existing.status)) {
    throw ApiError.badRequest(
      "DBM yang sudah diperiksa tidak dapat diubah — batalkan lalu buat DBM baru bila perlu"
    );
  }

  // Nilai kontrak dibekukan saat DBM dibuat; penyunting hanya mengubah
  // nominalnya, bukan acuan nilainya.
  const contractValue = money(toDecimal(existing.contractValue));
  const amount = money(toDecimal(input.amount));

  // Batas jumlah DBM per proyek tetap berlaku saat menyunting.
  const updated = await prisma.$transaction(async (tx) => {
    const rab = await tx.rab.findUnique({
      where: { id: existing.rabId },
      select: { id: true, subtotal: true },
    });
    if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

    await lockRab(tx, existing.rabId);

    const contractValueNow = contractValueOf(rab);
    const used = await reservedAmount(tx, existing.rabId, existing.id);
    if (used.plus(amount).greaterThan(contractValueNow)) {
      throw ApiError.badRequest(advanceLimitError(contractValueNow.minus(used), amount));
    }

    // Persentase turunan mengikuti nilai kontrak yang dibekukan, bukan RAB
    // sekarang — supaya catatan persentase punya acuan yang sama seperti
    // saat dokumen dibuat.
    const percent = derivePercent(amount, contractValue);

    // Kembali ke draft setelah ditolak hanya sah lewat daftar transisi yang sama.
    if (existing.status === "REJECTED") {
      assertTransition(existing.status, "DRAFT");
    }

    return tx.cashAdvance.update({
      where: { id },
      data: {
        percent,
        amount,
        requestDate: parseDateOnly(input.requestDate),
        // Catatan lama tidak ditimpa bila klien tidak mengirim field ini.
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        // Revisi setelah penolakan mengembalikan dokumen ke draft: keputusan lama
        // tidak boleh menempel pada isi yang sudah berubah. Transisinya tetap
        // melewati `assertTransition` supaya daftar transisi tetap satu sumber.
        ...(existing.status === "REJECTED"
          ? {
              status: "DRAFT" as const,
              reviewedById: null,
              reviewedAt: null,
              reviewNote: null,
            }
          : {}),
      },
      include,
    });
  });

  return serialize(updated);
}

/** Kirim DBM ke atasan. */
export async function submitCashAdvance(id: string, actor: CashAdvanceActor) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  // Hanya pengaju DBM ini atau Admin yang boleh mengirimkannya.
  assertOwnership(existing, actor);

  assertTransition(existing.status, "SUBMITTED");

  const updated = await prisma.cashAdvance.update({
    where: { id },
    data: { status: "SUBMITTED", submittedAt: new Date() },
    include,
  });
  return serialize(updated);
}

/**
 * Keputusan atasan atas DBM.
 *
 * Batas total DBM diperiksa ulang di sini: sejak DBM dibuat, DBM lain pada
 * proyek yang sama bisa saja menunggu keputusan dan baru disetujui sekarang,
 * sehingga kuota nilai kontrak bisa saja sudah terpakai.
 *
 * Pemeriksaan batas memakai nilai kontrak RAB saat ini — sama seperti saat
 * pembuatan DBM — sedangkan nominal yang dibandingkan tetap `existing.amount`,
 * yaitu nominal beku dokumen yang memakai nilai kontrak saat DBM dibuat.
 *
 * Pemeriksaan berjalan di dalam transaksi yang mengunci baris RAB proyek,
 * supaya dua persetujuan yang datang bersamaan tidak bisa sama-sama membaca
 * kuota yang sama lalu sama-sama lolos.
 */
export async function reviewCashAdvance(
  id: string,
  input: CashAdvanceReviewInput,
  userId: string
) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: {
      id: true,
      rabId: true,
      status: true,
      number: true,
      amount: true,
      contractValue: true,
    },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  const next: CashAdvanceStatus = input.decision === "APPROVED" ? "APPROVED_INTERNAL" : "REJECTED";
  assertTransition(existing.status, next);

  if (next !== "APPROVED_INTERNAL") {
    const updated = await prisma.cashAdvance.update({
      where: { id },
      data: {
        status: next,
        reviewedById: userId,
        reviewedAt: new Date(),
        reviewNote: input.note ?? null,
      },
      include,
    });
    return serialize(updated);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rab = await tx.rab.findUnique({
      where: { id: existing.rabId },
      select: { id: true, subtotal: true },
    });
    if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

    // Kunci proyek dulu: quota DBM dibaca setelah semua DBM lain pada proyek
    // yang sama yang sedang berjalan selesai menulis.
    await lockRab(tx, existing.rabId);

    // Batas DBM memakai nilai kontrak RAB saat ini.
    const contractValueNow = contractValueOf(rab);
    // Nominal yang dibandingkan tetap nominal beku dokumen.
    const amount = money(toDecimal(existing.amount));

    const used = await reservedAmount(tx, existing.rabId, existing.id);
    if (used.plus(amount).greaterThan(contractValueNow)) {
      throw ApiError.badRequest(
        `DBM ${existing.number} tidak dapat disetujui: ${advanceLimitError(
          contractValueNow.minus(used),
          amount
        )}`
      );
    }

    return tx.cashAdvance.update({
      where: { id },
      data: {
        status: next,
        reviewedById: userId,
        reviewedAt: new Date(),
        reviewNote: input.note ?? null,
      },
      include,
    });
  });

  return serialize(updated);
}

/**
 * Catat pencairan DBM (transfer keluar).
 *
 * Pencairan berjalan di dalam transaksi yang mengunci baris RAB proyek.
 * Alasannya: pembuatan termin billing juga mengunci baris RAB yang sama, dan
 * pemotongan DBM di termin bergantung pada nilai DBM yang sudah dicairkan.
 * Tanpa kunci yang sama di kedua sisi, pencairan DBM bisa menyelinap tepat di
 * antara pembacaan `billedSoFar` dan penulisan termin, sehingga
 * `previousValue` termin yang tersimpan tidak lagi mencerminkan DBM pada saat
 * termin dibuat.
 */
export async function disburseCashAdvance(id: string, input: CashAdvanceDisburseInput) {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.cashAdvance.findUnique({
      where: { id },
      select: { id: true, rabId: true, status: true },
    });
    if (!existing) throw ApiError.notFound("DBM tidak ditemukan");
    assertTransition(existing.status, "CAIR");

    // Kunci proyek dulu: pencairan DBM dan pembuatan termin pada proyek yang
    // sama saling menunggu, sehingga nilai DBM yang dipotong di termin selalu
    // mencerminkan DBM saat termin itu dibuat.
    await lockRab(tx, existing.rabId);

    return tx.cashAdvance.update({
      where: { id },
      data: {
        status: "CAIR",
        disbursedAt: parseDateOnly(input.disbursedAt),
        transferRef: input.transferRef.trim(),
      },
      include,
    });
  });
  return serialize(updated);
}

/**
 * Batalkan DBM.
 *
 * Pembatalan DBM yang sudah disetujui atasan hanya boleh dilakukan Admin.
 * Alasannya mendasar: pembatalan melepas kuota nilai kontrak yang sedang
 * dipakai — `reservedAmount` hanya menghitung DBM berstatus `APPROVED_INTERNAL`
 * dan `CAIR` — sehingga pembatalan oleh Editor membuka jalan bagi total DBM
 * melampaui nilai kontrak, yang dilarang spec §4 dan §8.
 *
 * Aturan ini tetap di service, bukan di rute: rute hanya mengatur peran umum
 * (Admin dan Editor boleh masuk), sedangkan kewenangan per status milik
 * service.
 */
export async function cancelCashAdvance(id: string, actor: CashAdvanceActor) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  // Hanya pengaju DBM ini atau Admin yang boleh membatalkannya.
  assertOwnership(existing, actor);

  assertTransition(existing.status, "CANCELLED");

  // DBM yang sudah disetujui hanya boleh dibatalkan Admin.
  if (actor.role !== "ADMIN" && !EDITOR_CANCELABLE_STATUSES.includes(existing.status)) {
    throw ApiError.forbidden("DBM yang sudah disetujui hanya dapat dibatalkan oleh Admin");
  }

  const updated = await prisma.cashAdvance.update({
    where: { id },
    data: { status: "CANCELLED" },
    include,
  });
  return serialize(updated);
}

/** Hapus DBM — hanya draf. Setelah dikirim, riwayatnya harus tetap terbaca. */
export async function deleteCashAdvance(id: string, actor: CashAdvanceActor) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  // Hanya pengaju DBM ini atau Admin yang boleh menghapusnya.
  assertOwnership(existing, actor);

  if (existing.status !== "DRAFT") {
    throw ApiError.badRequest(
      "DBM yang sudah dikirim tidak dapat dihapus — batalkan saja agar jejaknya tetap ada"
    );
  }
  await prisma.cashAdvance.delete({ where: { id } });
}
