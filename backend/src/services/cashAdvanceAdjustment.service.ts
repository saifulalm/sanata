import { CashAdvanceAdjustmentStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, toDecimal } from "@/utils/money";
import { parseDateOnly } from "@/utils/date";
import { buildMeta, parsePagination } from "@/utils/pagination";
import { allocateDocumentNumber } from "@/services/documentNumber.service";
import {
  adjustmentLowerBoundError,
  advanceLimitError,
  effectiveAdvanceOffset,
  quotaAdvanceTotal,
  signedAdjustment,
  type AdjustmentDirection,
} from "@/services/cashAdvance/calc";
import type {
  CashAdvanceAdjustmentDisburseInput,
  CashAdvanceAdjustmentInput,
  CashAdvanceAdjustmentReviewInput,
  CashAdvanceAdjustmentUpdateInput,
} from "@/validators/cashAdvanceAdjustment.validator";

/**
 * Service dokumen penyesuaian DBM (koreksi nominal uang muka).
 *
 * Menyesuaikan DBM yang ternyata salah: transfer keluar hanya
 * 8% padahal dideklarasikan 10%, atau klien mengembalikan sebagian uang
 * muka. Bentuk koreksinya adalah dokumen tersendiri — bukan kolom pada DBM,
 * bukan batal-lalu-buat-baru — supaya koreksi berulang (saling
 * meniadakan) tetap punya jejak persetujuan penuh.
 *
 * Aturan yang dijaga modul ini:
 *
 *   1. **Hanya DBM berstatus `CAIR` yang bisa dikoreksi.** DBM yang belum
 *      dicairkan belum pernah ada uang yang bergerak, jadi nominalnya masih
 *      bisa disunting lewat alur DBM yang sudah ada.
 *   2. **Batas bawah per DBM** — `effectiveOffset(dbm) >= 0`. Yang dipotong
 *      termin adalah offset efektif milik masing-masing DBM, jadi DBM Rp 3
 *      juta tak boleh dikoreksi turun melebihi Rp 3 juta, meski proyek yang
 *      sama punya DBM lain yang lebih besar.
 *   3. **Batas atas per proyek** — kuota nilai kontrak dibandingkan terhadap
 *      `Rab.subtotal` saat ini. `KURANG` membebaskan kuota, jadi hanya
 *      `TAMBAH` yang bisa ditolak batas atas.
 *   4. **Kuota hanya dipesan penyesuaian berstatus `APPROVED_INTERNAL` atau
 *      `CAIR`.** Proposal `DRAFT`/`SUBMITTED` tak memesan kuota — sama
 *      seperti DBM: dokumen yang masih draf tak membatasi dokumen lain.
 *   5. **Setelah `APPROVED_INTERNAL`, isi tak bisa diubah.**
 *   6. **`CAIR` tak bisa dibatalkan** — uang sudah bergerak; koreksi terhadap
 *      koreksi dibuat sebagai penyesuaian baru.
 */

/** Status penyesuaian yang sudah mengikat dan tak bisa dibatalkan. */
const BINDING_STATUSES = ["APPROVED_INTERNAL", "CAIR"] as const;

/** Status penyesuaian yang bisa dibatalkan oleh pemiliknya (Editor/Admin). */
const OWNER_CANCELABLE_STATUSES: CashAdvanceAdjustmentStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "REJECTED",
];

/** Transisi status penyesuaian yang diizinkan. */
const ALLOWED_TRANSITIONS: Record<
  CashAdvanceAdjustmentStatus,
  CashAdvanceAdjustmentStatus[]
> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED_INTERNAL", "REJECTED", "DRAFT", "CANCELLED"],
  APPROVED_INTERNAL: ["CAIR", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  CANCELLED: [],
  CAIR: [],
};

/**
 * Pelaku yang menjalankan aksi terhadap sebuah penyesuaian.
 *
 * `id` dipakai untuk memeriksa kepemilikan dokumen, `role` untuk kewenangan
 * khusus seperti pembatalan penyesuaian yang sudah disetujui.
 */
export type CashAdvanceAdjustmentActor = {
  id: string;
  role: string;
};

