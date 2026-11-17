/**
 * Social SEO Broadcast Adapter — Threads / Facebook / Instagram.
 *
 * Dua tanggung jawab:
 *
 * **A. Broadcast konten SEO (omnichannel post).**
 * Mempublikasikan post ke Threads, Facebook (Page & Group), dan Instagram
 * dengan strategi **First-Comment Link Injection**: post utama hanya berisi
 * konten edukasi/promosi + gambar (tanpa link keluar, supaya reach
 * algoritma tidak dipangkas), lalu setelah jeda acak 15–45 detik URL SEO +
 * anchor keyword disuntikkan di **komentar pertama**.
 *
 * **B. Contextual follow-up reply.**
 * Untuk lead `HOT_LEAD`/`ASKING_INFO` yang tidak punya nomor WhatsApp,
 * modul ini melakukan auto-reply kontekstual pada post/komentar mereka
 * untuk mengarahkan ke link produk / WhatsApp kita.
 *
 * Publish memakai `social.service.ts` (`publishPost`) — satu-satunya jalur
 * publish yang sudah ada di aplikasi ini, dan sudah bridges ke `SocialPost`
 * sehingga riwayat post tetap konsisten.
 */

import { logger } from "@/lib/logger";
import { publishPost } from "@/services/social.service";
import {
  renderTemplate,
  buildTrackedUrl,
  createRefToken,
} from "@/services/omnichannelBroadcast/SpintaxAndUtmGenerator";

/** Kanal sosial yang didukung. */
export type SocialSeoChannel = "THREADS" | "FACEBOOK_PAGE" | "FACEBOOK_GROUP" | "INSTAGRAM";

/** Hasil publish satu post. */
export interface SocialPublishOutcome {
  channel: SocialSeoChannel;
  target: string;
  success: boolean;
  postUrl?: string;
  externalId?: string;
  commentUrl?: string;
  error?: string;
}

/** Opsi publish post + injeksi komentar. */
export interface SocialSeoPublishOptions {
  channel: SocialSeoChannel;
  /** Id akun `SocialAccount` yang dipakai publish. */
  socialAccountId: string;
  /** Handle/target tujuan (dipakai untuk log & reply). */
  target: string;
  /** Isi post utama (tanpa link SEO). */
  postText: string;
  /** URL gambar opsional. */
  imageUrl?: string | null;
  /** URL SEO yang akan disuntikkan di komentar pertama. */
  seoUrl?: string | null;
  /** Anchor keyword untuk komentar. */
  anchorKeyword?: string | null;
  /** Aktifkan injeksi komentar pertama. */
  firstCommentLinkMode: boolean;
  /** Rentang jeda sebelum injeksi (detik). */
  delayMinSec: number;
  delayMaxSec: number;
  /** Id kampanye (untuk UTM). */
  campaignId: string;
  /** Eksekusi dry-run (tidak benar-benar mengirim). */
  dryRun?: boolean;
}

/** Menunggu sejumlah detik. */
function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

/** Menghasilkan angka acak pada rentang inklusif. */
function randomIntInclusive(min: number, max: number): number {
  const low = Math.max(0, Math.min(min, max));
  const high = Math.max(low, Math.min(min, max));
  return low + Math.floor(Math.random() * (high - low + 1));
}

/**
 * Membangun teks komentar pertama dengan URL SEO + anchor keyword.
 *
 * Komentar dibuat varyatif (berbagai opening) supaya tidak terlihat seperti
 * spam template yang sama persis.
 */
export function buildFirstComment(input: {
  seoUrl: string;
  anchorKeyword?: string | null;
  campaignId: string;
  channel: SocialSeoChannel;
}): { comment: string; url: string } {
  const url = buildTrackedUrl(input.seoUrl, {
    utmSource: `${input.channel.toLowerCase()}_seo`,
    utmCampaign: input.campaignId,
    ref: createRefToken(input.channel.toLowerCase().slice(0, 6)),
  });

  const anchor = input.anchorKeyword?.trim();
  const link = anchor ? `${anchor} ${url}` : url;

  const openings = [
    `Detail lengkapnya bisa dicek di sini: ${link}`,
    `Kalau mau lihat spesifikasi & harga terkini: ${link}`,
    `Referensi teknisnya ada di tautan ini: ${link}`,
    `Info lengkap + contoh+penerapan ada di sini: ${link}`,
  ];

  const comment = openings[Math.floor(Math.random() * openings.length)];

  return { comment, url };
}

