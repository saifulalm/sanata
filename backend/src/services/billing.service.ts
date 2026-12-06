import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { money, percentOf, toDecimal } from "@/utils/money";
import { isoDate, parseDateOnly, startOfUtcDay } from "@/utils/date";
import { allocateDocumentNumber } from "@/services/documentNumber.service";
import { signedAdjustment, disbursedAdvanceTotal } from "@/services/cashAdvance/calc";
import type { BillingInput } from "@/validators/schedule.validator";

/**
 * Tagihan termin berbasis progres (progress billing).
 *
 * Rantai hitungnya mengikuti praktik kontrak konstruksi Indonesia:
 *
 *   nilai kumulatif = Σ (nilai item × % opname disetujui s/d periode)
 *   nilai termin    = nilai kumulatif − yang sudah ditagih sebelumnya
 *   retensi         = nilai termin × retentionPct   (ditahan sampai masa pemeliharaan selesai)
 *   PPN             = (nilai termin − retensi) × taxPct
 *   dibayar         = nilai termin − retensi + PPN
 *
 * Dua hal yang sengaja dijaga ketat:
 *
 * 1. Hanya opname berstatus `APPROVED` yang dihitung. Angka yang belum diperiksa
 *    pengawas tidak boleh menaikkan tagihan.
 * 2. Rincian dibekukan ke `snapshot` saat termin dibuat. Opname yang direvisi
 *    setelah berita acara ditandatangani tidak boleh mengubah angka yang sudah
 *    dikirim ke pemilik proyek — perilaku yang sama dengan Surat Penawaran.
 */

export interface BillingLine {
  itemId: string;
  sectionName: string;
  description: string;
  unit: string;
  volume: string;
  amount: string;
  /** Persentase opname disetujui terakhir pada atau sebelum akhir periode. */
  percent: string;
  /** amount × percent / 100. */
  value: string;
}

interface BillingSnapshot {
  periodEnd: string;
  lines: BillingLine[];
  subtotal: string;
  /** Rincian termin sebelumnya yang ditagih — belum termasuk uang muka DBM. */
  previousBillingValue?: string;
  /** Total uang muka DBM (`CAIR`) yang memotong termin ini. */
  advanceOffset?: string;
  /**
   * Komponen uang muka DBM saja, tanpa koreksi.
   *
   * Dipisah dari komponen koreksi supaya berita acara bisa membedakan
   * "uang muka DBM" dari "penyesuaian DBM" — keduanya sama-sama mengurangi
   * tagihan, tapi asal-usulnya berbeda.
   */
  advanceOffsetDbm?: string;
  /**
   * Komponen koreksi uang muka (penyesuaian bertanda).
   *
   * Bernilai negatif untuk penyesuaian `KURANG` — koreksi mengurangi pemotongan.
   */
  advanceOffsetAdjustment?: string;
}

const startOfDay = startOfUtcDay;

/** Nilai terpasang kumulatif s/d `periodEnd`, dirinci per item. */
export async function computeProgressValue(
  rabId: string,
  periodEnd: Date,
  client: Prisma.TransactionClient = prisma
) {
  const rab = await client.rab.findUnique({
    where: { id: rabId },
    include: {
      sections: {
        orderBy: { order: "asc" },
        include: {
          items: {
            orderBy: { order: "asc" },
            include: {
              progress: {
                where: { status: "APPROVED", date: { lte: periodEnd } },
                orderBy: { date: "desc" },
                take: 1,
              },
            },
          },
        },
      },
    },
  });
  if (!rab) throw ApiError.notFound("RAB not found");

  const lines: BillingLine[] = [];
  let subtotal = new Prisma.Decimal(0);

  for (const section of rab.sections) {
    for (const item of section.items) {
      const amount = toDecimal(item.amount);
      const latest = item.progress[0];
      const percent = latest ? toDecimal(latest.percent) : new Prisma.Decimal(0);
      const value = amount.mul(percent).div(100);
      subtotal = subtotal.plus(value);

      lines.push({
        itemId: item.id,
        sectionName: section.name,
        description: item.description,
        unit: item.unit,
        volume: item.volume.toString(),
        amount: money(amount).toString(),
        percent: percent.toString(),
        value: money(value).toString(),
      });
    }
  }

  return { rab, lines, subtotal };
}

