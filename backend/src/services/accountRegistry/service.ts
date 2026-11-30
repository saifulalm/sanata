/**
 * Service registry akun terpadu.
 *
 * Registry adalah **lapisan identitas**: satu baris `ChannelAccount` mewakili
 * satu akun kanal, sementara data spesifik tiap modul (sesi publish, cookie
 * scraping, pool broadcast) tetap tinggal di tabel legacy-nya dan ditautkan
 * lewat FK.
 *
 * Prinsip penting modul ini:
 * 1. **Status dihitung saat baca, bukan dibaca dari kolom.** Nilai `status`
 *    yang dikirim ke klien selalu hasil hitung dari kondisi child saat itu
 *    juga (lihat `status.ts`). Kolom `status` di database hanya cache —
 *    dikirim juga sebagai `storedStatus` khusus debugging.
 * 2. **Kredensial tak pernah keluar.** Yang dikirim hanya ada/tidaknya
 *    kredensial; nilai aslinya tak pernah keluar dari database.
 * 3. **Operasi attach/detach tervalidasi** supaya satu baris legacy hanya
 *    boleh dipegang satu baris registry.
 */

// Env dimuat lebih dulu supaya `PrismaClient` punya `DATABASE_URL` saat
// modul ini diimpor.
import "@/config/env";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptJson } from "@/lib/secretCrypto";
import { ApiError } from "@/utils/ApiError";
import {
  computeChannelAccountState,
  type ChannelAccountChild,
  type ChannelAccountStatus,
  type ChannelCapabilities,
  type ChannelPlatform,
} from "@/services/accountRegistry/status";

/** Bentuk registry yang dikirim ke klien. */
export interface ChannelAccountView {
  id: string;
  platform: ChannelPlatform;
  username: string;
  displayName: string | null;
  label: string | null;
  /** Status gabungan — dihitung saat baca, bukan dibaca dari kolom. */
  status: ChannelAccountStatus;
  origin: string;
  notes: string | null;
  /** Nilai status yang tersimpan di kolom (bisa basi — hanya untuk debug). */
  storedStatus: ChannelAccountStatus;
  capabilities: ChannelCapabilities;
  socialAccountId: string | null;
  automationAccountId: string | null;
  broadcastConnections: Array<{
    id: string;
    channel: string;
    label: string;
    status: string;
    isEnabled: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
}

/** Ringkasan registry untuk panel admin. */
export interface ChannelAccountSummary {
  total: number;
  byStatus: Record<ChannelAccountStatus, number>;
  byPlatform: Record<string, number>;
  capabilityCounts: {
    canScrape: number;
    canPublish: number;
    canBroadcast: number;
    canSendWhatsapp: number;
  };
}

/** Target tautan yang ingin dipasang pada sebuah registry. */
export interface AttachTarget {
  /** Id baris legacy yang ditautkan (null = melepas). */
  id: string | null;
  /** Platform baris legacy tersebut (null saat melepas). */
  platform: string | null;
  /** Id registry yang sudah memegang FK ini (null = belum tertaut). */
  ownerId: string | null;
}

/** Hasil validasi attach. */
export type AttachValidationResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "AKUN_TIDAK_DITEMUKAN"
        | "PLATFORM_TIDAK_COCOK"
        | "SUDAH_TERTAUT"
        | "TARGET_SAMA";
    };

/** Pesan error per alasan validasi attach (Bahasa Indonesia). */
const PESAN_VALIDASI: Record<string, string> = {
  AKUN_TIDAK_DITEMUKAN: "Akun yang ditautkan tidak ditemukan.",
  PLATFORM_TIDAK_COCOK: "Platform akun tidak cocok dengan platform registry.",
  SUDAH_TERTAUT: "Akun tersebut sudah tertaut ke akun registry lain.",
  TARGET_SAMA: "Akun publish dan akun scraping tak boleh menunjuk baris yang sama.",
};

/**
 * Menghitung ringkasan kredensial sebuah akun automation.
 *
 * Kredensial tidak pernah dikirim ke klien — hanya ada atau tidaknya.
 * Kegagalan mendekripsi tak boleh menggagalkan seluruh list: kredensial
 * yang rusak dianggap "tak punya kredensial".
 */
