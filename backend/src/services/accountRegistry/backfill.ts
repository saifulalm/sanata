/**
 * Perencana backfill registry akun.
 *
 * `planBackfill` adalah fungsi **murni**: ia menerima cuplikan tabel legacy
 * dan menghasilkan rencana baris registry + penetapan koneksi. Tak menyentuh
 * database — jadi seluruh aturan penggabungan bisa diuji tanpa DB.
 *
 * Aturan penggabungan:
 * 1. Setiap `SocialAccount` → satu baris registry.
 * 2. Setiap `SocialAutomationAccount`:
 *    - bila `socialAccountId` terisi → pasang ke baris registry akun itu;
 *    - bila tidak → cari baris registry dengan `(platform, username)` sama;
 *      kalau ada, pasang; kalau tidak, buat baris baru.
 * 3. Setiap `BroadcastChannelConnection`:
 *    - bila `socialAccountId` terisi → pasang ke baris registry akun itu;
 *    - bila tidak → buat baris baru dengan platform sesuai kanalnya.
 *
 * Plan bersifat **idempotent**: rencana yang sama dihasilkan berapa kali pun
 * dijalankan, jadi eksekutor bisa aman dijalankan ulang.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { ChannelPlatform } from "@/services/accountRegistry/status";

/** Platform yang dikenal registry. */
const PLATFORM_VALID: ChannelPlatform[] = [
  "INSTAGRAM",
  "THREADS",
  "FACEBOOK",
  "WHATSAPP",
  "TELEGRAM",
  "EMAIL",
];

/**
 * Memeriksa apakah sebuah nilai platform-string adalah platform registry.
 *
 * Platform legacy dan platform registry memakai nama yang sama, jadi
 * pemetaannya identitas — tapi tetap dijaga agar platform tak dikenal
 * (mis. kanal baru yang ditambahkan ke enum lama) tak ikut ter-backfill
 * dengan diam-diam.
 */
function isKnownPlatform(value: string): value is ChannelPlatform {
  return (PLATFORM_VALID as string[]).includes(value);
}

/** Baris `SocialAccount` yang dipakai perencana. */
export interface LegacySocialAccount {
  id: string;
  platform: string;
  username: string;
  displayName: string | null;
  label: string | null;
}

/** Baris `SocialAutomationAccount` yang dipakai perencana. */
export interface LegacyAutomationAccount {
  id: string;
  platform: string;
  username: string;
  label: string | null;
  socialAccountId: string | null;
}

/** Baris `BroadcastChannelConnection` yang dipakai perencana. */
export interface LegacyBroadcastConnection {
  id: string;
  channel: string;
  accountKey: string;
  label: string;
  socialAccountId: string | null;
}

/** Satu baris registry yang dihasilkan perencana. */
export interface PlannedChannelAccount {
  platform: ChannelPlatform;
  username: string;
  displayName: string | null;
  label: string | null;
  origin: string;
  socialAccountId: string | null;
  automationAccountId: string | null;
}

/** Penetapan koneksi broadcast ke baris registry. */
export interface PlannedConnectionAssignment {
  connectionId: string;
  platform: ChannelPlatform;
  username: string;
}

export interface BackfillPlan {
  accounts: PlannedChannelAccount[];
  connectionAssignments: PlannedConnectionAssignment[];
  /** Peringatan yang tak menggagalkan proses (mis. platform tak cocok). */
  warnings: string[];
}

/** Kunci gabungan platform + username untuk mencocokkan baris kembar. */
function planKey(platform: string, username: string): string {
  return `${platform}::${username}`;
}

/**
 * Memetakan kanal koneksi broadcast ke platform registry.
 *
 * Nama kanal `BroadcastChannel` identik dengan nama `ChannelPlatform`
 * (EMAIL→EMAIL, TELEGRAM→TELEGRAM, dst), jadi pemetaannya identitas —
 * bukan hardcode `WHATSAPP`, karena koneksi email/Telegram punya platformnya
 * sendiri. Kanal tak dikenal menghasilkan `null` dan dilewati.
 */
function mapChannelToPlatform(channel: string): ChannelPlatform | null {
  return isKnownPlatform(channel) ? channel : null;
}

/**
 * Menyusun rencana backfill registry akun dari cuplikan data legacy.
 *
 * Fungsi murni: input sama → output sama, tanpa efek samping dan tanpa
 * akses database. Semua keputusan penggabungan terjadi di sini supaya bisa
 * diuji tanpa DB.
 */