/**
 * Rincian nilai yang sudah "dibayar" sebelum termin ini.
 *
 * `previousBilling` = termin-termin sebelumnya yang sudah ditagih.
 * `advanceOffset`  = total uang muka DBM yang sudah dicairkan dan memotong termin.
 * `total`         = penjumlahan keduanya — inilah angka yang mengurangi
 *                    nilai kumulatif untuk menghasilkan nilai termin ini.
 */
export interface BilledSoFar {
  previousBilling: Prisma.Decimal;
  /** Total: uang muka DBM + koreksi penyesuaian. */
  advanceOffset: Prisma.Decimal;
  /** Komponen uang muka DBM saja. */
  advanceOffsetDbm: Prisma.Decimal;
  /** Komponen koreksi penyesuaian (bertanda). */
  advanceOffsetAdjustment: Prisma.Decimal;
  total: Prisma.Decimal;
}

/**
 * Yang sudah ditagih pada termin sebelumnya — pembatalan tidak ikut dihitung —
 * ditambah DBM yang sudah dicairkan.
 *
 * Uang muka yang benar-benar keluar (status `CAIR`) diperlakukan sebagai
 * "sudah ditagih" supaya termin pertama otomatis berkurang sebesar DBM.
 * DBM yang baru disetujui atasan belum pernah diterima kontraktor, jadi
 * memotong termin darinya berarti menagih klien kurang dari yang seharusnya.
 *
 * Aturan pencocokan waktu — DBM yang dicairkan memotong termin PERTAMA yang
 * terbit setelah pencairan, apa pun periodenya. Tidak ada korelasi antara
 * tanggal pencairan DBM (`disbursedAt`) dan batas periode termin (`periodEnd`):
 * kalau DBM cair pada periode berikutnya lalu orang menerbitkan termin untuk
 * periode yang sudah lewat, pemotongan tetap terjadi pada termin itu. Ini
 * keputusan produk yang berlaku; jangan diubah diam-diam.
 *
 * Rinciannya dipisah agar tampilan dan berita acara bisa memisahkan "termin
 * sebelumnya yang ditagih" dari "uang muka DBM yang terpisah dan sudah
 * diterima klien" — keduanya dijumlahkan, tapi bukan hal yang sama.
 */
