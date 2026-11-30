/**
 * Service akun Growth Engine.
 *
 * Menyimpan kredensial cookies/token privat untuk scraping dan publish.
 * Kredensial dienkripsi AES-256-GCM lewat `secretCrypto` (kunci turunan dari
 * `JWT_ACCESS_SECRET`) sehingga tidak pernah tertulis mentah di database
 * maupun bocor ke log.
 *
 * Modul ini juga menjadi **jembatan** ke `SocialAccount`: kalau sebuah akun
 * Growth Engine butuh publish post (Threads/Instagram), akun itu dipasangkan
 * ke `SocialAccount` yang sudah punya sesi login.
 */

import { prisma } from "@/lib/prisma";
import { encryptJson, decryptJson } from "@/lib/secretCrypto";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import { syncChannelAccountLinks } from "@/services/accountRegistry/sync";
import type {
  GrowthEnginePlatform,
  SocialAutomationAccountStatus,
  SocialAutomationAuthType,
} from "@prisma/client";

/** Kredensial yang disimpan (masih bentuk mentah saat diterima dari admin). */
export interface AccountCredentialInput {
  /** Header cookie Meta lengkap (`sessionid=...; csrftoken=...`). */
  cookie?: string | null;
  /** Token dinamis `fb_dtsg`. */
  fbDtsg?: string | null;
  /** Token LSD (`x-fb-lsd`). */
  lsd?: string | null;
  /** `x-ig-app-id` untuk Instagram. */
  igAppId?: string | null;
  /** User agent custom. */
  userAgent?: string | null;
  /** URL proxy opsional. */
  proxyUrl?: string | null;
  /** Token akses resmi (untuk `OFFICIAL_API`). */
  accessToken?: string | null;
  /** Secret aplikasi Meta (untuk `OFFICIAL_API`). */
  appSecret?: string | null;
}

/** Bentuk akun yang dikirim ke klien (tanpa nilai kredensial mentah). */
export interface AutomationAccountView {
  id: string;
  platform: GrowthEnginePlatform;
  username: string;
  label: string | null;
  authType: SocialAutomationAuthType;
  status: SocialAutomationAccountStatus;
  statusMessage: string | null;
  waSessionKey: string | null;
  socialAccountId: string | null;
  cooldownUntil: string | null;
  lastCheckedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Ringkasan kredensial — hanya ada/tidak, tanpa nilai. */
  hasCredentials: boolean;
  hasCookie: boolean;
  hasAccessToken: boolean;
}

/** Memetakan baris database menjadi bentuk yang aman dikirim ke klien. */
function mapAccount(
  row: {
    id: string;
    platform: GrowthEnginePlatform;
    username: string;
    label: string | null;
    authType: SocialAutomationAuthType;
    status: SocialAutomationAccountStatus;
    statusMessage: string | null;
    waSessionKey: string | null;
    socialAccountId: string | null;
    cooldownUntil: Date | null;
    lastCheckedAt: Date | null;
    lastUsedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    credentialsEncrypted: string | null;
  }
): AutomationAccountView {
  let credentialKeys: string[] = [];
  if (row.credentialsEncrypted) {
    try {
      const decrypted = decryptJson<AccountCredentialInput>(row.credentialsEncrypted);
      credentialKeys = decrypted ? Object.keys(decrypted) : [];
    } catch {
      credentialKeys = [];
    }
  }

  return {
    id: row.id,
    platform: row.platform,
    username: row.username,
    label: row.label,
    authType: row.authType,
    status: row.status,
    statusMessage: row.statusMessage,
    waSessionKey: row.waSessionKey,
    socialAccountId: row.socialAccountId,
    cooldownUntil: row.cooldownUntil ? row.cooldownUntil.toISOString() : null,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    hasCredentials: credentialKeys.length > 0,
    hasCookie: credentialKeys.includes("cookie"),
    hasAccessToken: credentialKeys.includes("accessToken"),
  };
}

