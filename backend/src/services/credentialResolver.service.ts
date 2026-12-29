/**
 * Resolver kredensial terpusat.
 *
 * MASALAH YANG DISOLUSIKAN
 * -----------------------
 * Sebelum modul ini ada, tiap rahasia punya sumbernya sendiri yang
 * tersebar di beberapa tempat:
 *
 *   - AI             -> env (BLUEPACK_API_KEY / AI_API_KEY) ATAU baris ApiCredential
 *   - OpenWA API key -> env (OPENWA_API_KEY) ATAU baris ApiCredential
 *                       (tapi resolver-nya tak pernah didaftarkan, sehingga
 *                        kredensial dari panel praktis tidak pernah dipakai)
 *   - SMTP           -> env saja
 *   - Meta/Telegram  -> env saja
 *
 * Dua sumber kebenaran untuk nilai yang sama, tanpa aturan tegas mana yang
 * menang. Panel admin juga tak bisa mengelola sebagian kredensial.
 *
 * ATURAN YANG KITA TEGAKKAN
 * -------------------------
 * Setiap rahasia punya satu "slot" dengan nama stabil, misalnya
 * `ai.primary` atau `openwa.api_key`. Slot itu dipetakan ke tepat satu baris
 * `ApiCredential` lewat kolom `key`.
 *
 * Urutan prioritas saat membaca sebuah slot:
 *
 *   1. Baris `ApiCredential` dengan `key` = slot tersebut, `isEnabled` = true.
 *      Ini sumber kebenaran utama — dikelola admin lewat panel.
 *   2. Variabel environment sebagai cadangan, supaya server tetap jalan
 *      walau admin belum pernah mengisi panel.
 *   3. `null` — pemanggil wajib menangani kondisi ini (biasanya berarti
 *      fitur tersebut belum dikonfigurasi dan harus menolak operasi).
 *
 * Dengan aturan ini, memindahkan kredensial dari environment ke panel
 * tidak mengubah kode sama sekali, dan environment tetap berfungsi sebagai
 * jaring pengaman.
 *
 * CATATAN KEAMANAN
 * ----------------
 * Nilai rahasia tidak pernah masuk ke log maupun dikembalikan ke peramban.
 * Fungsi ini hanya dipakai di sisi server.
 */

