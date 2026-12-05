import { Prisma, type CashAdvanceStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, toDecimal } from "@/utils/money";
import { isoDate, parseDateOnly, startOfUtcDay } from "@/utils/date";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { allocateDocumentNumber } from "@/services/documentNumber.service";
import {
  advanceLimitError,
  computeAdvanceAmount,
  contractValueOf,
} from "@/services/cashAdvance/calc";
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
 *   1. Nominal selalu dihitung server dari nilai kontrak RAB (subtotal, belum
 *      termasuk PPN). Nilai dari klien tidak pernah dipercaya, dan validator
 *      pun tidak menerima field `amount`.
 *   2. Total DBM pada satu proyek tidak boleh melebihi nilai kontrak. Batas ini
 *      diperiksa saat pembuatan dan diperiksa ulang saat persetujuan, karena
 *      dua DBM bisa sama-sama menunggu keputusan dan baru disetujui bergantian.
 *   3. Setelah disetujui, isi DBM tidak bisa diubah dan nilai kontrak acuannya
 *      dibekukan — sehingga riwayat nominal tetap berarti meski RAB dirubah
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

function assertTransition(from: CashAdvanceStatus, to: CashAdvanceStatus) {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw ApiError.badRequest(`DBM tidak dapat berpindah dari ${from} ke ${to}`);
  }
}

const include = {
  requestedBy: { select: { id: true, name: true } },
  reviewedBy: { select: { id: true, name: true } },
  rab: { select: { id: true, number: true, title: true, clientName: true } },
} as const;

type CashAdvanceRow = Prisma.CashAdvanceGetPayload<{ include: typeof include }>;

/**
 * Percent DBM harus berada di antara 0 dan 100.
 *
 * Validator Zod sudah menjaganya, tapi service bisa dipanggil langsung dari
 * tempat lain; helper `computeAdvanceAmount` menormalisasi `null` menjadi 0
 * secara diam-diam sehingga tanpa penjaga kedua persentase di luar rentang
 * akan lolos dan menghasilkan nominal yang tidak masuk akal.
 */
function assertPercentValid(percent: number | null | undefined) {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw ApiError.badRequest("Persentase DBM harus berupa angka antara 0 dan 100 persen");
  }
}

/**
 * Angka dari baris database.
 *
 * Kolom `percent`, `amount`, dan `contractValue` bersifat wajib di basis data,
 * tapi baris dari mock test boleh belum memuat semuanya. Nilai yang hilang
 * diperlakukan sebagai nol agar serialisasi tidak menjatuhkan seluruh dokumen.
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
    percent: angka(row.percent).toString(),
    amount: money(angka(row.amount)).toString(),
    contractValue: money(angka(row.contractValue)).toString(),
    requestDate: row.requestDate ? isoDate(startOfUtcDay(row.requestDate)) : null,
    disbursedAt: row.disbursedAt ? isoDate(startOfUtcDay(row.disbursedAt)) : null,
    transferRef: row.transferRef ?? null,
    status: row.status,
    notes: row.notes ?? null,
    requestedByName: row.requestedBy.name,
    reviewedByName: row.reviewedBy?.name ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNote: row.reviewNote ?? null,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type CashAdvance = ReturnType<typeof serialize>;

/**
 * Total DBM yang sudah "memakai" kuota nilai kontrak.
 *
 * Hanya DBM yang sudah disetujui atasan dan yang sudah dicairkan yang menghitung:
 * DBM yang masih draft atau ditolak belum，顿时 tidak boleh memblokir DBM lain.
 */