/** Daftar akun Growth Engine. */
export async function listAccounts(options: {
  platform?: GrowthEnginePlatform | null;
  status?: SocialAutomationAccountStatus | null;
} = {}): Promise<AutomationAccountView[]> {
  const rows = await prisma.socialAutomationAccount.findMany({
    where: {
      ...(options.platform ? { platform: options.platform } : {}),
      ...(options.status ? { status: options.status } : {}),
    },
    orderBy: [{ platform: "asc" }, { username: "asc" }],
  });

  return rows.map(mapAccount);
}

/** Detail satu akun. */
export async function getAccount(id: string): Promise<AutomationAccountView> {
  const row = await prisma.socialAutomationAccount.findUnique({ where: { id } });
  if (!row) throw ApiError.notFound("Akun Growth Engine tidak ditemukan.");
  return mapAccount(row);
}

/**
 * Membuat akun Growth Engine baru.
 *
 * Kredensial dienkripsi sebelum disimpan. Bila akun bertipe `WA_SESSION`,
 * `waSessionKey` wajib diisi karena itu yang menunjuk ke sesi gateway OpenWA.
 */
export async function createAccount(input: {
  platform: GrowthEnginePlatform;
  username: string;
  label?: string | null;
  authType: SocialAutomationAuthType;
  credentials?: AccountCredentialInput | null;
  waSessionKey?: string | null;
  socialAccountId?: string | null;
}): Promise<AutomationAccountView> {
  const username = input.username.trim().replace(/^@/, "");
  if (!username) throw ApiError.badRequest("Username akun wajib diisi.");

  if (input.authType === "WA_SESSION" && !input.waSessionKey) {
    throw ApiError.badRequest(
      "Akun WhatsApp wajib menunjuk ke sesi gateway (waSessionKey)."
    );
  }

  const credentials = input.credentials ?? null;
  const encrypted = credentials ? encryptJson(credentials) : null;

  try {
    const row = await prisma.socialAutomationAccount.create({
      data: {
        platform: input.platform,
        username,
        label: input.label?.trim() || null,
        authType: input.authType,
        credentialsEncrypted: encrypted,
        waSessionKey: input.waSessionKey?.trim() || null,
        socialAccountId: input.socialAccountId?.trim() || null,
        status: "ACTIVE",
      },
    });
    return mapAccount(row);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw ApiError.conflict(
        `Akun ${input.platform} dengan username "${username}" sudah terdaftar.`
      );
    }
    throw error;
  }
}

/**
 * Memperbarui akun.
 *
 * Bila kredensial baru diberikan, kredensial lama digabung dengan yang baru
 * (field yang tidak dikirim tetap memakai nilai lama). Ini penting karena
 * admin sering hanya memperbarui satu bagian kredensial — misalnya mengganti
 * `fb_dtsg` yang kedaluwarsa — dan cookie sesi yang masih valid tak boleh
 * ikut terhapus.
 *
 * Bila `credentials` diisi objek kosong, kredensial lama dihapus sepenuhnya.
 */
export async function updateAccount(
  id: string,
  input: {
    label?: string | null;
    status?: SocialAutomationAccountStatus | null;
    statusMessage?: string | null;
    credentials?: AccountCredentialInput | null;
    waSessionKey?: string | null;
    socialAccountId?: string | null;
  }
): Promise<AutomationAccountView> {
  const existing = await prisma.socialAutomationAccount.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Akun Growth Engine tidak ditemukan.");

  // Kredensial lama dibaca lalu digabung dengan kredensial baru.
  let mergedCredentials: AccountCredentialInput | null = null;
  if (input.credentials !== undefined && input.credentials !== null) {
    const previous = await readCredentials(id);
    mergedCredentials = { ...(previous ?? {}), ...input.credentials };
  }

  const row = await prisma.socialAutomationAccount.update({
    where: { id },
    data: {
      ...(input.label !== undefined ? { label: input.label?.trim() || null } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.statusMessage !== undefined
        ? { statusMessage: input.statusMessage?.trim() || null }
        : {}),
      ...(input.waSessionKey !== undefined
        ? { waSessionKey: input.waSessionKey?.trim() || null }
        : {}),
      ...(input.socialAccountId !== undefined
        ? { socialAccountId: input.socialAccountId?.trim() || null }
        : {}),
      ...(mergedCredentials
        ? { credentialsEncrypted: encryptJson(mergedCredentials) }
        : {}),
    },
  });

  // Sinkronkan tautan registry (legacy → registry). Kegagalan hook tak
  // boleh menggagalkan pembaruan akun.
  //
  // Hook hanya dipasang bila `socialAccountId` benar-benar disentuh —
  // field itu yang jadi sumber kebenaran kedua dan bisa bertentangan
  // dengan registry. Nilai yang dikirim adalah nilai SESUDAH pembaruan
  // (`row.socialAccountId`), jadi detach (null) ikut tersinkron.
  if (input.socialAccountId !== undefined) {
    void syncChannelAccountLinks({
      socialAccountId: row.socialAccountId,
      automationAccountId: existing.id,
    }).catch(() => undefined);
  }

  return mapAccount(row);
}

