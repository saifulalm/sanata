/**
 * Pembersihan signal lama.
 *
 * `ProjectSignal` menumpuk tiap hari (satu baris per orang per URL
 * bukti). Tanpa pembersihan, tabel membengkak tak terkendali.
 *
 * Aturan: signal yang `lastSeenAt` lebih tua dari 60 hari DAN belum
 * jadi prospek (`leadProfileId` null) dihapus. Signal yang sudah jadi
 * prospek TIDAK dihapus — itu aset CRM.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/** Umur maksimum signal yang belum jadi prospek (hari). */
const RETENTION_DAYS = 60;

/**
 * Menghapus signal lama yang belum jadi prospek.
 *
 * Dipanggil setelah tiap siklus pantauan — cukup sering, dan biayanya
 * kecil karena terindeks.
 */
export async function purgeStaleSignals(): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const result = await prisma.projectSignal.deleteMany({
    where: {
      lastSeenAt: { lt: cutoff },
      leadProfileId: null,
    },
  });

  if (result.count > 0) {
    logger.info(
      `[project-monitor] ${result.count} signal lama dihapus (lebih dari ${RETENTION_DAYS} hari, belum jadi prospek).`
    );
  }

  return { deleted: result.count };
}