function summarizeAutomationCredentials(
  credentialsEncrypted: string | null
): { hasCredentials: boolean } {
  if (!credentialsEncrypted) return { hasCredentials: false };
  try {
    const decoded = decryptJson<Record<string, unknown>>(credentialsEncrypted);
    return {
      hasCredentials: Boolean(decoded && Object.keys(decoded).length > 0),
    };
  } catch {
    return { hasCredentials: false };
  }
}

/**
 * Select standart untuk semua query registry.
 *
 * Yang diambil persis yang dibutuhkan untuk menghitung status & kapabilitas —
 * tidak lebih, supaya kredensial mentah tak pernah ikut terbawa keluar.
 */
const REGISTRY_INCLUDE = {
  socialAccount: {
    select: {
      id: true,
      sessionStatus: true,
      isEnabled: true,
      credentials: true,
    },
  },
  automationAccount: {
    select: {
      id: true,
      status: true,
      authType: true,
      credentialsEncrypted: true,
      waSessionKey: true,
    },
  },
  broadcastConnections: {
    select: {
      id: true,
      channel: true,
      label: true,
      status: true,
      isEnabled: true,
    },
  },
} as const satisfies Prisma.ChannelAccountInclude;

/** Bentuk baris registry beserta child-nya. */
type ChannelAccountRow = Prisma.ChannelAccountGetPayload<{
  include: typeof REGISTRY_INCLUDE;
}>;

/** Memetakan baris registry beserta child-nya menjadi bentuk aman untuk klien. */
function mapChannelAccount(row: ChannelAccountRow): ChannelAccountView {
  const child: ChannelAccountChild = {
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
          hasCredentials: summarizeAutomationCredentials(
            row.automationAccount.credentialsEncrypted
          ).hasCredentials,
          hasWaSessionKey: Boolean(row.automationAccount.waSessionKey),
        }
      : null,
    broadcastConnections: row.broadcastConnections.map((connection) => ({
      channel: connection.channel,
      status: connection.status,
      isEnabled: connection.isEnabled,
    })),
  };

  const state = computeChannelAccountState(child);

  return {
    id: row.id,
    platform: row.platform,
    username: row.username,
    displayName: row.displayName,
    label: row.label,
    status: state.status,
    origin: row.origin,
    notes: row.notes,
    storedStatus: row.status,
    capabilities: state.capabilities,
    socialAccountId: row.socialAccountId,
    automationAccountId: row.automationAccountId,
    broadcastConnections: row.broadcastConnections.map((connection) => ({
      id: connection.id,
      channel: connection.channel,
      label: connection.label,
      status: connection.status,
      isEnabled: connection.isEnabled,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Daftar registry akun dengan status gabungan yang dihitung saat baca.
 *
 * Filter status dilakukan di memori karena statusnya dihitung dari child,
 * bukan dibaca dari kolom — filter di SQL akan memakai nilai cache yang basi.
 */
export async function listChannelAccounts(
  options: {
    platform?: ChannelPlatform | null;
    status?: ChannelAccountStatus | null;
  } = {}
): Promise<ChannelAccountView[]> {
  const rows = await prisma.channelAccount.findMany({
    where: options.platform ? { platform: options.platform } : {},
    include: REGISTRY_INCLUDE,
    orderBy: [{ platform: "asc" }, { username: "asc" }],
  });

  const views = rows.map(mapChannelAccount);

  return options.status
    ? views.filter((view) => view.status === options.status)
    : views;
}

/** Detail satu akun registry. */
export async function getChannelAccount(id: string): Promise<ChannelAccountView> {
  const row = await prisma.channelAccount.findUnique({
    where: { id },
    include: REGISTRY_INCLUDE,
  });
  if (!row) throw ApiError.notFound("Akun registry tidak ditemukan.");
  return mapChannelAccount(row);
}

/**
 * Membuat baris registry manual.
 *
 * Baris manual belum punya tautan ke tabel legacy — tautan dipasang
 * lewat `updateChannelAccount` (attach) atau oleh backfill.
 */
export async function createChannelAccount(input: {
  platform: ChannelPlatform;
  username: string;
  displayName?: string | null;
  label?: string | null;
  notes?: string | null;
}): Promise<ChannelAccountView> {
  const username = input.username.trim();
  const bentrok = await prisma.channelAccount.findUnique({
    where: { platform_username: { platform: input.platform, username } },
    select: { id: true },
  });
  if (bentrok) {
    throw ApiError.conflict(
      `Akun ${input.platform} dengan username "${username}" sudah ada di registry.`
    );
  }

  const created = await prisma.channelAccount.create({
    data: {
      platform: input.platform,
      username,
      displayName: input.displayName ?? null,
      label: input.label ?? null,
      notes: input.notes ?? null,
      origin: "manual",
    },
    include: REGISTRY_INCLUDE,
  });

  return mapChannelAccount(created);
}

/**
 * Mengumpulkan target tautan dari tabel legacy.
 *
 * `ownerId` dibaca dari registry lain yang sudah memegang FK tersebut —
 * inilah yang membuat aturan "satu baris legacy = satu registry baris"
 * bisa ditegakkan.
 */
async function resolveAttachTarget(
  kind: "social" | "automation",
  targetId: string | null
): Promise<AttachTarget> {
  if (!targetId) return { id: null, platform: null, ownerId: null };

  if (kind === "social") {
    const row = await prisma.socialAccount.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        platform: true,
        channelAccount: { select: { id: true } },
      },
    });
    if (!row) {
      throw ApiError.notFound("Akun media sosial yang ditautkan tidak ditemukan.");
    }
    return {
      id: row.id,
      platform: row.platform,
      ownerId: row.channelAccount?.id ?? null,
    };
  }

  const row = await prisma.socialAutomationAccount.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      platform: true,
      channelAccount: { select: { id: true } },
    },
  });
  if (!row) {
    throw ApiError.notFound("Akun Growth Engine yang ditautkan tidak ditemukan.");
  }
  return {
    id: row.id,
    platform: row.platform,
    ownerId: row.channelAccount?.id ?? null,
  };
}

