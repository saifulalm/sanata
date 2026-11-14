import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/**
 * Mencatat jejak audit.
 *
 * Kegagalan menulis audit TIDAK boleh menggagalkan operasi bisnis.
 *
 * Sebelumnya error dari `prisma.auditLog.create` dilempar apa adanya. Karena
 * controller memanggil `recordAudit()` sebelum mengirim respons, satu baris
 * audit yang gagal (mis. `meta` berisi nilai yang tidak bisa diserialisasi,
 * atau koneksi DB terputus sesaat) membuat seluruh request dibalas 500
 * padahal operasi utamanya sudah berhasil — termasuk kasus yang membuat
 * admin mengira "Refresh QR" gagal padahal QR-nya sudah terbit.
 *
 * Jadi error audit dicatat sebagai log, bukan dilempar.
 */
export async function recordAudit(params: {
  userId: string;
  action: "CREATE" | "UPDATE" | "DELETE" | "IMPORT" | "SCRAPE" | "BATCH_SCRAPE";
  entity: string;
  entityId?: string;
  meta?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        meta: params.meta ? JSON.stringify(params.meta) : undefined,
      },
    });
  } catch (error) {
    logger.warn(
      `[AuditLog] Gagal menulis audit ${params.action} ${params.entity}:`,
      error instanceof Error ? error.message : error
    );
  }
}