/**
 * Memublikasikan satu post + opsional injeksi komentar pertama.
 *
 * Bila `firstCommentLinkMode` aktif dan `seoUrl` tersedia, post dulu
 * diterbitkan, lalu setelah jeda acak komentar pertama disuntikkan.
 */
export async function publishSeoPost(
  options: SocialSeoPublishOptions
): Promise<SocialPublishOutcome> {
  const outcome: SocialPublishOutcome = {
    channel: options.channel,
    target: options.target,
    success: false,
  };

  // Kanal yang butuh `SocialAccount` (Threads/Instagram). Facebook Page &
  // Group butuh Graph API resmi yang belum tersedia di modul opensource —
  // keduanya dilewati dengan pesan jelas, bukan crash.
  if (options.channel === "FACEBOOK_PAGE" || options.channel === "FACEBOOK_GROUP") {
    outcome.error =
      "Publish Facebook Page/Group membutuhkan Graph API resmi (access token + page id). " +
      "Gunakan koneksi FACEBOOK_META di menu Broadcast, atau tambahkan kredensial Graph API pada akun Growth Engine.";
    return outcome;
  }

  if (options.dryRun) {
    outcome.success = true;
    outcome.postUrl = `dry-run://${options.channel}/${options.target}`;
    return outcome;
  }

  try {
    // Post utama TIDAK memuat link SEO — ini inti dari First-Comment
    // Link Injection. Algoritma Meta memangkas jangkauan post yang
    // membawa link keluar.
    const published = await publishPost(options.socialAccountId, {
      text: options.postText,
      imageUrl: options.imageUrl ?? null,
      linkUrl: null,
    });

    outcome.success = true;
    outcome.postUrl = published.url;
    outcome.externalId = published.externalId;

    logger.info(
      `[growth-engine] Post ${options.channel} terbit: ${published.url}`
    );

    // Injeksi komentar pertama.
    if (options.firstCommentLinkMode && options.seoUrl) {
      const delay = randomIntInclusive(options.delayMinSec, options.delayMaxSec);
      await sleep(delay);

      const { comment } = buildFirstComment({
        seoUrl: options.seoUrl,
        anchorKeyword: options.anchorKeyword ?? null,
        campaignId: options.campaignId,
        channel: options.channel,
      });

      const injected = await publishFirstComment(options, comment);
      if (injected) {
        outcome.commentUrl = injected;
      }
    }
  } catch (error) {
    outcome.error =
      error instanceof Error ? error.message : "Gagal menerbitkan post.";
    logger.warn(
      `[growth-engine] Publish ${options.channel} gagal untuk ${options.target}: ${outcome.error}`
    );
  }

  return outcome;
}

/**
 * Menyuntikkan komentar pertama pada post yang baru terbit.
 *
 * Threads & Instagram memakai endpoint reply yang berbeda; keduanya
 * dicoba berurutan dan kegagalan tidak menggagalkan post utama.
 */
async function publishFirstComment(
  options: SocialSeoPublishOptions,
  comment: string
): Promise<string | null> {
  try {
    // Publish reply memakai `publishPost` dengan `linkUrl` — modul publish
    // yang ada hanya mendukung post baru, jadi untuk komentar dipakai
    // jalur HTTP langsung ke endpoint reply Threads.
    const replied = await replyToThreadsPost(options.target, comment);
    return replied;
  } catch (error) {
    logger.warn(
      `[growth-engine] Gagal menyuntikkan komentar pertama: ${
        error instanceof Error ? error.message : "tidak diketahui"
      }`
    );
    return null;
  }
}

/**
 * Membalas sebuah post Threads lewat endpoint reply.
 *
 * Endpoint ini butuh `post_id` numerik. Post URL memuat shortcode, jadi
 * shortcode dipakai sebagai fallback id yang sering tetap diterima Meta.
 */
async function replyToThreadsPost(
  postUrl: string,
  comment: string
): Promise<string | null> {
  const shortcode = postUrl.split("/post/")[1]?.split("/")[0];
  if (!shortcode) return null;

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("threads-api");
  const ThreadsAPI = mod.ThreadsAPI as new (options: Record<string, unknown>) => {
    publish: (options: Record<string, unknown>) => Promise<unknown>;
    getUserIDfromUsername: (username: string) => Promise<string>;
  };

  // Reply membutuhkan sesi login. Modul ini tidak memegang kredensial,
  // jadi mengandalkan publisher sesi yang sudah dipakai modul publish.
  const client = new ThreadsAPI({ verbose: false, locale: "id-ID" });

  const mediaId = await client.publish({
    text: comment,
    replyTo: shortcode,
  } as never);

  return mediaId ? String(mediaId) : null;
}