/** Status penyesuaian yang dikenal — dipakai memfilter query daftar. */
const ADJUSTMENT_STATUSES: CashAdvanceAdjustmentStatus[] = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED_INTERNAL",
  "REJECTED",
  "CANCELLED",
  "CAIR",
];

/**
 * Periksa kepemilikan: apakah pelaku berhak mengubah dokumen ini.
 *
 * Penyesuaian adalah milik pengajunya. Orang lain boleh menyentuhnya hanya
 * kalau dia Admin — sehingga proposal milik satu orang tak bisa diubah atau
 * dibatalkan oleh editor lain yang kebetulan punya akses endpoint yang sama.
 */
function assertOwnership(
  existing: { requestedById: string },
  actor: CashAdvanceAdjustmentActor,
  pesan = "Penyesuaian ini milik pengaju lain — hanya Admin yang dapat mengubahnya"
) {
  if (existing.requestedById !== actor.id && actor.role !== "ADMIN") {
    throw ApiError.forbidden(pesan);
  }
}

function assertTransition(from: CashAdvanceAdjustmentStatus, to: CashAdvanceAdjustmentStatus) {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw ApiError.badRequest(`Penyesuaian tidak dapat berpindah dari ${from} ke ${to}`);
  }
}

/**
 * Kunci baris RAB proyek sampai transaksi selesai.
 *
 * Penguncian membuat dua proposal penyesuaian pada proyek yang sama saling
 * menunggu: yang kedua baru membaca kuota setelah yang pertama selesai
 * menulis. Tanpa ini, keduanya bisa membaca kuota yang sama dan dua
 * proposal `KURANG` sama-sama lolos — offset efektifnya jadi negatif.
 */
async function lockRab(tx: Prisma.TransactionClient, rabId: string) {
  await tx.$queryRaw`SELECT id FROM "Rab" WHERE id = ${rabId} FOR UPDATE`;
}

/**
 * Baca satu DBM beserta penyesuaian yang mengikat.
 *
 * Penyesuaian yang dimuat hanya berstatus `APPROVED_INTERNAL` atau `CAIR`,
 * karena dua-duanya sudah mengikat: batas bawah per-DBM harus menghitungnya,
 * dan penyesuaian milik dua DBM berbeda tak bisa saling meniadakan.
 *
 * Pemanggil WAJIB sudah mengunci baris RAB proyek sebelum memanggil ini.
 * Urutan itu penting: pembacaan di bawah penguncian membuat snapshot data
 * yang konsisten — dua proposal yang sama-sama berjalan lalu bergantian
 * menulis, bukan sama-sama membaca nilai lama lalu sama-sama lolos.
 */
async function muatKonteks(tx: Prisma.TransactionClient, cashAdvanceId: string) {
  const dbm = await tx.cashAdvance.findUnique({
    where: { id: cashAdvanceId },
    select: { id: true, number: true, rabId: true, amount: true, status: true },
  });
  if (!dbm) throw ApiError.notFound("DBM tidak ditemukan");

  const adjustments = await tx.cashAdvanceAdjustment.findMany({
    where: { cashAdvanceId, status: { in: [...BINDING_STATUSES] } },
    select: { id: true, direction: true, amount: true },
  });

  return { dbm, adjustments };
}

/**
 * Baca DBM induk saja — tanpa penyesuaian — untuk mengetahui proyeknya.
 *
 * Proyeknya dibutuhkan lebih dulu karena baris RAB proyek harus dikunci
 * sebelum penyesuaian dibaca. Pembacaan penyesuaian yang mendahului kunci
 * membuat penguncian tak berguna: dua proposal yang sama-sama berjalan
 * akan membaca offset efektif yang sama lalu sama-sama lolos batas bawah.
 */
async function muatDbm(tx: Prisma.TransactionClient, cashAdvanceId: string) {
  const dbm = await tx.cashAdvance.findUnique({
    where: { id: cashAdvanceId },
    select: { id: true, number: true, rabId: true, amount: true, status: true },
  });
  if (!dbm) throw ApiError.notFound("DBM tidak ditemukan");
  return dbm;
}