/**
 * Memvalidasi operasi attach (tautan) atau detach (lepas).
 *
 * Aturan:
 * - platform registry harus cocok dengan platform target;
 * - target tak boleh sudah tertaut ke registry lain;
 * - `socialAccountId` dan `automationAccountId` tak boleh menunjuk baris
 *   legacy yang sama.
 */
export function validateAttach(input: {
  platform: ChannelPlatform;
  registryId: string;
  socialTarget: AttachTarget | null;
  automationTarget: AttachTarget | null;
}): AttachValidationResult {
  const targets = [input.socialTarget, input.automationTarget];

  for (const target of targets) {
    // Melepas (id null) selalu sah dan tak perlu dicek platform.
    if (!target || !target.id) continue;

    if (!target.platform || target.platform !== input.platform) {
      return { ok: false, reason: "PLATFORM_TIDAK_COCOK" };
    }

    // Target yang sudah tertaut ke registry lain = konflik.
    if (target.ownerId && target.ownerId !== input.registryId) {
      return { ok: false, reason: "SUDAH_TERTAUT" };
    }
  }

  // Dua FK tak boleh menunjuk baris legacy yang sama.
  const socialId = input.socialTarget?.id ?? null;
  const automationId = input.automationTarget?.id ?? null;
  if (socialId && automationId && socialId === automationId) {
    return { ok: false, reason: "TARGET_SAMA" };
  }

  return { ok: true };
}

/**
 * Memperbarui baris registry — label, displayName, notes, sekaligus
 * attach/detach ke baris legacy.
 *
 * Urutannya: baca baris → kumpulkan target attach → validasi → tulis.
 * Bila validasi gagal, tak ada yang ditulis sama sekali.
 */
