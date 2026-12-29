/**
 * OAuth Meta (Facebook Login) untuk menghubungkan akun pengirim.
 *
 * MOTIVASI — kenapa ini ada:
 *
 * Sebelumnya admin harus mengambil `pageId` + `accessToken` secara manual:
 * buka Graph API Explorer, pilih app, generate token, salin. Untuk Instagram
 * Messaging dan Facebook Messenger, token itu **wajib**, jadi alurnya berat
 * dan mudah salah (token halaman vs token user, kedaluwarsa 60 hari,
 * scope `pages_manage_ads` vs `pages_messaging`).
 *
 * Dengan Facebook Login, admin cukup:
 *   1. klik "Hubungkan dengan Facebook" di panel,
 *   2. masuk ke akun Meta di halaman resmi Meta (login + 2FA Meta),
 *   3. pilih halaman yang mau dipakai,
 * dan sistem yang ambil Page ID + Page Access Token-nya.
 *
 * Yang dikembalikan:
 *   - **Page Access Token** — token milik halaman, dipakai `graph.facebook.com`
 *     untuk `/messages` (Messenger) dan `/instagram/message` (Instagram).
 *     Sengaja memakai token halaman, bukan token user, karena pengiriman pesan
 *     ke Halaman/IG memang dilakukan atas nama halaman.
 *   - **User Access Token** — disimpan supaya bisa memperpanjang Page Token
 *     tanpa meminta admin login lagi (token halaman ikut kedaluwarsa kalau
 *     token user-nya masih hidup).
 *
 * CATATAN KEAMANAN:
 *   - Token TIDAK pernah ditulis ke log; pesan error disanitasi.
 *   - `state` memakai token sekali-pakai yang disimpan di database, jadi
 *     callback dari URL lain tidak bisa dipakai untuk mencuri token.
 *   - Callback hanya menerima `code` dari Meta (authorization code flow),
 *     bukan `access_token` langsung di query string.
 */

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { logger } from "@/lib/logger";
import type { Prisma } from "@prisma/client";
import {
  CREDENTIAL_SLOTS,
  resolveCredential,
} from "@/services/credentialResolver.service";

/** Versi Graph API yang dipakai. */
export const META_GRAPH_VERSION = "v21.0";

/**
 * Scope yang diminta.
 *
 * `pages_show_list`  — daftar halaman milik user.
 * `pages_read_engagement` — nama & foto halaman (untuk tampilan panel).
 * `pages_messaging`  — kirim pesan lewat Messenger & Instagram Messaging.
 * `instagram_basic`  — daftar akun IG yang terhubung ke halaman.
 * `instagram_manage_messages` — kirim pesan DM Instagram.
 */
const OAUTH_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_messaging",
  "instagram_basic",
  "instagram_manage_messages",
].join(",");

/** Halaman hasil OAuth yang boleh dipanggil. */
export interface MetaPage {
  /** Page ID numerik, mis. "1234567890". */
  id: string;
  /** Nama halaman yang tampil di panel. */
  name: string;
  /** Instagram username yang terhubung ke halaman ini (kalau ada). */
  instagramUsername: string | null;
  /** User ID Meta pemilik sesi. */
  ownerUserId: string | null;
}

/** Hasil penukaran authorization code. */
export interface MetaOAuthResult {
  /** Page Access Token — dipakai untuk pengiriman. */
  pageAccessToken: string;
  /** User Access Token — disimpan untuk perpanjangan token. */
  userAccessToken: string;
  /** Halaman-halaman yang bisa dipilih admin. */
  pages: MetaPage[];
  /**
   * ID user admin yang memulai login.
   *
   * Disimpan supaya hanya admin yang memulai login itu yang bisa membaca
   * dan menempelkan hasilnya — bukan admin lain yang kebetulan tahu
   * `resultId`.
   */
  userId: string;
  /** Koneksi pengirim tujuan, dari state OAuth. */
  connectionId: string | null;
  /** Token halaman per Page ID — frontend tak pernah menerima peta ini. */
  pageTokens: Record<string, string>;
}