/**
 * Kuota nilai kontrak yang sudah terpakai pada satu proyek.
 *
 * Hanya DBM berstatus `APPROVED_INTERNAL`/`CAIR` yang ikut, dan hanya
 * penyesuaian berstatus sama yang mengikat. `KURANG` membebaskan kuota.
 */
async function bacaKuota(
  tx: Prisma.TransactionClient,
  rabId: string,
  excludeAdjustmentId?: string
) {
  const dbms = await tx.cashAdvance.findMany({
    where: { rabId, status: { in: ["APPROVED_INTERNAL", "CAIR"] } },
    select: {
      id: true,
      amount: true,
      adjustments: {
        where: { status: { in: [...BINDING_STATUSES] } },
        select: { id: true, direction: true, amount: true },
      },
    },
  });

  return quotaAdvanceTotal(
    dbms.map((dbm) => ({
      amount: dbm.amount,
      adjustments: dbm.adjustments
        .filter((adj) => adj.id !== excludeAdjustmentId)
        .map((adj) => ({
          direction: adj.direction as AdjustmentDirection,
          amount: adj.amount,
        })),
    }))
  );
}

/**
 * Pastikan koreksi `KURANG` tak melampaui nominal DBM induknya.
 *
 * Batas ini **per DBM**, bukan per proyek: yang dipotong termin adalah offset
 * efektif milik masing-masing DBM. Bila batasnya per proyek, satu DBM bisa
 * dihapus seluruhnya sehingga DBM lain menggantung dan histogram "uang muka
 * per DBM" tak lagi bisa dipercaya.
 *
 * Yang diperiksa adalah offset efektif **setelah** proposal ini ikut
 * dihitung: `dbm.amount + Σ penyesuaian yang sudah mengikat + proposal ini`.
 * Penyesuaian yang sudah mengikat ikut dihitung karena ia sudah disetujui
 * atasan dan tak bisa dibatalkan — jadi harus menggigit sejak disetujui.
 * Inilah yang menangkap dua proposal `KURANG` yang sama-sama menunggu
 * keputusan: yang kedua tak bisa lolos kalau yang pertama sudah mengikat.
 */
function assertLowerBound(
  dbmAmount: Prisma.Decimal,
  binding: Array<{ direction: AdjustmentDirection; amount: Prisma.Decimal }>,
  proposedSigned: Prisma.Decimal
) {
  const offset = effectiveAdvanceOffset(dbmAmount, [
    ...binding.map((adj) => ({ direction: adj.direction, amount: adj.amount })),
    { direction: proposedSigned.isNegative() ? "KURANG" : "TAMBAH", amount: proposedSigned.abs() },
  ]);

  if (offset.isNegative()) {
    throw ApiError.badRequest(adjustmentLowerBoundError(dbmAmount, proposedSigned.abs()));
  }
}

/**
 * Pastikan koreksi `TAMBAH` masih muat dalam kuota nilai kontrak proyek.
 *
 * Kuota dibandingkan terhadap `Rab.subtotal` **saat ini**, bukan
 * `contractValue` beku milik DBM: kuota adalah "porsi nilai kontrak yang
 * sudah terpakai", dan porsi itu harus relatif terhadap nilai kontrak yang
 * berlaku sekarang.
 *
 * `KURANG` tak pernah diuji terhadap rumus ini — koreksi ke bawah justru
 * membuat kuota longgar.
 */
async function assertUpperBound(
  tx: Prisma.TransactionClient,
  rabId: string,
  signed: Prisma.Decimal,
  excludeAdjustmentId?: string
) {
  if (signed.isNegative() || signed.isZero()) return;

  const rab = await tx.rab.findUnique({
    where: { id: rabId },
    select: { id: true, subtotal: true },
  });
  if (!rab) throw ApiError.notFound("Proyek/RAB tidak ditemukan");

  const kontrak = money(toDecimal(rab.subtotal));
  const terpakai = await bacaKuota(tx, rabId, excludeAdjustmentId);

  if (terpakai.plus(signed).greaterThan(kontrak)) {
    throw ApiError.badRequest(advanceLimitError(kontrak.minus(terpakai), signed));
  }
}