import { ApiCredentialProvider, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { env } from "@/config/env";
import { decryptSecret } from "@/lib/secretCrypto";
import { logger } from "@/lib/logger";

/**
 * Daftar slot kredensial yang dikenali aplikasi.
 *
 * Slot ini adalah "katalog resmi" — menambah slot baru berarti menambah
 * entri di sini, menambah provider enum bila perlu, lalu mendaftarkan
 * pembacaan slot itu di modul yang memakainya.
 */
export const CREDENTIAL_SLOTS = {
  /** Kunci API asisten virtual AI (OpenAI-compatible). */
  AI_PRIMARY: "ai.primary",
  /** Kunci API gateway WhatsApp OpenWA. */
  OPENWA_API_KEY: "openwa.api_key",
  /** Kunci HMAC penanda tangan webhook OpenWA. */
  OPENWA_WEBHOOK_SECRET: "openwa.webhook_secret",
  /** Password SMTP untuk pengiriman email. */
  SMTP_PASSWORD: "smtp.password",
  /** App secret Meta untuk verifikasi tanda tangan callback. */
  META_APP_SECRET: "meta.app_secret",
  /**
   * App ID Meta (Facebook Login).
   *
   * Dipakai untuk membangun URL OAuth — tanpa ini admin tak bisa masuk
   * lewat Facebook Login, dan satu-satunya jalan adalah menempel token
   * Page Access Token secara manual.
   */
  META_APP_ID: "meta.app_id",
  /** Verify token Meta saat pendaftaran callback. */
  META_VERIFY_TOKEN: "meta.verify_token",
  /** Secret token webhook bot Telegram. */
  TELEGRAM_WEBHOOK_SECRET: "telegram.webhook_secret",
} as const;

export type CredentialSlot = (typeof CREDENTIAL_SLOTS)[keyof typeof CREDENTIAL_SLOTS];

/**
 * Metadata tiap slot: provider-nya dan nama variabel environment cadangan.
 *
 * Dipakai panel admin untuk menampilkan slot yang bisa diisi, dan dipakai
 * resolver untuk menentukan fallback ke environment.
 *
 * `envVars` berisi daftar nama variabel yang diizinkan untuk slot tersebut,
 * diperiksa berurutan. Alias dipakai untuk kompatibilitas: layanan AI
 * dulunya memakai `BLUEPACK_API_KEY`, lalu berganti ke `AI_API_KEY` —
 * keduanya menunjuk slot yang sama, jadi tidak ada dua sumber kebenaran.
 */
export const CREDENTIAL_SLOT_META: Record<
  CredentialSlot,
  {
    provider: ApiCredentialProvider;
    envVars: string[];
    label: string;
    hint: string;
  }
> = {
  [CREDENTIAL_SLOTS.AI_PRIMARY]: {
    provider: ApiCredentialProvider.AI,
    envVars: ["AI_API_KEY", "BLUEPACK_API_KEY"],
    label: "Asisten Virtual AI",
    hint: "Kunci API layanan AI OpenAI-compatible untuk widget asisten virtual.",
  },
  [CREDENTIAL_SLOTS.OPENWA_API_KEY]: {
    provider: ApiCredentialProvider.WHATSAPP_GATEWAY,
    envVars: ["OPENWA_API_KEY"],
    label: "Gateway WhatsApp OpenWA",
    hint: "Kunci API OpenWA yang dikirim sebagai header X-API-Key.",
  },
  [CREDENTIAL_SLOTS.OPENWA_WEBHOOK_SECRET]: {
    provider: ApiCredentialProvider.WHATSAPP_GATEWAY,
    envVars: ["OPENWA_WEBHOOK_SECRET"],
    label: "Webhook OpenWA",
    hint: "Kunci HMAC-SHA256 penanda tangan delivery webhook OpenWA.",
  },
  [CREDENTIAL_SLOTS.SMTP_PASSWORD]: {
    provider: ApiCredentialProvider.EMAIL,
    envVars: ["SMTP_PASS"],
    label: "Email / SMTP",
    hint: "Password SMTP untuk pengiriman email notifikasi.",
  },
  [CREDENTIAL_SLOTS.META_APP_SECRET]: {
    provider: ApiCredentialProvider.META_WEBHOOK,
    envVars: ["META_APP_SECRET"],
    label: "Meta App Secret",
    hint: "App secret Meta untuk memverifikasi tanda tangan X-Hub-Signature-256.",
  },
  [CREDENTIAL_SLOTS.META_APP_ID]: {
    provider: ApiCredentialProvider.META_WEBHOOK,
    envVars: ["META_APP_ID", "FACEBOOK_APP_ID"],
    label: "Meta App ID",
    hint: "App ID dari Meta for Developers — dipakai untuk Facebook Login.",
  },
  [CREDENTIAL_SLOTS.META_VERIFY_TOKEN]: {
    provider: ApiCredentialProvider.META_WEBHOOK,
    envVars: ["META_VERIFY_TOKEN"],
    label: "Meta Verify Token",
    hint: "Token verifikasi callback Meta (dikirim saat pendaftaran webhook).",
  },
  [CREDENTIAL_SLOTS.TELEGRAM_WEBHOOK_SECRET]: {
    provider: ApiCredentialProvider.TELEGRAM_WEBHOOK,
    envVars: ["TELEGRAM_WEBHOOK_SECRET"],
    label: "Webhook Telegram",
    hint: "Secret token yang diminta Telegram saat mendaftarkan webhook bot.",
  },
};

/**
 * Cache hasil resolusi per slot.
 *
 * Nilai kredensial jarang berubah, tapi panel admin harus bisa mengubahnya
 * dan efeknya terasa dalam hitungan detik. TTL pendek 60 detik cukup, dan
 * `invalidateCredentialCache()` dipanggil setiap kali admin menyimpan.
 */
const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: string | null;
  stamp: number;
  /** Id kredensial yang dipakai — null bila jatuh ke environment. */
  credentialId: string | null;
  /** Sumber nilai: "panel" (kredensial admin) atau "environment". */
  source: "panel" | "environment";
}

const cache = new Map<CredentialSlot, CacheEntry>();

/** Buang cache supaya perubahan baru langsung dipakai. */
export function invalidateCredentialCache(): void {
  cache.clear();
}

/**
 * Baca nilai sebuah slot kredensial.
 *
 * @param slot Slot yang diminta, mis. `CREDENTIAL_SLOTS.AI_PRIMARY`.
 * @returns Nilai rahasia, atau `null` bila belum dikonfigurasi di mana pun.
 */