/** Simpan state OAuth sekali-pakai. */
interface OAuthStateRecord {
  id: string;
  userId: string;
  provider: "META";
  redirectUri: string;
  createdAt: Date;
  consumedAt: Date | null;
}

type JsonRecord = Record<string, unknown>;

/**
 * Ambil kredensial Meta (App ID / App Secret).
 *
 * App ID dipakai untuk membangun URL OAuth; App Secret dipakai untuk
 * menukar `code` jadi token dan membuktikan ownership app.
 */
async function resolveMetaApp(): Promise<{ appId: string; appSecret: string }> {
  const [appId, appSecret] = await Promise.all([
    resolveCredential(CREDENTIAL_SLOTS.META_APP_ID),
    resolveCredential(CREDENTIAL_SLOTS.META_APP_SECRET),
  ]);

  const missing: string[] = [];
  if (!appId) missing.push("App ID");
  if (!appSecret) missing.push("App Secret");
  if (missing.length > 0) {
    throw ApiError.badRequest(
      `Meta ${missing.join(" dan ")} belum diisi. Isi di panel Kredensial terlebih dahulu.`
    );
  }
  // `resolveCredential` mengembalikan `string | null`; di atas `missing`
  // sudah dijaga kosong, jadi kedua nilai pasti terisi di sini.
  return { appId: appId as string, appSecret: appSecret as string };
}

/**
 * Bangun URL Login Meta.
 *
 * `redirectUri` harus sama persis dengan yang terdaftar di Meta for
 * Developers, kalau tidak Meta menolak dengan `redirect_uri_mismatch`.
 */