export function planBackfill(input: {
  socialAccounts: LegacySocialAccount[];
  automationAccounts: LegacyAutomationAccount[];
  broadcastConnections: LegacyBroadcastConnection[];
}): BackfillPlan {
  const accounts: PlannedChannelAccount[] = [];
  const connectionAssignments: PlannedConnectionAssignment[] = [];
  const warnings: string[] = [];

  /** Baris registry per id akun publish. */
  const socById = new Map<string, PlannedChannelAccount>();
  /** Baris registry per kombinasi platform + username. */
  const socByKey = new Map<string, PlannedChannelAccount>();
  /** Id akun publish yang sudah dipakai baris registry (FK-nya unik). */
  const claimedSocialAccountIds = new Set<string>();

  // 1. Setiap akun publish → satu baris registry.
  for (const account of input.socialAccounts) {
    if (!isKnownPlatform(account.platform)) {
      warnings.push(
        `Akun publish ${account.username} punya platform "${account.platform}" yang tak dikenal registry — dilewati.`
      );
      continue;
    }
    if (socById.has(account.id)) continue;

    const row: PlannedChannelAccount = {
      platform: account.platform,
      username: account.username,
      displayName: account.displayName,
      label: account.label,
      origin: "social_account",
      socialAccountId: account.id,
      automationAccountId: null,
    };
    accounts.push(row);
    socById.set(account.id, row);
    socByKey.set(planKey(row.platform, row.username), row);
    claimedSocialAccountIds.add(account.id);
  }

  // 2. Akun scraping → pasang ke baris yang ada, atau buat baris baru.
  for (const account of input.automationAccounts) {
    if (!isKnownPlatform(account.platform)) {
      warnings.push(
        `Akun scraping ${account.username} punya platform "${account.platform}" yang tak dikenal registry — dilewati.`
      );
      continue;
    }

    // 2a. Tertaut eksplisit ke akun publish.
    if (account.socialAccountId) {
      const target = socById.get(account.socialAccountId);
      if (target) {
        if (target.platform !== account.platform) {
          warnings.push(
            `Platform akun scraping ${account.platform} berbeda dari akun publish ${target.platform} — tautan mengikuti socialAccountId.`
          );
        }
        if (target.automationAccountId && target.automationAccountId !== account.id) {
          warnings.push(
            `Baris registry ${target.platform}/${target.username} sudah tertaut ke akun scraping ${target.automationAccountId} — akun scraping ${account.id} tak ditambahkan.`
          );
          continue;
        }
        target.automationAccountId = account.id;
        continue;
      }

      // 2b. Akun publish yang ditunjuk tak ada (atau tak dikenal) → baris baru.
      if (claimedSocialAccountIds.has(account.socialAccountId)) {
        warnings.push(
          `Akun publish ${account.socialAccountId} sudah dipakai baris registry lain — akun scraping ${account.id} dilewati.`
        );
        continue;
      }
      const row: PlannedChannelAccount = {
        platform: account.platform,
        username: account.username,
        displayName: null,
        label: account.label,
        origin: "automation_account",
        socialAccountId: account.socialAccountId,
        automationAccountId: account.id,
      };
      accounts.push(row);
      socByKey.set(planKey(row.platform, row.username), row);
      claimedSocialAccountIds.add(account.socialAccountId);
      continue;
    }

    // 2c. Tanpa tautan → cari baris kembar (platform, username).
    const twin = socByKey.get(planKey(account.platform, account.username));
    if (twin) {
      if (twin.automationAccountId && twin.automationAccountId !== account.id) {
        warnings.push(
          `Baris registry ${twin.platform}/${twin.username} sudah tertaut ke akun scraping ${twin.automationAccountId} — akun scraping ${account.id} tak ditambahkan.`
        );
        continue;
      }
      twin.automationAccountId = account.id;
      continue;
    }

    // 2d. Tanpa tautan dan tanpa kembar → baris baru.
    const row: PlannedChannelAccount = {
      platform: account.platform,
      username: account.username,
      displayName: null,
      label: account.label,
      origin: "automation_account",
      socialAccountId: null,
      automationAccountId: account.id,
    };
    accounts.push(row);
    socByKey.set(planKey(row.platform, row.username), row);
  }

  // 3. Koneksi broadcast → tautkan ke baris registry.
  for (const connection of input.broadcastConnections) {
    let target: PlannedChannelAccount | undefined;

    if (connection.socialAccountId) {
      target = socById.get(connection.socialAccountId);
      if (!target) {
        // Akun publish yang ditunjuk tak dikenal registry → buat baris baru
        // dengan platform dari kanal koneksi.
        const platform = mapChannelToPlatform(connection.channel);
        if (!platform) {
          warnings.push(
            `Koneksi broadcast ${connection.accountKey} punya kanal "${connection.channel}" yang tak dikenal registry — dilewati.`
          );
          continue;
        }
        if (claimedSocialAccountIds.has(connection.socialAccountId)) {
          warnings.push(
            `Akun publish ${connection.socialAccountId} sudah dipakai baris registry lain — koneksi ${connection.id} dilewati.`
          );
          continue;
        }
        const row: PlannedChannelAccount = {
          platform,
          username: connection.accountKey,
          displayName: null,
          label: connection.label,
          origin: "broadcast_connection",
          socialAccountId: connection.socialAccountId,
          automationAccountId: null,
        };
        accounts.push(row);
        socByKey.set(planKey(row.platform, row.username), row);
        claimedSocialAccountIds.add(connection.socialAccountId);
        target = row;
      }
    } else {
      // Tanpa akun media sosial → baris baru dengan platform dari kanal.
      const platform = mapChannelToPlatform(connection.channel);
      if (!platform) {
        warnings.push(
          `Koneksi broadcast ${connection.accountKey} punya kanal "${connection.channel}" yang tak dikenal registry — dilewati.`
        );
        continue;
      }
      const twin = socByKey.get(planKey(platform, connection.accountKey));
      if (twin) {
        target = twin;
      } else {
        const row: PlannedChannelAccount = {
          platform,
          username: connection.accountKey,
          displayName: null,
          label: connection.label,
          origin: "broadcast_connection",
          socialAccountId: null,
          automationAccountId: null,
        };
        accounts.push(row);
        socByKey.set(planKey(row.platform, row.username), row);
        target = row;
      }
    }

    connectionAssignments.push({
      connectionId: connection.id,
      platform: target.platform,
      username: target.username,
    });
  }

  return { accounts, connectionAssignments, warnings };
}

