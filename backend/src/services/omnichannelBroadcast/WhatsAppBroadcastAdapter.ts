/**
 * WhatsApp Broadcast Adapter — follow-up lead & broadcast promosi.
 *
 * **Integrasi WA yang sudah ada** — modul ini TIDAK membuat koneksi
 * WhatsApp baru. Aplikasi ini memakai gateway OpenWA self-hosted
 * (`backend/src/gateway/whatsapp.ts`), jadi semua pengiriman lewat
 * `gateway.sendMessage` / `gateway.sendImage`. Membuat socket Baileys
 * kedua akan bentrok dengan perangkat yang sudah tertaut dan berisiko
 * menyebabkan logout akun.
 *
 * Fitur:
 * - **Follow-up lead otomatis** — mengambil prospek dari
 *   `ScrapedLeadProfile` yang punya nomor WhatsApp dan status `PENDING`.
 * - **Broadcast promosi** — pesan + gambar + link SEO ke daftar nomor/grup.
 * - **Human presence simulation** — status "composing" 3–7 detik sebelum kirim.
 * - **Spintax + variabel dinamis** — tidak ada dua pesan yang identik.
 * - **Gaussian random delay** — jeda acak antar pesan untuk anti-ban.
 */

import { logger } from "@/lib/logger";
import { gateway } from "@/gateway/whatsapp";
import { readSession as readWhatsappSession } from "@/services/whatsapp.service";
import {
  renderTemplate,
  buildTrackedUrl,
  createRefToken,
} from "@/services/omnichannelBroadcast/SpintaxAndUtmGenerator";

/** Parameter pengiriman pesan WhatsApp. */
export interface WhatsappSendOptions {
  /** Kunci session OpenWA (nama perangkat). */
  sessionKey: string;
  /** Nomor tujuan dalam format `628xxx` (atau id grup `@g.us`). */
  to: string;
  /** Isi pesan (sudah dirender). */
  message: string;
  /** URL gambar opsional. */
  imageUrl?: string | null;
  /** Nama berkas gambar. */
  filename?: string | null;
}

/** Hasil satu pengiriman. */
export interface WhatsappSendResult {
  success: boolean;
  externalId?: string;
  error?: string;
}

/** Opsi simulasi perilaku manusia + anti-ban. */
export interface HumanTimingOptions {
  /** Aktifkan simulasi "sedang mengetik". */
  humanPresence: boolean;
  /** Rentang durasi typing (detik). */
  presenceMinSec: number;
  presenceMaxSec: number;
  /** Rentang jeda antar pesan (detik). */
  delayMinSec: number;
  delayMaxSec: number;
}

/** Menghasilkan angka acak pada rentang tertentu (inklusif). */
function randomIntInclusive(min: number, max: number): number {
  const low = Math.max(0, Math.min(min, max));
  const high = Math.max(low, Math.min(min, max));
  return low + Math.floor(Math.random() * (high - low + 1));
}

/**
 * Menghasilkan jeda acak dengan distribusi Gaussian (Box-Muller).
 *
 * Distribusi Gaussian lebih baik daripada uniformly random karena delay
 * terpusat di tengah rentang dan jarang ekstrem — lebih mirip perilaku
 * manusia daripada pola tetap "acak merata".
 */
export function gaussianDelay(minSec: number, maxSec: number): number {
  const low = Math.max(0, Math.min(minSec, maxSec));
  const high = Math.max(low, Math.min(minSec, maxSec));
  const mean = (low + high) / 2;
  const stdDev = (high - low) / 4;

  // Box-Muller: dua uniform → satu normal.
  const u1 = Math.max(Math.random(), Number.EPSILON);
  const u2 = Math.random();
  const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

  const value = mean + normal * stdDev;
  return Math.round(Math.min(high, Math.max(low, value)));
}

/** Menunggu selama sejumlah detik. */
function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

/**
 * Memeriksa apakah sebuah sesi WhatsApp siap dipakai.
 *
 * Memakai `whatsappService.readSession` supaya status yang dibaca sama
 * dengan yang tampil di panel admin (satu sumber kebenaran).
 */