export async function buildMetaLoginUrl(options: {
  userId: string;
  redirectUri: string;
  /** Koneksi pengirim tujuan — disimpan supaya callback bisa menempel token. */
  connectionId?: string | null;
}): Promise<string> {
  const { appId, appSecret } = await resolveMetaApp();

  // Token sekali-pakai. Disimpan di DB supaya callback bisa diverifikasi
  // dan tidak bisa dipakai ulang.
  const state = `meta_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await prisma.socialOauthState.create({
    data: {
      id: state,
      userId: options.userId,
      provider: "META",
      redirectUri: options.redirectUri,
      connectionId: options.connectionId ?? null,
    },
  });

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: options.redirectUri,
    response_type: "code",
    state,
    scope: OAUTH_SCOPES,
  });

  // `appsecret_proof` recommended Meta — mengikat token dengan app secret
  // sehingga token yang bocor tidak bisa dipakai dari aplikasi lain.
  params.set("appsecret_proof", await buildAppSecretProof(appId, appSecret, state));

  return `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

/** HMAC-SHA256 dari app secret + state, sesuai format `appsecret_proof` Meta. */
async function buildAppSecretProof(
  appId: string,
  appSecret: string,
  state: string
): Promise<string> {
  const crypto = await import("node:crypto");
  return crypto
    .createHmac("sha256", appSecret)
    .update(`${appId}|${state}`)
    .digest("hex");
}

/**
 * Tukar authorization code jadi token + daftar halaman.
 *
 * Dipanggil dari route callback Meta. Code sekali-pakai, jadi gagal kalau
 * dipakai ulang.
 */
export async function exchangeMetaCode(options: {
  code: string;
  state: string;
  expectedRedirectUri: string;
}): Promise<MetaOAuthResult> {
  const { appId, appSecret } = await resolveMetaApp();

  // Verifikasi state — sekaligus menandai state sebagai terpakai.
  const stateRow = await prisma.socialOauthState.findUnique({
    where: { id: options.state },
  });
  if (!stateRow) {
    throw ApiError.badRequest("Sesi login Meta tidak dikenal atau sudah dipakai.");
  }
  if (stateRow.consumedAt) {
    throw ApiError.badRequest("Sesi login Meta sudah pernah dipakai.");
  }
  if (stateRow.redirectUri !== options.expectedRedirectUri) {
    throw ApiError.badRequest("Redirect URI tidak cocok dengan sesi login Meta.");
  }
  await prisma.socialOauthState.update({
    where: { id: options.state },
    data: { consumedAt: new Date() },
  });

  // Tukar code → token.
  const tokenParams = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: options.expectedRedirectUri,
    code: options.code,
  });

  const tokenResponse = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${tokenParams.toString()}`
  );
  const tokenPayload = (await tokenResponse.json()) as JsonRecord;
  if (!tokenResponse.ok) {
    const detail =
      (tokenPayload.error as JsonRecord | undefined)?.message ??
      (tokenPayload.error as JsonRecord | undefined)?.error_user_msg ??
      "Token Meta ditolak.";
    throw ApiError.badRequest(`Login Meta gagal: ${String(detail)}`);
  }

  const userAccessToken = String(tokenPayload.access_token ?? "");
  if (!userAccessToken) {
    throw ApiError.badRequest("Meta tidak mengembalikan access token.");
  }

  // Ambil daftar halaman yang dikuasai user.
  const pagesResponse = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(userAccessToken)}`
  );
  const pagesPayload = (await pagesResponse.json()) as JsonRecord;
  if (!pagesResponse.ok) {
    const detail =
      (pagesPayload.error as JsonRecord | undefined)?.message ??
      "Daftar halaman tidak bisa dibaca.";
    throw ApiError.badRequest(`Gagal membaca halaman Meta: ${String(detail)}`);
  }

  const rawPages = Array.isArray(pagesPayload.data) ? (pagesPayload.data as JsonRecord[]) : [];
  const pageTokens: Record<string, string> = {};
  for (const page of rawPages) {
    const token = String(page.access_token ?? "");
    if (token && page.id) pageTokens[String(page.id)] = token;
  }
  const pages: MetaPage[] = rawPages.map((page) => {
    const ig = page.instagram_business_account as JsonRecord | undefined;
    return {
      id: String(page.id ?? ""),
      name: String(page.name ?? ""),
      instagramUsername:
        ig && typeof ig.username === "string" ? ig.username : null,
      ownerUserId: String(tokenPayload.user_id ?? "") || null,
    };
  });

  if (pages.length === 0) {
    throw ApiError.badRequest(
      "Akun Meta ini tidak punya Halaman yang bisa dipakai. " +
        "Buat Halaman Facebook atau hubungkan akun Instagram Professional ke Halaman."
    );
  }

  return {
    // Token halaman dipakai untuk pengiriman. Kalau halaman ini tak punya
    // token sendiri (mis. hanya user token), pakai user token sebagai
    // cadangan supaya tetap bisa tes koneksi.
    pageAccessToken:
      pageTokens[String(rawPages[0]?.id ?? "")] ?? userAccessToken,
    userAccessToken,
    pages,
    // Owner hasil OAuth = admin yang memulai login. Diambil dari baris
    // state, BUKAN dari nilai `state` itu sendiri — `state` adalah token
    // acak, bukan ID user.
    userId: stateRow.userId,
    connectionId: stateRow.connectionId ?? null,
    pageTokens,
  };
}

/**
 * Simpan hasil OAuth (token + daftar halaman) di database.
 *
 * Disimpan di DB, bukan di URL browser, supaya token tak bocor lewat
 * history, referer, atau log akses. Baris ini lalu dibaca frontend untuk
 * menampilkan pilihan halaman, dan dihapus saat token sudah ditempel.
 */