const include = {
  requestedBy: { select: { id: true, name: true } },
  reviewedBy: { select: { id: true, name: true } },
  cashAdvance: { select: { id: true, number: true, amount: true } },
} as const;

type AdjustmentRow = Prisma.CashAdvanceAdjustmentGetPayload<{ include: typeof include }>;

/**
 * Serialisasi satu baris penyesuaian.
 *
 * Angka uang dikirim sebagai string supaya presisi rupiah terjaga, dan
 * `signedAmount` ikut dikirim supaya frontend tak perlu menghitung ulang
 * tanda — frontend tak punya helper `signedAdjustment`.
 */
function serialize(row: AdjustmentRow) {
  const signed = signedAdjustment(row.direction as AdjustmentDirection, row.amount);
  return {
    id: row.id,
    number: row.number,
    cashAdvanceId: row.cashAdvanceId,
    rabId: row.rabId,
    direction: row.direction,
    amount: money(toDecimal(row.amount)).toString(),
    signedAmount: signed.toString(),
    reason: row.reason,
    status: row.status,
    requestDate: row.requestDate.toISOString().slice(0, 10),
    disbursedAt: row.disbursedAt ? row.disbursedAt.toISOString().slice(0, 10) : null,
    transferRef: row.transferRef,
    notes: row.notes,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy.name,
    reviewedByName: row.reviewedBy?.name ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    cashAdvanceNumber: row.cashAdvance?.number ?? null,
  };
}

/**
 * Daftar penyesuaian, dengan filter dan paginasi.
 *
 * `status` yang tak dikenal diabaikan, bukan diteruskan — filter yang salah
 * ketik akan diam-diam menampilkan semua dokumen, dan pemanggil menyangka
 * daftarnya sudah terfilter.
 */