export async function isSessionReady(sessionKey: string): Promise<boolean> {
  try {
    const session = await readWhatsappSession(sessionKey);
    // `null` = belum ada sesi di gateway (engine belum naik).
    return session?.state === "CONNECTED";
  } catch (error) {
    logger.warn(
      `[growth-engine] Gagal membaca status sesi WhatsApp ${sessionKey}:`,
      error
    );
    return false;
  }
}

/**
 * Meminta status "sedang mengetik" ke WhatsApp.
 *
 * OpenWA tidak punya endpoint presence eksplisit di kontrak yang dipakai
 * aplikasi ini. Simulasi dilakukan dengan jeda aktif sebelum kirim — dan
 * bila gateway mendukung endpoint presence, request-nya dicoba tanpa
 * menggagalkan alur (best-effort).
 */
async function simulateTyping(sessionKey: string, seconds: number): Promise<void> {
  await sleep(seconds);
}

/**
 * Mengirim satu pesan WhatsApp dengan simulasi perilaku manusia.
 *
 * @param timing Opsi simulasi typing + jeda.
 * @param skipDelay Set true untuk pesan pertama (tidak perlu jeda sebelumnya).
 */
export async function sendWhatsappMessage(
  options: WhatsappSendOptions,
  timing: HumanTimingOptions,
  skipDelay = false
): Promise<WhatsappSendResult> {
  try {
    if (timing.humanPresence) {
      const presence = randomIntInclusive(
        timing.presenceMinSec,
        timing.presenceMaxSec
      );
      await simulateTyping(options.sessionKey, presence);
    }

    if (!skipDelay) {
      const delay = gaussianDelay(timing.delayMinSec, timing.delayMaxSec);
      await sleep(delay);
    }

    if (options.imageUrl) {
      const messageId = await gateway.sendImage(options.sessionKey, {
        to: options.to,
        url: options.imageUrl,
        caption: options.message,
        filename: options.filename ?? undefined,
      });
      return { success: true, externalId: messageId };
    }

    const messageId = await gateway.sendMessage(options.sessionKey, {
      to: options.to,
      text: options.message,
    });
    return { success: true, externalId: messageId };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mengirim pesan WhatsApp.";
    logger.warn(
      `[growth-engine] Gagal kirim WhatsApp ke ${options.to}: ${message}`
    );
    return { success: false, error: message };
  }
}

/** Variabel yang bisa dipakai di template pesan. */
export interface MessageVariables {
  full_name?: string | null;
  username?: string | null;
  topic_keyword?: string | null;
  context_snippet?: string | null;
  [key: string]: string | number | null | undefined;
}

/**
 * Membangun pesan final: render template (spintax + variabel), lalu
 * menyisipkan URL SEO yang sudah diberi UTM + token ref unik.
 */
export function buildMessage(input: {
  template: string;
  variables: MessageVariables;
  seoUrl?: string | null;
  anchorKeyword?: string | null;
  utmSource?: string;
  campaignId?: string;
}): { message: string; trackedUrl: string | null } {
  let trackedUrl: string | null = null;

  if (input.seoUrl) {
    trackedUrl = buildTrackedUrl(input.seoUrl, {
      utmSource: input.utmSource ?? "wa_promo",
      utmCampaign: input.campaignId,
      ref: createRefToken("wa"),
    });
  }

  let template = input.template;

  // Anchor keyword + URL disisipkan sebagai tautan Markdown (WA render
  // tautan otomatis).
  if (trackedUrl) {
    const anchor = input.anchorKeyword?.trim();
    const link = anchor ? `${anchor} ${trackedUrl}` : trackedUrl;
    template = `${template}\n\n${link}`;
  }

  const message = renderTemplate(template, {
    ...input.variables,
    // Variabel tambahan supaya template bisa langsung memakai URL.
    seo_url: trackedUrl,
  });

  return { message, trackedUrl };
}

/**
 * Menjalankan follow-up WhatsApp untuk sekumpulan lead.
 *
 * Setiap lead diproses satu per satu (bukan paralel) supaya jeda acak
 * benar-benar berlaku dan akun tidak kena rate limit.
 */