export async function updateChannelAccount(
  id: string,
  input: {
    displayName?: string | null;
    label?: string | null;
    notes?: string | null;
    socialAccountId?: string | null;
    automationAccountId?: string | null;
  }
): Promise<ChannelAccountView> {
  const existing = await prisma.channelAccount.findUnique({
    where: { id },
    select: {
      id: true,
      platform: true,
      socialAccountId: true,
      automationAccountId: true,
    },
  });
  if (!existing) throw ApiError.notFound("Akun registry tidak ditemukan.");

  // Tautan efektif: yang diminta pada input, atau yang sudah ada bila
  // input tak menyentuhnya.
  const socialId =
    input.socialAccountId !== undefined
      ? input.socialAccountId
      : existing.socialAccountId;
  const automationId =
    input.automationAccountId !== undefined
      ? input.automationAccountId
      : existing.automationAccountId;

  const socialTarget = await resolveAttachTarget("social", socialId);
  const automationTarget = await resolveAttachTarget("automation", automationId);

  const validasi = validateAttach({
    platform: existing.platform,
    registryId: existing.id,
    socialTarget,
    automationTarget,
  });
  if (!validasi.ok) {
    throw ApiError.badRequest(
      PESAN_VALIDASI[validasi.reason] ?? "Tautan akun tidak valid."
    );
  }

  const data: Prisma.ChannelAccountUncheckedUpdateInput = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;
  if (input.label !== undefined) data.label = input.label;
  if (input.notes !== undefined) data.notes = input.notes;
  if (input.socialAccountId !== undefined) {
    data.socialAccountId = input.socialAccountId;
  }
  if (input.automationAccountId !== undefined) {
    data.automationAccountId = input.automationAccountId;
  }

  const updated = await prisma.channelAccount.update({
    where: { id },
    data,
    include: REGISTRY_INCLUDE,
  });

  let view = mapChannelAccount(updated);

  // Kolom `status` di database cuma cache — disegarkan agar tak basi total
  // dan tetap bisa dipakai sebagai filter/indeks di SQL. Hasil update kedua
  // yang dipakai supaya `updatedAt` tetap konsisten dengan isi baris.
  if (updated.status !== view.status) {
    const refreshed = await prisma.channelAccount.update({
      where: { id },
      data: { status: view.status },
      include: REGISTRY_INCLUDE,
    });
    view = mapChannelAccount(refreshed);
  }

  return view;
}

/**
 * Menghapus baris registry saja.
 *
 * Karena FK memakai `onDelete: SetNull`, tabel legacy tetap utuh — yang
 * hilang hanya tautannya.
 */
export async function deleteChannelAccount(id: string): Promise<{ id: string }> {
  const existing = await prisma.channelAccount.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) throw ApiError.notFound("Akun registry tidak ditemukan.");

  await prisma.channelAccount.delete({ where: { id } });
  return { id };
}

/**
 * Ringkasan registry.
 *
 * Dihitung dari `listChannelAccounts()` supaya angka pada ringkasan selalu
 * sama dengan isi tabel — tak ada sumber hitungan lain yang bisa melenceng.
 */
export async function getChannelAccountSummary(): Promise<ChannelAccountSummary> {
  const views = await listChannelAccounts();

  const byStatus: Record<ChannelAccountStatus, number> = {
    ACTIVE: 0,
    DEGRADED: 0,
    DISCONNECTED: 0,
  };
  const byPlatform: Record<string, number> = {};
  const capabilityCounts = {
    canScrape: 0,
    canPublish: 0,
    canBroadcast: 0,
    canSendWhatsapp: 0,
  };

  for (const view of views) {
    byStatus[view.status] += 1;
    byPlatform[view.platform] = (byPlatform[view.platform] ?? 0) + 1;
    if (view.capabilities.canScrape) capabilityCounts.canScrape += 1;
    if (view.capabilities.canPublish) capabilityCounts.canPublish += 1;
    if (view.capabilities.canBroadcast) capabilityCounts.canBroadcast += 1;
    if (view.capabilities.canSendWhatsapp) capabilityCounts.canSendWhatsapp += 1;
  }

  return {
    total: views.length,
    byStatus,
    byPlatform,
    capabilityCounts,
  };
}
