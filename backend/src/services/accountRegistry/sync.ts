/**
 * Sinkronisasi cache status & tautan registry akun.
 *
 * _registry_ bukan sumber kebenaran: status gabungan selalu dihitung dari
 * child saat baca (lihat `status.ts`). Kolom `status` di database hanya
 * cache untuk filter & indeks — isinya boleh basi.
 *
 * Semua fungsi di berkas ini **best-effort**: kegagalannya tak boleh
 * menggagalkan operasi pemanggil (login, publish, ubah akun). Hook yang
 * gagal hanya menghasilkan log peringatan.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { decryptJson } from "@/lib/secretCrypto";
import { computeChannelAccountState } from "@/services/accountRegistry/status";

/** Hasil sinkronisasi cache status registry. */
export interface SyncResult {
  /** Berapa baris registry yang diperbarui. */
  updated: number;
  /** Peringatan yang tak menggagalkan sinkronisasi. */
  warnings: string[];
}

/**
 * Mengecek keberadaan kredensial akun scraping.
 *
 * Sama seperti di `accountRegistry/service.ts`: yang dibutuhkan cuma
 * ada/tidaknya kredensial, nilainya tak pernah keluar dari database.
 * Kredensial yang gagal didekripsi dianggap "tak punya kredensial" —
 * sama seperti service baca registry.
 */
function hasAutomationCredentials(credentialsEncrypted: string | null): boolean {
  if (!credentialsEncrypted) return false;
  try {
    const decoded = decryptJson<Record<string, unknown>>(credentialsEncrypted);
    return Boolean(decoded && Object.keys(decoded).length > 0);
  } catch {
    return false;
  }
}

/**
 * Menyegarkan kolom `status` pada baris registry dari kondisi child saat ini.
 *
 * Best-effort: kegagalan tak boleh menggagalkan operasi pemanggil.
 */
export async function syncChannelAccountStatus(): Promise<SyncResult> {
  const warnings: string[] = [];

  try {
    const rows = await prisma.channelAccount.findMany({
      include: {
        socialAccount: {
          select: {
            sessionStatus: true,
            isEnabled: true,
            credentials: true,
          },
        },
        automationAccount: {
          select: {
            status: true,
            authType: true,
            credentialsEncrypted: true,
            waSessionKey: true,
          },
        },
        broadcastConnections: {
          select: { channel: true, status: true, isEnabled: true },
        },
      },
    });

    let updated = 0;

    for (const row of rows) {
      const state = computeChannelAccountState({
        platform: row.platform,
        socialAccount: row.socialAccount
          ? {
              sessionStatus: row.socialAccount.sessionStatus,
              isEnabled: row.socialAccount.isEnabled,
              hasCredentials: Boolean(row.socialAccount.credentials),
            }
          : null,
        automationAccount: row.automationAccount
          ? {
              status: row.automationAccount.status,
              authType: row.automationAccount.authType,
              // Cache tak pernah jadi sumber keputusan; keberadaan
              // kredensial dicek kasar di sini (nilai tak pernah dikirim).
              hasCredentials: hasAutomationCredentials(
                row.automationAccount.credentialsEncrypted
              ),
              hasWaSessionKey: Boolean(row.automationAccount.waSessionKey),
            }
          : null,
        broadcastConnections: row.broadcastConnections.map((connection) => ({
          channel: connection.channel,
          status: connection.status,
          isEnabled: connection.isEnabled,
        })),
      });

      if (state.status === row.status) continue;

      await prisma.channelAccount.update({
        where: { id: row.id },
        data: { status: state.status },
      });
      updated += 1;
    }

    return { updated, warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Gagal menyegarkan cache status registry: ${message}`);
    logger.warn(`[registry] ${warnings[0]}`);
    return { updated: 0, warnings };
  }
}

/**
 * Menyinkronkan tautan registry dari satu akun legacy.
 *
 * Dipanggil ketika `SocialAutomationAccount.socialAccountId` berubah —
 * field itu adalah sumber kebenaran kedua yang bisa bertentangan dengan
 * registry. Arah sinkronisasi satu arah: legacy → registry.
 *
 * Aturan yang diterapkan:
 * - akun scraping yang dipasangkan ke akun publish → tautannya dipasang
 *   pada baris registry milik akun publish itu;
 * - tautan lama pada baris registry lain dilepas lebih dulu (kolom
 *   `automationAccountId` itu unik, jadi satu akun scraping hanya boleh
 *   dipegang satu baris registry);
 * - akun scraping yang tak lagi dipasangkan ke akun publish → tautannya
 *   dilepas dari baris registry milik akun publish.
 *
 * Fungsi ini tak pernah melempar: kegagalannya hanya jadi peringatan.
 */
export async function syncChannelAccountLinks(input: {
  socialAccountId: string | null;
  automationAccountId: string | null;
}): Promise<SyncResult> {
  const warnings: string[] = [];
  let updated = 0;

  try {
    // Tanpa akun scraping tak ada tautan yang bisa disinkronkan.
    if (!input.automationAccountId) {
      return { updated: 0, warnings };
    }

    // Baris registry yang saat ini memegang akun scraping ini.
    const holder = await prisma.channelAccount.findUnique({
      where: { automationAccountId: input.automationAccountId },
      select: { id: true, socialAccountId: true },
    });

    // Akun scraping tak lagi dipasangkan ke akun publish → lepas tautan
    // dari baris registry milik akun publish.
    if (!input.socialAccountId) {
      if (holder && holder.socialAccountId) {
        await prisma.channelAccount.update({
          where: { id: holder.id },
          data: { automationAccountId: null },
        });
        updated += 1;
      }
      return { updated, warnings };
    }

    // Akun publish harus punya baris registry — kalau belum, tautan
    // belum bisa dipasang (backfill yang bertugas membuatnya).
    const target = await prisma.channelAccount.findUnique({
      where: { socialAccountId: input.socialAccountId },
      select: { id: true, automationAccountId: true },
    });

    if (!target) {
      warnings.push(
        `Akun publish ${input.socialAccountId} belum punya baris registry.`
      );
      return { updated, warnings };
    }

    // Lepas tautan lama bila akun scraping ini masih dipegang baris lain.
    if (holder && holder.id !== target.id) {
      await prisma.channelAccount.update({
        where: { id: holder.id },
        data: { automationAccountId: null },
      });
      updated += 1;
    }

    if (target.automationAccountId !== input.automationAccountId) {
      if (target.automationAccountId) {
        warnings.push(
          `Baris registry ${target.id} sebelumnya tertaut ke akun scraping lain; tautan lama dilepas.`
        );
      }
      await prisma.channelAccount.update({
        where: { id: target.id },
        data: { automationAccountId: input.automationAccountId },
      });
      updated += 1;
    }

    return { updated, warnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Gagal menyinkronkan tautan registry: ${message}`);
    logger.warn(`[registry] ${warnings[0]}`);
    return { updated: 0, warnings };
  }
}