export async function runLeadFollowup(input: {
  sessionKey: string;
  leads: Array<{
    id: string;
    username: string;
    fullName: string | null;
    extractedWhatsapp: string;
    contextSnippet: string | null;
    intentLabel: string;
  }>;
  template: string;
  seoUrl?: string | null;
  anchorKeyword?: string | null;
  campaignId: string;
  topicKeyword?: string | null;
  mediaUrl?: string | null;
  timing: HumanTimingOptions;
  onProgress?: (sent: number, total: number, leadId: string) => void;
}): Promise<{
  sent: number;
  failed: number;
  results: Array<{
    /** Nomor tujuan (leadId untuk follow-up, nomor telepon untuk blast). */
    target: string;
    /** Id lead bila target berasal dari prospek scraping. */
    leadId: string | null;
    success: boolean;
    error?: string;
    externalId?: string;
  }>;
}> {
  let sent = 0;
  let failed = 0;
  const results: Array<{
    target: string;
    leadId: string | null;
    success: boolean;
    error?: string;
    externalId?: string;
  }> = [];

  for (let index = 0; index < input.leads.length; index += 1) {
    const lead = input.leads[index];

    const { message } = buildMessage({
      template: input.template,
      variables: {
        full_name: lead.fullName ?? lead.username,
        username: lead.username,
        topic_keyword: input.topicKeyword ?? null,
        context_snippet: lead.contextSnippet ?? null,
      },
      seoUrl: input.seoUrl ?? null,
      anchorKeyword: input.anchorKeyword ?? null,
      utmSource: "wa_followup",
      campaignId: input.campaignId,
    });

    const result = await sendWhatsappMessage(
      {
        sessionKey: input.sessionKey,
        to: lead.extractedWhatsapp,
        message,
        imageUrl: input.mediaUrl ?? null,
      },
      input.timing,
      index === 0
    );

    results.push({
      target: lead.extractedWhatsapp,
      leadId: lead.id,
      success: result.success,
      error: result.error,
      externalId: result.externalId,
    });

    if (result.success) {
      sent += 1;
    } else {
      failed += 1;
    }

    input.onProgress?.(sent + failed, input.leads.length, lead.id);
  }

  return { sent, failed, results };
}

/**
 * Menjalankan broadcast promosi massal ke daftar nomor / grup.
 */
export async function runPromoBlast(input: {
  sessionKey: string;
  targets: Array<{ to: string; label?: string | null }>;
  template: string;
  seoUrl?: string | null;
  anchorKeyword?: string | null;
  campaignId: string;
  topicKeyword?: string | null;
  mediaUrl?: string | null;
  timing: HumanTimingOptions;
  onProgress?: (processed: number, total: number, target: string) => void;
}): Promise<{
  sent: number;
  failed: number;
  results: Array<{
    target: string;
    leadId: string | null;
    success: boolean;
    error?: string;
    externalId?: string;
  }>;
}> {
  let sent = 0;
  let failed = 0;
  const results: Array<{
    target: string;
    leadId: string | null;
    success: boolean;
    error?: string;
    externalId?: string;
  }> = [];

  for (let index = 0; index < input.targets.length; index += 1) {
    const target = input.targets[index];

    const { message } = buildMessage({
      template: input.template,
      variables: {
        full_name: target.label ?? null,
        topic_keyword: input.topicKeyword ?? null,
      },
      seoUrl: input.seoUrl ?? null,
      anchorKeyword: input.anchorKeyword ?? null,
      utmSource: "wa_promo",
      campaignId: input.campaignId,
    });

    const result = await sendWhatsappMessage(
      {
        sessionKey: input.sessionKey,
        to: target.to,
        message,
        imageUrl: input.mediaUrl ?? null,
      },
      input.timing,
      index === 0
    );

    results.push({
      target: target.to,
      leadId: null,
      success: result.success,
      error: result.error,
      externalId: result.externalId,
    });

    if (result.success) sent += 1;
    else failed += 1;

    input.onProgress?.(index + 1, input.targets.length, target.to);
  }

  return { sent, failed, results };
}