/** Menghapus akun Growth Engine. */
export async function deleteAccount(id: string): Promise<{ id: string }> {
  const existing = await prisma.socialAutomationAccount.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Akun Growth Engine tidak ditemukan.");

  await prisma.socialAutomationAccount.delete({ where: { id } });
  return { id };
}

/**
 * Membaca kredensial mentah sebuah akun.
 *
 * Dipakai modul scraper — bukan pernah dikirim ke klien.
 */
export async function readCredentials(
  id: string
): Promise<AccountCredentialInput | null> {
  const row = await prisma.socialAutomationAccount.findUnique({
    where: { id },
    select: { credentialsEncrypted: true },
  });
  if (!row?.credentialsEncrypted) return null;

  try {
    return decryptJson<AccountCredentialInput>(row.credentialsEncrypted);
  } catch (error) {
    logger.error(
      `[growth-engine] Gagal mendekripsi kredensial akun ${id}:`,
      error
    );
    return null;
  }
}

/**
 * Menandai akun sedang cooldown (rate limited).
 *
 * `cooldownUntil` dipakai worker untuk tidak memakai akun tersebut sampai
 * batas waktu yang ditentukan.
 */
export async function markRateLimited(
  id: string,
  cooldownMinutes: number,
  message: string
): Promise<void> {
  await prisma.socialAutomationAccount.update({
    where: { id },
    data: {
      status: "RATE_LIMITED",
      statusMessage: message.slice(0, 300),
      cooldownUntil: new Date(Date.now() + cooldownMinutes * 60_000),
      lastCheckedAt: new Date(),
    },
  });
}

/** Menandai akun siap dipakai lagi. */
export async function markHealthy(
  id: string,
  message?: string | null
): Promise<void> {
  await prisma.socialAutomationAccount.update({
    where: { id },
    data: {
      status: "ACTIVE",
      statusMessage: message?.slice(0, 300) ?? null,
      cooldownUntil: null,
      lastCheckedAt: new Date(),
      lastUsedAt: new Date(),
    },
  });
}

/**
 * Memilih akun yang siap dipakai untuk sebuah platform.
 *
 * Memakai akun dengan `cooldownUntil` yang sudah lewat, atau akun tanpa
 * cooldown sama sekali.
 */
export async function pickUsableAccount(
  platform: GrowthEnginePlatform | string
): Promise<{
  id: string;
  username: string;
  socialAccountId: string | null;
  waSessionKey: string | null;
} | null> {
  const now = new Date();
  const platformValue = platform as GrowthEnginePlatform;

  const candidates = await prisma.socialAutomationAccount.findMany({
    where: {
      platform: platformValue,
      OR: [{ status: "ACTIVE" }, { cooldownUntil: { lt: now } }],
    },
    orderBy: [{ lastUsedAt: { sort: "asc", nulls: "first" } }],
  });

  for (const candidate of candidates) {
    if (candidate.status === "CHECKPOINT" || candidate.status === "EXPIRED") {
      continue;
    }
    return {
      id: candidate.id,
      username: candidate.username,
      socialAccountId: candidate.socialAccountId,
      waSessionKey: candidate.waSessionKey,
    };
  }

  return null;
}