export async function resolveCredential(
  slot: CredentialSlot
): Promise<string | null> {
  const now = Date.now();
  const cached = cache.get(slot);
  if (cached && now - cached.stamp < CACHE_TTL_MS) {
    return cached.value;
  }

  const meta = CREDENTIAL_SLOT_META[slot];
  let value: string | null = null;
  let credentialId: string | null = null;
  let source: "panel" | "environment" = "environment";

  try {
    const row = await prisma.apiCredential.findFirst({
      where: { key: slot, isEnabled: true },
      orderBy: { updatedAt: "desc" },
      select: { id: true, secret: true },
    });

    if (row) {
      const plain = decryptSecret(row.secret);
      if (plain && plain.length > 0) {
        value = plain;
        credentialId = row.id;
        source = "panel";
      }
    }
  } catch (error) {
    // Database tidak bisa dibaca — jangan sampai seluruh modul mati.
    // Jatuh ke environment sebagai cadangan.
    logger.error(
      `[Credential] Gagal membaca slot "${slot}" dari database:`,
      error
    );
  }

  if (value === null) {
    value = readEnvFallback(meta.envVars);
  }

  cache.set(slot, { value, stamp: now, credentialId, source });
  return value;
}

/**
 * Baca nilai slot beserta sumbernya.
 *
 * Dipakai endpoint status yang perlu menjelaskan ke admin apakah kredensial
 * aktif berasal dari panel admin atau dari environment server.
 */
export async function resolveCredentialDetailed(slot: CredentialSlot): Promise<{
  value: string | null;
  source: "panel" | "environment" | "none";
  credentialId: string | null;
}> {
  const value = await resolveCredential(slot);
  if (value === null) {
    return { value: null, source: "none", credentialId: null };
  }

  const cached = cache.get(slot);
  return {
    value,
    source: cached?.source ?? "environment",
    credentialId: cached?.credentialId ?? null,
  };
}

/**
 * Tandai kredensial panel sebagai "terakhir dipakai".
 *
 * Hanya relevan kalau slot benar-benar dilayani oleh baris di panel —
 * environment tidak punya baris untuk ditandai.
 */
export async function markCredentialUsed(slot: CredentialSlot): Promise<void> {
  const cached = cache.get(slot);
  if (!cached?.credentialId) return;

  try {
    await prisma.apiCredential.update({
      where: { id: cached.credentialId },
      data: { lastUsedAt: new Date() },
    });
  } catch (error) {
    // Penandaan "terakhir dipakai" bukan operasi kritis — kegagalan tidak
    // boleh menggagalkan request yang sedang berjalan.
    logger.debug(`[Credential] Gagal menandai slot "${slot}" sebagai dipakai:`, error);
  }
}

/**
 * Baca cadangan dari environment untuk sebuah slot.
 *
 * Nama variabel diambil dari katalog slot, jadi tak ada lagi pembacaan
 * `process.env` yang tersebar di banyak modul. Beberapa slot punya lebih dari
 * satu nama (alias) — diperiksa berurutan, yang pertama terisi menang.
 */
function readEnvFallback(envVars: string[]): string | null {
  for (const envVar of envVars) {
    const raw = process.env[envVar];
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

/**
 * Daftar slot yang terisi beserta sumbernya — untuk halaman status.
 *
 * Nilai rahasia sendiri tidak pernah dikembalikan; hanya status terisi/tidak
 * dan dari mana asalnya.
 */
export async function listCredentialStatus(): Promise<
  Array<{
    slot: CredentialSlot;
    label: string;
    hint: string;
    provider: ApiCredentialProvider;
    envVars: string[];
    configured: boolean;
    source: "panel" | "environment" | "none";
  }>
> {
  const entries = Object.entries(CREDENTIAL_SLOT_META) as Array<
    [CredentialSlot, (typeof CREDENTIAL_SLOT_META)[CredentialSlot]]
  >;

  return Promise.all(
    entries.map(async ([slot, meta]) => {
      const resolved = await resolveCredentialDetailed(slot);
      return {
        slot,
        label: meta.label,
        hint: meta.hint,
        provider: meta.provider,
        envVars: meta.envVars,
        configured: resolved.value !== null,
        source: resolved.source,
      };
    })
  );
}

/** Where clause Prisma untuk mencari baris pada sebuah slot. */
export function slotWhere(slot: CredentialSlot): Prisma.ApiCredentialWhereInput {
  return { key: slot, isEnabled: true };
}