async function billedSoFar(
  rabId: string,
  excludeId?: string,
  client: Prisma.TransactionClient = prisma
): Promise<BilledSoFar> {
  const previous = await client.progressBilling.findMany({
    where: {
      rabId,
      status: { not: "CANCELLED" },
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { currentValue: true },
  });

  const advances = await client.cashAdvance.findMany({
    where: { rabId, status: "CAIR" },
    select: { amount: true },
  });

  // Penyesuaian DBM yang sudah dicairkan ikut memotong termin.
  //
  // Hanya status `CAIR` yang dihitung: penyesuaian yang baru disetujui atasan
  // belum pernah diterima kontraktor, jadi memotong termin darinya berarti
  // menagih klien kurang dari yang seharusnya — pola yang sama dengan DBM.
  //
  // Arahnya dibawa `direction`, jadi `KURANG` mengurangi pemotongan dan
  // `TAMBAH` menambahnya. Nominal di `amount` selalu positif.
  const adjustments = await client.cashAdvanceAdjustment.findMany({
    where: { rabId, status: "CAIR" },
    select: { direction: true, amount: true },
  });

  const previousBilling = previous.reduce<Prisma.Decimal>(
    (acc, p) => acc.plus(toDecimal(p.currentValue)),
    new Prisma.Decimal(0)
  );
  const advanceOffsetDbm = disbursedAdvanceTotal(advances);
  const advanceOffsetAdjustment = adjustments.reduce<Prisma.Decimal>(
    (acc, adj) => acc.plus(signedAdjustment(adj.direction, adj.amount)),
    new Prisma.Decimal(0)
  );
  const advanceOffset = money(advanceOffsetDbm.plus(advanceOffsetAdjustment));

  return {
    previousBilling,
    advanceOffset,
    advanceOffsetDbm,
    advanceOffsetAdjustment,
    total: previousBilling.plus(advanceOffset),
  };
}

/**
 * Kunci baris RAB proyek sampai transaksi selesai.
 *
 * Penguncian membuat pembuatan termin dan pencairan DBM pada proyek yang sama
 * saling menunggu: termin yang sedang dibuat membaca "sudah ditagih"
 * SETELAH pencairan DBM yang mendahulunya selesai menulis. Tanpa ini, DBM bisa
 * saja dicairkan di antara pembacaan dan penulisan termin sehingga `previousValue`
 * yang tersimpan tidak memuat DBM tersebut.
 */
async function lockRab(tx: Prisma.TransactionClient, rabId: string) {
  await tx.$queryRaw`SELECT id FROM "Rab" WHERE id = ${rabId} FOR UPDATE`;
}

/** Pratinjau tanpa menyimpan — dipakai form sebelum termin dibuat. */
export async function previewBilling(rabId: string, periodEndIso: string, retentionPct: number, taxPct: number) {
  const periodEnd = parseDateOnly(periodEndIso);
  const { lines, subtotal } = await computeProgressValue(rabId, periodEnd);
  const billed = await billedSoFar(rabId);
  const current = subtotal.minus(billed.total);

  return {
    periodEnd: isoDate(periodEnd),
    lines,
    ...amounts(subtotal, billed, current, retentionPct, taxPct),
  };
}

function amounts(
  cumulative: Prisma.Decimal,
  billed: BilledSoFar,
  current: Prisma.Decimal,
  retentionPct: number,
  taxPct: number
) {
  const retentionAmount = percentOf(current, retentionPct);
  const afterRetention = current.minus(retentionAmount);
  const taxAmount = percentOf(afterRetention, taxPct);

  return {
    cumulativeValue: money(cumulative).toString(),
    // `previousValue` tetap berisi TOTAL (termin sebelumnya + DBM) supaya kolom
    // basis data dan baris termin lama tidak berubah artinya.
    previousValue: money(billed.total).toString(),
    // Rinciannya dipisah supaya UI dan CSV bisa memberi label yang jujur:
    // termin yang ditagih vs uang muka DBM yang terpisah.
    previousBillingValue: money(billed.previousBilling).toString(),
    advanceOffset: money(billed.advanceOffset).toString(),
    // Pemotongan dipecah jadi dua komponen supaya UI dan CSV bisa memberi
    // label yang jujur: uang muka DBM vs koreksi penyesuaian.
    advanceOffsetDbm: money(billed.advanceOffsetDbm).toString(),
    advanceOffsetAdjustment: money(billed.advanceOffsetAdjustment).toString(),
    currentValue: money(current).toString(),
    retentionPct: String(retentionPct),
    retentionAmount: retentionAmount.toString(),
    taxPct: String(taxPct),
    taxAmount: taxAmount.toString(),
    netAmount: money(afterRetention.plus(taxAmount)).toString(),
  };
}


/**
 * Terbitkan termin.
 *
 * Seluruh pembacaan dan penulisan berjalan di dalam satu transaksi yang
 * mengunci baris RAB proyek:
 *
 * - Kunci baris mencegah DBM yang dicairkan di antara pembacaan "sudah
 *   ditagih" dan penulisan termin luput terpotong dari `previousValue`.
 * - Kunci yang sama juga mencegah dua permintaan termin paralel pada RAB yang
 *   sama membaca angka yang sama lalu sama-sama menagih.
 * - Nomor BAP dialokasikan di dalam transaksi, jadi nomor yang sudah
 *   terpakai tidak tersisa bila pembuatan terminnya batal.
 */
export async function createBilling(rabId: string, input: BillingInput, userId: string) {
  const periodEnd = parseDateOnly(input.periodEnd);
  const retentionPct = input.retentionPct ?? 5;
  const taxPct = input.taxPct ?? 11;

  const billing = await prisma.$transaction(async (tx) => {
    // Kunci proyek dulu: pembacaan "sudah ditagih" dan pencairan DBM pada
    // proyek yang sama saling menunggu.
    await lockRab(tx, rabId);

    const { lines, subtotal } = await computeProgressValue(rabId, periodEnd, tx);
    const billed = await billedSoFar(rabId, undefined, tx);
    const current = subtotal.minus(billed.total);

    // Termin bernilai nol atau negatif berarti tidak ada kemajuan baru yang
    // disetujui sejak termin terakhir — menerbitkannya hanya membuat arsip kotor.
    if (current.lessThanOrEqualTo(0)) {
      throw ApiError.badRequest(
        "Tidak ada kemajuan baru yang disetujui setelah termin sebelumnya, jadi tidak ada yang bisa ditagih"
      );
    }

    const snapshot: BillingSnapshot = {
      periodEnd: isoDate(periodEnd),
      lines,
      subtotal: money(subtotal).toString(),
      // Rincian pemotongan DBM dibekukan di snapshot supaya berita acara
      // yang terbit di kemudian hari tetap bisa menjelaskan angkanya.
      previousBillingValue: money(billed.previousBilling).toString(),
      advanceOffset: money(billed.advanceOffset).toString(),
      // Rincian pemotongan dipisah supaya berita acara bisa membedakan
      // "uang muka DBM" dari "koreksi uang muka".
      advanceOffsetDbm: money(billed.advanceOffsetDbm).toString(),
      advanceOffsetAdjustment: money(billed.advanceOffsetAdjustment).toString(),
    };
    const totals = amounts(subtotal, billed, current, retentionPct, taxPct);

    return tx.progressBilling.create({
      data: {
        rabId,
        number: await allocateDocumentNumber("BAP", tx),
        periodEnd,
        cumulativeValue: totals.cumulativeValue,
        previousValue: totals.previousValue,
        currentValue: totals.currentValue,
        retentionPct,
        retentionAmount: totals.retentionAmount,
        taxPct,
        taxAmount: totals.taxAmount,
        netAmount: totals.netAmount,
        notes: input.notes ?? null,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        createdById: userId,
      },
    });
  });

  return serializeBilling(billing);
}

type BillingRow = Prisma.ProgressBillingGetPayload<Record<string, never>>;

function serializeBilling(b: BillingRow) {
  const snapshot = b.snapshot as unknown as BillingSnapshot | null;

  // Termin yang terbit sebelum pemotongan DBM belum punya rincian di
  // snapshot-nya. Angka `previousValue`-nya murni termin, jadi dipakai utuh
  // sebagai "termin sebelumnya" dan pemotongan DBM dianggap nol.
  const previousBillingValue = snapshot?.previousBillingValue ?? toDecimal(b.previousValue).toString();
  const advanceOffset = snapshot?.advanceOffset ?? "0";
  // Termin yang terbit sebelum modul penyesuaian ada belum punya rincian
  // komponennya di snapshot — nilai bawaan dipakai, sama seperti
  // `previousBillingValue`. Termin lama: komponen koreksi dianggap nol.
  const advanceOffsetDbm = snapshot?.advanceOffsetDbm ?? advanceOffset;
  const advanceOffsetAdjustment = snapshot?.advanceOffsetAdjustment ?? "0";

  return {
    id: b.id,
    rabId: b.rabId,
    number: b.number,
    status: b.status,
    periodEnd: isoDate(startOfDay(b.periodEnd)),
    cumulativeValue: toDecimal(b.cumulativeValue).toString(),
    previousValue: toDecimal(b.previousValue).toString(),
    previousBillingValue,
    advanceOffset,
    advanceOffsetDbm,
    advanceOffsetAdjustment,
    currentValue: toDecimal(b.currentValue).toString(),
    retentionPct: toDecimal(b.retentionPct).toString(),
    retentionAmount: toDecimal(b.retentionAmount).toString(),
    taxPct: toDecimal(b.taxPct).toString(),
    taxAmount: toDecimal(b.taxAmount).toString(),
    netAmount: toDecimal(b.netAmount).toString(),
    notes: b.notes,
    createdAt: b.createdAt.toISOString(),
    lines: snapshot?.lines ?? [],
  };
}

export async function listBillings(rabId: string) {
  const rows = await prisma.progressBilling.findMany({ where: { rabId }, orderBy: { createdAt: "asc" } });
  return rows.map(serializeBilling);
}

export async function getBilling(id: string) {
  const billing = await prisma.progressBilling.findUnique({
    where: { id },
    include: { rab: { select: { id: true, number: true, title: true, clientName: true, location: true } } },
  });
  if (!billing) throw ApiError.notFound("Termin tidak ditemukan");

  return { ...serializeBilling(billing), rab: billing.rab };
}

const ALLOWED: Record<string, string[]> = {
  DRAFT: ["ISSUED", "CANCELLED"],
  ISSUED: ["PAID", "CANCELLED"],
  PAID: [],
  CANCELLED: [],
};

export async function setBillingStatus(id: string, status: "DRAFT" | "ISSUED" | "PAID" | "CANCELLED") {
  const billing = await prisma.progressBilling.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!billing) throw ApiError.notFound("Termin tidak ditemukan");

  if (!ALLOWED[billing.status].includes(status)) {
    throw ApiError.badRequest(`Termin berstatus ${billing.status} tidak bisa diubah menjadi ${status}`);
  }

  const updated = await prisma.progressBilling.update({ where: { id }, data: { status } });
  return serializeBilling(updated);
}