/**
 * Menjalankan backfill registry.
 *
 * Idempotent: baris registry di-upsert berdasarkan `(platform, username)`,
 * dan FK yang sudah terisi tak ditimpa. Menjalankan dua kali menghasilkan
 * jumlah baris yang sama dan tak pernah melempar P2002.
 */
export async function runBackfill(): Promise<{
  accountsCreated: number;
  accountsUpdated: number;
  connectionsAssigned: number;
  warnings: string[];
}> {
  const [socialAccounts, automationAccounts, broadcastConnections] =
    await Promise.all([
      prisma.socialAccount.findMany({
        select: { id: true, platform: true, username: true, displayName: true, label: true },
      }),
      prisma.socialAutomationAccount.findMany({
        select: { id: true, platform: true, username: true, label: true, socialAccountId: true },
      }),
      prisma.broadcastChannelConnection.findMany({
        select: { id: true, channel: true, accountKey: true, label: true, socialAccountId: true },
      }),
    ]);

  const plan = planBackfill({
    socialAccounts: socialAccounts as LegacySocialAccount[],
    automationAccounts: automationAccounts as LegacyAutomationAccount[],
    broadcastConnections: broadcastConnections as LegacyBroadcastConnection[],
  });

  let accountsCreated = 0;
  let accountsUpdated = 0;

  for (const planned of plan.accounts) {
    const existing = await prisma.channelAccount.findUnique({
      where: {
        platform_username: { platform: planned.platform, username: planned.username },
      },
      select: { id: true, socialAccountId: true, automationAccountId: true },
    });

    if (!existing) {
      await prisma.channelAccount.create({
        data: {
          platform: planned.platform,
          username: planned.username,
          displayName: planned.displayName,
          label: planned.label,
          origin: planned.origin,
          socialAccountId: planned.socialAccountId,
          automationAccountId: planned.automationAccountId,
        },
      });
      accountsCreated += 1;
      continue;
    }

    // FK yang sudah terisi tak ditimpa — data lama tak boleh hilang.
    await prisma.channelAccount.update({
      where: { id: existing.id },
      data: {
        ...(planned.socialAccountId && !existing.socialAccountId
          ? { socialAccountId: planned.socialAccountId }
          : {}),
        ...(planned.automationAccountId && !existing.automationAccountId
          ? { automationAccountId: planned.automationAccountId }
          : {}),
      },
    });
    accountsUpdated += 1;
  }

  let connectionsAssigned = 0;
  for (const assignment of plan.connectionAssignments) {
    const registry = await prisma.channelAccount.findUnique({
      where: {
        platform_username: {
          platform: assignment.platform,
          username: assignment.username,
        },
      },
      select: { id: true },
    });
    if (!registry) continue;

    await prisma.broadcastChannelConnection.update({
      where: { id: assignment.connectionId },
      data: { channelAccountId: registry.id },
    });
    connectionsAssigned += 1;
  }

  for (const warning of plan.warnings) {
    logger.warn(`[registry] ${warning}`);
  }

  return { accountsCreated, accountsUpdated, connectionsAssigned, warnings: plan.warnings };
}