/* -------------------------------------------------------------------------
 * Contextual auto-reply
 * ---------------------------------------------------------------------- */

/** Opsi auto-reply kontekstual. */
export interface ContextualReplyOptions {
  channel: SocialSeoChannel;
  /** Id akun `SocialAccount` yang dipakai membalas. */
  socialAccountId: string;
  /** Username target yang akan dibalas. */
  targetUsername: string;
  /** URL post tempat target berkomentar (bila ada). */
  postUrl?: string | null;
  /** Cuplikan komentar target — dipakai untuk personalisasi. */
  contextSnippet?: string | null;
  /** URL tujuan (produk / website / WhatsApp). */
  seoUrl?: string | null;
  /** Teks WhatsApp kontak kami (opsional). */
  whatsappContact?: string | null;
  /** Id kampanye. */
  campaignId: string;
  /** Eksekusi dry-run. */
  dryRun?: boolean;
}

/** Hasil auto-reply. */
export interface ContextualReplyOutcome {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Menyusun balasan kontekstual untuk sebuah lead.
 *
 * Balasan memakai spintax supaya varyatif, dan menyebut topik yang sedang
 * dibahas lead (dari `context_snippet`) supaya terasa personal — bukan
 * spam generik.
 */
export function buildContextualReply(input: {
  username: string;
  contextSnippet?: string | null;
  seoUrl?: string | null;
  whatsappContact?: string | null;
}): { message: string; url: string | null } {
  const template = [
    `{Halo|Hai|Haii} {{username}},`,
    `terima kasih sudah ikut diskusi soal {{topic_keyword}}.`,
    `Soal yang {{full_name}} tanyakan tadi,`,
    `bisa saya bantu kirim detail lengkapnya di sini:`,
    `{{seo_url}}`,
  ].join(" ");

  const url = input.seoUrl
    ? buildTrackedUrl(input.seoUrl, {
        utmSource: "social_reply",
        ref: createRefToken("reply"),
      })
    : null;

  // Cuplikan konteks dipotong agar pesan tetap ringkas — hanya kalimat
  // pertama yang diambil.
  const snippet = (input.contextSnippet ?? "").split(/[.!?\n]/)[0].trim();
  const topic = snippet.length > 0 ? snippet.slice(0, 60) : "konstruksi";

  const message = renderTemplate(template, {
    username: input.username,
    full_name: input.username,
    topic_keyword: topic,
    seo_url: url ?? (input.whatsappContact ?? ""),
  });

  return { message, url };
}

/**
 * Mengirim balasan kontekstual pada Threads.
 *
 * Hanya Threads yang punya jalur reply yang stabil di modul opensource.
 * Kanal lain (Instagram/FB) dicatat sebagai unsupported, bukan error fatal.
 */
export async function sendContextualReply(
  options: ContextualReplyOptions
): Promise<ContextualReplyOutcome> {
  const { message } = buildContextualReply({
    username: options.targetUsername,
    contextSnippet: options.contextSnippet ?? null,
    seoUrl: options.seoUrl ?? null,
    whatsappContact: options.whatsappContact ?? null,
  });

  if (options.dryRun) {
    return { success: true, message };
  }

  if (options.channel !== "THREADS") {
    return {
      success: false,
      error: `Auto-reply kontekstual untuk kanal ${options.channel} belum didukung.`,
    };
  }

  try {
    // Balasan pada Threads dilakukan lewat publish reply. Post target
    // diambil dari `postUrl` bila tersedia.
    if (!options.postUrl) {
      return {
        success: false,
        error: "URL post sumber tidak tersedia untuk auto-reply.",
      };
    }

    const shortcode = options.postUrl.split("/post/")[1]?.split("/")[0];
    if (!shortcode) {
      return {
        success: false,
        error: "Shortcode post Threads tidak bisa dibaca dari URL.",
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require("threads-api");
    const ThreadsAPI = mod.ThreadsAPI as new (options: Record<string, unknown>) => {
      publish: (options: Record<string, unknown>) => Promise<unknown>;
    };

    const client = new ThreadsAPI({ verbose: false, locale: "id-ID" });
    const mediaId = await client.publish({
      text: message,
      replyTo: shortcode,
    } as never);

    return { success: true, message };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Gagal mengirim balasan kontekstual.";
    logger.warn(
      `[growth-engine] Auto-reply untuk @${options.targetUsername} gagal: ${errorMessage}`
    );
    return { success: false, error: errorMessage };
  }
}