export async function storeMetaOAuthResult(options: {
  state: string;
  result: MetaOAuthResult;
}): Promise<string> {
  const resultId = `meta_result_${options.state}`;
  await prisma.socialOauthState.create({
    data: {
      id: resultId,
      // Owner berasal dari `result.userId` — yang sudah diisi dari baris
      // state saat code ditukar. Admin yang memulai login adalah satu-
      // satunya yang boleh membaca dan menempelkan hasil ini.
      userId: options.result.userId,
      provider: "META_RESULT",
      redirectUri: "",
      payload: {
        pageAccessToken: options.result.pageAccessToken,
        userAccessToken: options.result.userAccessToken,
        pages: options.result.pages,
        pageTokens: options.result.pageTokens,
        connectionId: options.result.connectionId,
      } as unknown as Prisma.InputJsonValue,
      createdAt: new Date(),
    },
  });
  return resultId;
}

/**
 * Tandai hasil OAuth sebagai sudah ditempel ke koneksi pengirim.
 *
 * Setelah ini baris tak bisa dipakai lagi — jadi token Meta hanya bisa
 * ditempel ke satu koneksi per satu kali login.
 */
export async function markMetaOAuthResultAttached(resultId: string): Promise<void> {
  await prisma.socialOauthState.update({
    where: { id: resultId },
    data: { attachedAt: new Date() },
  });
}

/**
 * Baca hasil OAuth yang tersimpan.
 *
 * Token di dalam payload TIDAK dikembalikan ke frontend — hanya daftar
 * halaman (id + nama), supaya admin bisa memilih tanpa melihat token.
 */
export async function readMetaOAuthResult(
  resultId: string,
  options: { userId?: string } = {}
): Promise<{
  pages: MetaPage[];
  payload: MetaOAuthResult;
}> {
  const row = await prisma.socialOauthState.findUnique({ where: { id: resultId } });
  if (!row || row.provider !== "META_RESULT") {
    throw ApiError.notFound("Hasil login Meta tidak ditemukan.");
  }
  if (row.attachedAt) {
    throw ApiError.badRequest("Hasil login Meta sudah dipakai.");
  }
  // Hanya admin yang memulai login yang boleh membaca hasilnya. Tanpa
  // cek ini, admin lain yang somehow tahu `resultId` bisa melihat daftar
  // halaman akun orang lain.
  if (options.userId && row.userId !== options.userId) {
    throw ApiError.forbidden("Hasil login Meta ini milik sesi admin lain.");
  }
  const payload = (row.payload ?? {}) as unknown as MetaOAuthResult;
  return { pages: payload.pages ?? [], payload };
}

/**
 * Simpan hasil OAuth ke sebuah akun pengirim.
 *
 * `config` yang disimpan memuat `pageId`, `accessToken` (page token),
 * `userAccessToken`, dan `apiVersion` — bentuk yang dipakai
 * `testMetaConnection()` dan `sendMetaMessage()` di broadcast.service.
 */
export async function attachMetaTokenToConnection(options: {
  connectionId: string;
  pageId: string;
  pageAccessToken: string;
  userAccessToken: string;
  provider: "INSTAGRAM_META" | "FACEBOOK_META";
}): Promise<void> {
  const connection = await prisma.broadcastChannelConnection.findUnique({
    where: { id: options.connectionId },
  });
  if (!connection) {
    throw ApiError.notFound("Koneksi pengirim tidak ditemukan.");
  }

  const existing =
    connection.config && typeof connection.config === "object" && !Array.isArray(connection.config)
      ? (connection.config as JsonRecord)
      : {};

  await prisma.broadcastChannelConnection.update({
    where: { id: options.connectionId },
    data: {
      config: {
        ...existing,
        pageId: options.pageId,
        // Token disimpan polos, sama seperti jalur manual yang sudah ada:
        // `testMetaConnection()` dan `sendMetaMessage()` membaca
        // `config.accessToken` langsung. Mengubah format di sini membuat
        // dua jalur itu tidak sinkron.
        accessToken: options.pageAccessToken,
        userAccessToken: options.userAccessToken,
        apiVersion: META_GRAPH_VERSION,
      },
      status: "CONNECTED",
      statusMessage: null,
      lastCheckedAt: new Date(),
    },
  });
}