export async function deleteBilling(id: string) {
  const billing = await prisma.progressBilling.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!billing) throw ApiError.notFound("Termin tidak ditemukan");

  // Termin yang sudah terkirim atau dibayar adalah bagian dari riwayat tagihan;
  // batalkan agar jejaknya tetap ada, jangan dihapus.
  if (billing.status !== "DRAFT") {
    throw ApiError.badRequest("Hanya termin berstatus draf yang bisa dihapus — gunakan pembatalan untuk sisanya");
  }

  await prisma.progressBilling.delete({ where: { id } });
}

/** Berita acara sebagai CSV untuk lampiran tagihan. */
export function billingToCsv(billing: Awaited<ReturnType<typeof getBilling>>): string {
  const rows: string[][] = [["Pekerjaan", "Satuan", "Volume", "Nilai Kontrak", "Progres (%)", "Nilai Terpasang"]];

  for (const line of billing.lines) {
    rows.push([line.description, line.unit, line.volume, line.amount, line.percent, line.value]);
  }

  rows.push([]);
  rows.push(["Nilai kumulatif s/d periode", "", "", "", "", billing.cumulativeValue]);
  // Uang muka DBM dipisah dari tagihan termin: uang mukanya adalah pembayaran
  // terpisah yang sudah diterima klien, bukan tagihan termin.
  rows.push(["Sudah ditagih sebelumnya (termin)", "", "", "", "", billing.previousBillingValue]);
  // Baris lama dipertahankan persis — CSV termin yang sudah terbit sebelumnya
  // harus tetap bisa direproduksi. Termin lama tak punya komponen koreksi di
  // snapshot-nya, jadi nilainya "0".
  rows.push([
    "Uang muka DBM yang sudah dicairkan",
    "",
    "",
    "",
    "",
    billing.advanceOffsetDbm ?? billing.advanceOffset,
  ]);
  rows.push([
    "Penyesuaian DBM yang sudah dicairkan",
    "",
    "",
    "",
    "",
    billing.advanceOffsetAdjustment ?? "0",
  ]);
  rows.push(["Nilai termin ini", "", "", "", "", billing.currentValue]);
  rows.push([`Retensi ${billing.retentionPct}%`, "", "", "", "", `-${billing.retentionAmount}`]);
  rows.push([`PPN ${billing.taxPct}%`, "", "", "", "", billing.taxAmount]);
  rows.push(["Dibayarkan", "", "", "", "", billing.netAmount]);

  return rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}
