/**
 * Layanan notifikasi admin panel.
 *
 * Notifikasi ini untuk pengguna internal (staf Sanata), berbeda dengan
 * `ClientNotification` yang untuk klien proyek. Karena itu tabelnya sendiri
 * (`AdminNotification`) dan tautannya menuju menu admin.
 *
 * Prinsip:
 * 1. Notifikasi tidak boleh menggagalkan operasi bisnisnya. Semua fungsi
 *    "fire and forget" dibungkus try/catch dan hanya mencatat log.
 * 2. Notifikasi duplikat tidak boleh menumpuk — event yang sama (mis. satu
 *    inquiry yang sama) hanya menghasilkan satu baris.
 * 3. Penandaan "dibaca" harus idempoten.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/** Kategori notifikasi admin. */
export type AdminNotificationType =
  | "INQUIRY"
  | "QC"
  | "PROGRESS"
  | "CONTENT"
  | "BROADCAST"
  | "SOCIAL"
  | "SYSTEM";

/** Data notifikasi yang dibuat. */
export interface CreateAdminNotificationInput {
  type: AdminNotificationType;
  title: string;
  message: string;
  /** Tautan ke menu admin, mis. "/admin/inquiries". */
  link?: string | null;
  /** Label tombol aksi, mis. "Balas". */
  actionLabel?: string | null;
  /** Entitas asal, mis. "Inquiry". */
  entity?: string | null;
  /** Id entitas asal — dipakai untuk mencegah duplikat. */
  entityId?: string | null;
}

/**
 * Membuat notifikasi admin.
 *
 * Bila `entity` + `entityId` diberikan, notifikasi dengan pasangan itu hanya
 * dibuat satu kali — pemanggilan berikutnya diabaikan. Ini mencegah satu
 * inquiry yang sama menumpuk puluhan notifikasi.
 */
export async function createAdminNotification(
  input: CreateAdminNotificationInput
): Promise<void> {
  try {
    if (input.entity && input.entityId) {
      const existing = await prisma.adminNotification.findFirst({
        where: { entity: input.entity, entityId: input.entityId },
        select: { id: true },
      });
      if (existing) return;
    }

    await prisma.adminNotification.create({
      data: {
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link ?? null,
        actionLabel: input.actionLabel ?? null,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
      },
    });
  } catch (error) {
    // Notifikasi adalah efek samping — kegagalannya tidak boleh menggagalkan
    // operasi utama (mis. pembuatan inquiry).
    logger.error("Gagal membuat notifikasi admin", {
      type: input.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Daftar notifikasi terbaru + jumlah belum dibaca. */
export async function listAdminNotifications(options?: {
  unreadOnly?: boolean;
  type?: string;
  limit?: number;
}) {
  const [notifications, unreadCount] = await Promise.all([
    prisma.adminNotification.findMany({
      where: {
        ...(options?.unreadOnly ? { isRead: false } : {}),
        ...(options?.type ? { type: options.type } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: options?.limit ?? 20,
    }),
    prisma.adminNotification.count({ where: { isRead: false } }),
  ]);

  return { notifications, unreadCount };
}

/** Menandai satu notifikasi sebagai dibaca. */
export async function markAdminNotificationRead(id: string): Promise<void> {
  await prisma.adminNotification.update({
    where: { id },
    data: { isRead: true, readAt: new Date() },
  });
}

/** Menandai semua notifikasi sebagai dibaca. */
export async function markAllAdminNotificationsRead(): Promise<number> {
  const result = await prisma.adminNotification.updateMany({
    where: { isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return result.count;
}

/** Menghapus satu notifikasi. */
export async function deleteAdminNotification(id: string): Promise<void> {
  await prisma.adminNotification.delete({ where: { id } });
}

/** Jumlah notifikasi belum dibaca — dipakai untuk lencana di sidebar admin. */
export async function countUnreadAdminNotifications(): Promise<number> {
  return prisma.adminNotification.count({ where: { isRead: false } });
}