async function reservedAmount(rabId: string, excludeId?: string) {
  const reserved = await prisma.cashAdvance.aggregate({
    where: {
      rabId,
      status: { in: ["APPROVED_INTERNAL", "CAIR"] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    _sum: { amount: true },
  });
  return money(toDecimal(reserved._sum.amount ?? 0));
}

export async function listCashAdvances(query: {
  page?: unknown;
  pageSize?: unknown;
  rabId?: string;
  status?: string;
  search?: string;
}) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  const where: Prisma.CashAdvanceWhereInput = {
    ...(query.rabId ? { rabId: query.rabId } : {}),
    ...(query.status ? { status: query.status as CashAdvanceStatus } : {}),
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
 * diminta, dan dibandingkan dengan sisa batas DBM proyek.
 */
export async function createCashAdvance(input: CashAdvanceInput, userId: string) {
  assertPercentValid(input.percent);

  const rab = await prisma.rab.findUnique({
    where: { id: input.rabId },
    select: { id: true, subtotal: true },
  });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const contractValue = contractValueOf(rab);
  const amount = computeAdvanceAmount(contractValue, input.percent);

  const used = await reservedAmount(input.rabId);
  if (used.plus(amount).greaterThan(contractValue)) {
    throw ApiError.badRequest(advanceLimitError(contractValue.minus(used), amount));
  }

  const number = await allocateDocumentNumber("DBM");

  const created = await prisma.cashAdvance.create({
    data: {
      number,
      rabId: input.rabId,
      percent: toDecimal(input.percent),
      amount,
      contractValue,
      requestDate: parseDateOnly(input.requestDate),
      notes: input.notes ?? null,
      requestedById: userId,
    },
    include,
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
 * RAB sekarang: begitulah nominal lama tetap berarti meski RAB dirubah.
 */
export async function updateCashAdvance(id: string, input: CashAdvanceUpdateInput) {
  assertPercentValid(input.percent);

  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true, number: true, amount: true, contractValue: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  if (!["DRAFT", "REJECTED"].includes(existing.status)) {
    throw ApiError.badRequest(
      "DBM yang sudah diperiksa tidak dapat diubah — batalkan lalu buat DBM baru bila perlu"
    );
  }

  // Nilai kontrak dibekukan saat DBM dibuat; penyunting hanya mengubah
  // persentasenya, bukan acuan nilainya.
  const contractValue = money(toDecimal(existing.contractValue));
  const amount = computeAdvanceAmount(contractValue, input.percent);

  const updated = await prisma.cashAdvance.update({
    where: { id },
    data: {
      percent: toDecimal(input.percent),
      amount,
      requestDate: parseDateOnly(input.requestDate),
      notes: input.notes ?? null,
      // Revisi setelah penolakan mengembalikan dokumen ke draft: keputusan lama
      // tidak boleh menempel pada isi yang sudah berubah.
      ...(existing.status === "REJECTED"
        ? { status: "DRAFT" as const, reviewedById: null, reviewedAt: null, reviewNote: null }
        : {}),
    },
    include,
  });

  return serialize(updated);
}

/** Kirim DBM ke atasan. */
export async function submitCashAdvance(id: string) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");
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
      percent: true,
    },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");

  const next: CashAdvanceStatus = input.decision === "APPROVED" ? "APPROVED_INTERNAL" : "REJECTED";
  assertTransition(existing.status, next);

  if (next === "APPROVED_INTERNAL") {
    const used = await reservedAmount(existing.rabId, existing.id);
    const contractValue = money(toDecimal(existing.contractValue));
    const amount = money(toDecimal(existing.amount));
    if (used.plus(amount).greaterThan(contractValue)) {
      throw ApiError.badRequest(
        `DBM ${existing.number} tidak dapat disetujui: ${advanceLimitError(
          contractValue.minus(used),
          amount
        )}`
      );
    }
  }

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

/** Catat pencairan DBM (transfer keluar). */
export async function disburseCashAdvance(id: string, input: CashAdvanceDisburseInput) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");
  assertTransition(existing.status, "CAIR");

  const updated = await prisma.cashAdvance.update({
    where: { id },
    data: {
      status: "CAIR",
      disbursedAt: parseDateOnly(input.disbursedAt),
      transferRef: input.transferRef.trim(),
    },
    include,
  });
  return serialize(updated);
}

/** Batalkan DBM. */
export async function cancelCashAdvance(id: string) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");
  assertTransition(existing.status, "CANCELLED");

  const updated = await prisma.cashAdvance.update({
    where: { id },
    data: { status: "CANCELLED" },
    include,
  });
  return serialize(updated);
}

/** Hapus DBM — hanya draf. Setelah dikirim, riwayatnya harus tetap terbaca. */
export async function deleteCashAdvance(id: string) {
  const existing = await prisma.cashAdvance.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw ApiError.notFound("DBM tidak ditemukan");
  if (existing.status !== "DRAFT") {
    throw ApiError.badRequest(
      "DBM yang sudah dikirim tidak dapat dihapus — batalkan saja agar jejaknya tetap ada"
    );
  }
  await prisma.cashAdvance.delete({ where: { id } });
}