export async function listAdjustments(query: {
  page?: unknown;
  pageSize?: unknown;
  rabId?: string;
  cashAdvanceId?: string;
  status?: string;
  search?: string;
}) {
  const { page, pageSize, skip, take } = parsePagination(query as Record<string, unknown>);

  const where: Prisma.CashAdvanceAdjustmentWhereInput = {
    ...(query.rabId ? { rabId: query.rabId } : {}),
    ...(query.cashAdvanceId ? { cashAdvanceId: query.cashAdvanceId } : {}),
    ...(query.status && ADJUSTMENT_STATUSES.includes(query.status as CashAdvanceAdjustmentStatus)
      ? { status: query.status as CashAdvanceAdjustmentStatus }
      : {}),
    ...(query.search
      ? {
          OR: [
            { number: { contains: query.search, mode: "insensitive" } },
            { reason: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.cashAdvanceAdjustment.findMany({
      where,
      include,
      orderBy: { createdAt: "desc" },
      skip,
      take,
    }),
    prisma.cashAdvanceAdjustment.count({ where }),
  ]);

  return { items: rows.map(serialize), meta: buildMeta(page, pageSize, total) };
}

/** Detail satu penyesuaian. */
export async function getAdjustment(id: string) {
  const row = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    include,
  });
  if (!row) throw ApiError.notFound("Penyesuaian tidak ditemukan");
  return serialize(row);
}

/**
 * Buat proposal penyesuaian (draf).
 *
 * Pemeriksaan batas bawah dan batas atas berjalan di sini **dan** diulang
 * saat persetujuan: sejak proposal dibuat, penyesuaian lain pada DBM yang
 * sama bisa saja sudah disetujui dan dicairkan — dua proposal `KURANG` yang
 * sama-sama menunggu keputusan tak boleh sama-sama lolos.
 *
 * Proposal berstatus `DRAFT` **tidak** memesan kuota proyek (spec §4.3a),
 * jadi pemeriksaan batas atas di sini hanya menolak kalau kuota yang sudah
 * terpakai tak cukup untuk proposal ini.
 */
export async function createAdjustment(
  input: CashAdvanceAdjustmentInput,
  userId: string,
  cashAdvanceId: string
) {
  const created = await prisma.$transaction(async (tx) => {
    // DBM dibaca lebih dulu supaya proyeknya diketahui, lalu baris RAB
    // dikunci, baru penyesuaian dibaca. Urutan "kunci sebelum baca" inilah
    // yang membuat dua proposal `KURANG` tak bisa sama-sama lolos batas
    // bawah: yang kedua menunggu sampai yang pertama selesai menulis.
    const dbm = await muatDbm(tx, cashAdvanceId);

    // Hanya DBM yang sudah dicairkan yang bisa dikoreksi.
    if (dbm.status !== "CAIR") {
      throw ApiError.badRequest(
        `Hanya DBM yang sudah dicairkan yang bisa dikoreksi — DBM ${dbm.number} berstatus ${dbm.status}`
      );
    }

    // Kunci proyek dulu: kuota dan batas bawah dibaca setelah semua proposal
    // lain pada proyek yang sama yang sedang berjalan selesai menulis.
    await lockRab(tx, dbm.rabId);

    const { adjustments } = await muatKonteks(tx, cashAdvanceId);

    const signed = signedAdjustment(input.direction, input.amount);
    const dbmAmount = money(toDecimal(dbm.amount));

    // Batas bawah per-DBM: hanya `KURANG` yang bisa melanggarnya.
    assertLowerBound(dbmAmount, adjustments, signed);

    // Batas atas kuota proyek: hanya `TAMBAH` yang bisa melanggarnya.
    await assertUpperBound(tx, dbm.rabId, signed);

    // Nomor dialokasikan di dalam transaksi: nomor yang sudah terpakai tak
    // boleh tersisa bila pembuatan proposalnya batal.
    const number = await allocateDocumentNumber("ADJ_DBM", tx);

    return tx.cashAdvanceAdjustment.create({
      data: {
        number,
        cashAdvanceId: dbm.id,
        // `rabId` disalin dari DBM induk: penyesuaian adalah bagian dari DBM,
        // bukan dokumen terpisah, dan proyeknya tak pernah berubah.
        rabId: dbm.rabId,
        direction: input.direction,
        amount: money(toDecimal(input.amount)),
        reason: input.reason.trim(),
        status: "DRAFT",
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
 * Sunting isi proposal yang masih bisa diubah.
 *
 * Hanya boleh saat masih draf atau setelah ditolak. Setelah atasan
 * memeriksa, mengubah isinya berarti persetujuan yang tercatat melekat
 * pada dokumen yang bukan lagi dokumen yang dibaca saat memutuskan.
 */
export async function updateAdjustment(
  id: string,
  input: CashAdvanceAdjustmentUpdateInput,
  actor: CashAdvanceAdjustmentActor
) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true, cashAdvanceId: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  // Hanya pengaju proposal ini atau Admin yang boleh menyuntingnya.
  assertOwnership(existing, actor);

  if (!["DRAFT", "REJECTED"].includes(existing.status)) {
    throw ApiError.badRequest(
      "Penyesuaian yang sudah diperiksa tidak dapat diubah — batalkan lalu buat proposal baru bila perlu"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Urutan kunci-lebih-dulu: DBM dibaca untuk mendapat proyeknya, baris
    // RAB dikunci, baru penyesuaian dibaca. Tanpa itu, suntingan yang
    // berjalan bersamaan bisa membaca offset efektif yang sama.
    const dbm = await muatDbm(tx, existing.cashAdvanceId);

    if (dbm.status !== "CAIR") {
      throw ApiError.badRequest("Hanya DBM yang sudah dicairkan yang bisa dikoreksi");
    }

    await lockRab(tx, dbm.rabId);

    const { adjustments } = await muatKonteks(tx, existing.cashAdvanceId);

    const signed = signedAdjustment(input.direction, input.amount);
    const dbmAmount = money(toDecimal(dbm.amount));

    // Batas bawah dihitung terhadap penyesuaian yang mengikat, tak termasuk
    // proposal ini sendiri (statusnya masih `DRAFT`/`REJECTED`).
    assertLowerBound(dbmAmount, adjustments, signed);
    await assertUpperBound(tx, dbm.rabId, signed);

    // Kembali ke draft setelah ditolak hanya sah lewat daftar transisi yang sama.
    if (existing.status === "REJECTED") {
      assertTransition(existing.status, "DRAFT");
    }

    return tx.cashAdvanceAdjustment.update({
      where: { id },
      data: {
        direction: input.direction,
        amount: money(toDecimal(input.amount)),
        reason: input.reason.trim(),
        requestDate: parseDateOnly(input.requestDate),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        // Revisi setelah penolakan mengembalikan dokumen ke draft: keputusan
        // lama tak boleh menempel pada isi yang sudah berubah.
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

/** Hapus proposal yang masih draf. Setelah dikirim, riwayatnya harus tetap terbaca. */
export async function deleteAdjustment(id: string, actor: CashAdvanceAdjustmentActor) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  // Hanya pengaju proposal ini atau Admin yang boleh menghapusnya.
  assertOwnership(existing, actor);

  if (existing.status !== "DRAFT") {
    throw ApiError.badRequest(
      "Penyesuaian yang sudah dikirim tidak dapat dihapus — batalkan saja agar jejaknya tetap ada"
    );
  }

  await prisma.cashAdvanceAdjustment.delete({ where: { id } });
}

/** Kirim proposal ke atasan untuk diperiksa. */
export async function submitAdjustment(id: string, actor: CashAdvanceAdjustmentActor) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  // Hanya pengaju proposal ini atau Admin yang boleh mengirimkannya.
  assertOwnership(existing, actor);

  assertTransition(existing.status, "SUBMITTED");

  const updated = await prisma.cashAdvanceAdjustment.update({
    where: { id },
    data: { status: "SUBMITTED", submittedAt: new Date() },
    include,
  });

  return serialize(updated);
}

/**
 * Keputusan atasan atas proposal penyesuaian.
 *
 * Pemeriksaan batas bawah dan batas atas **diulang** di sini: sejak proposal
 * dibuat, penyesuaian lain pada DBM yang sama bisa saja sudah disetujui dan
 * dicairkan. Dua proposal `KURANG` yang sama-sama menunggu keputusan tak
 * boleh sama-sama lolos — kalau keduanya lolos, offset efektifnya jadi
 * negatif.
 */
export async function reviewAdjustment(
  id: string,
  input: CashAdvanceAdjustmentReviewInput,
  userId: string
) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true, cashAdvanceId: true, direction: true, amount: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  const next: CashAdvanceAdjustmentStatus =
    input.decision === "APPROVED" ? "APPROVED_INTERNAL" : "REJECTED";
  assertTransition(existing.status, next);

  if (next !== "APPROVED_INTERNAL") {
    const updated = await prisma.cashAdvanceAdjustment.update({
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
    // Urutan kunci-lebih-dulu, sama seperti saat pembuatan: DBM dibaca untuk
    // mendapat proyeknya, baris RAB dikunci, baru penyesuaian dibaca.
    // Inilah yang menangkap dua proposal `KURANG` yang sama-sama menunggu
    // keputusan — yang kedua membaca offset setelah yang pertama mengikat.
    const dbm = await muatDbm(tx, existing.cashAdvanceId);

    if (dbm.status !== "CAIR") {
      throw ApiError.badRequest("Hanya DBM yang sudah dicairkan yang bisa dikoreksi");
    }

    // Kunci proyek dulu: kuota dibaca setelah semua proposal lain pada
    // proyek yang sama yang sedang berjalan selesai menulis.
    await lockRab(tx, dbm.rabId);

    const { adjustments } = await muatKonteks(tx, existing.cashAdvanceId);

    // Proposal yang sedang dinilai berstatus `SUBMITTED`, jadi tak ikut
    // menjadi penyumbang batas bawah maupun kuota — tak perlu dikecualikan.
    const signed = signedAdjustment(
      existing.direction as AdjustmentDirection,
      existing.amount
    );
    const dbmAmount = money(toDecimal(dbm.amount));

    assertLowerBound(dbmAmount, adjustments, signed);
    await assertUpperBound(tx, dbm.rabId, signed);

    return tx.cashAdvanceAdjustment.update({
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
 * Catat pencairan koreksi (transfer keluar atau pengembalian diterima).
 *
 * Setelah berstatus `CAIR`, penyesuaian ikut memotong termin — hanya
 * termin yang terbit sesudah pencairannya (forward-only).
 */
export async function disburseAdjustment(id: string, input: CashAdvanceAdjustmentDisburseInput) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  assertTransition(existing.status, "CAIR");

  const updated = await prisma.cashAdvanceAdjustment.update({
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

/**
 * Batalkan proposal penyesuaian.
 *
 * Penyesuaian `CAIR` tak bisa dibatalkan — uang sudah bergerak, dan koreksi
 * terhadap koreksi dibuat sebagai penyesuaian baru (atau kombinasi dua
 * penyesuaian), bukan dengan menghapus riwayat.
 *
 * Penyesuaian `APPROVED_INTERNAL` hanya boleh dibatalkan Admin. Alasannya
 * mendasar: pembatalan melepas kuota nilai kontrak yang sedang dipakai.
 */
export async function cancelAdjustment(id: string, actor: CashAdvanceAdjustmentActor) {
  const existing = await prisma.cashAdvanceAdjustment.findUnique({
    where: { id },
    select: { id: true, status: true, requestedById: true },
  });
  if (!existing) throw ApiError.notFound("Penyesuaian tidak ditemukan");

  // Hanya pengaju proposal ini atau Admin yang boleh membatalkannya.
  assertOwnership(existing, actor);

  assertTransition(existing.status, "CANCELLED");

  // Penyesuaian yang sudah disetujui hanya boleh dibatalkan Admin.
  if (actor.role !== "ADMIN" && !OWNER_CANCELABLE_STATUSES.includes(existing.status)) {
    throw ApiError.forbidden("Penyesuaian yang sudah disetujui hanya dapat dibatalkan oleh Admin");
  }

  const updated = await prisma.cashAdvanceAdjustment.update({
    where: { id },
    data: { status: "CANCELLED" },
    include,
  });

  return serialize(updated);
}

/**
 * Penyesuaian `CAIR` yang belum ada termin yang terbit sesudah pencairannya.
 *
 * Jarak antara penyesuaian cair dan termin berikutnya berarti total tagihan
 * ke klien belum sama dengan nilai pekerjaan — selisihnya dipikul termin
 * berikutnya. Peringatan ini harus disampaikan terbuka di panel admin, bukan
 * disembunyikan.
 *
 * Yang dibandingkan adalah `createdAt` termin (kapan termin benar-benar
 * diterbitkan), bukan `periodEnd` (batas periode opname) — yang menentukan
 * sebuah termin memotong penyesuaian atau bukan adalah urutan penerbitannya,
 * bukan periode yang dicakup. Ini persis aturan pencocokan waktu pada DBM.
 */
export async function listPendingAdjustments(rabId: string) {
  const adjustments = await prisma.cashAdvanceAdjustment.findMany({
    where: { rabId, status: "CAIR" },
    select: {
      id: true,
      number: true,
      amount: true,
      direction: true,
      cashAdvanceId: true,
      disbursedAt: true,
    },
    orderBy: { disbursedAt: "asc" },
  });
  if (adjustments.length === 0) return [];

  const billings = await prisma.progressBilling.findMany({
    where: { rabId, status: { not: "CANCELLED" } },
    select: { createdAt: true },
  });

  return adjustments
    .filter(
      (adj) =>
        adj.disbursedAt !== null && !billings.some((b) => b.createdAt > (adj.disbursedAt as Date))
    )
    .map((adj) => ({
      id: adj.id,
      number: adj.number,
      amount: money(toDecimal(adj.amount)).toString(),
      signedAmount: signedAdjustment(adj.direction as AdjustmentDirection, adj.amount).toString(),
      direction: adj.direction,
      cashAdvanceId: adj.cashAdvanceId,
      disbursedAt: adj.disbursedAt ? adj.disbursedAt.toISOString().slice(0, 10) : null,
    }));
}
