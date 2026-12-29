// Hanya impor TIPE — `next/server` tidak boleh ikut terbundel ke browser
// karena `adminAuth.ts` juga dipakai komponen client.
import type { NextResponse } from "next/server";
import { fetchWithTimeout, isHttpRequestError, readJsonSafely } from "@/lib/http";
import { SERVER_API_URL } from "@/lib/serverApiBase";

// Panggilan dari sisi SERVER memakai basis URL internal (127.0.0.1:5000),
// bukan NEXT_PUBLIC_API_URL. Kalau yang dipakai origin preview, request
// `POST /api/auth/refresh` akan kembali ke Route Handler Next.js yang sama
// → rekursi tak berujung. Lihat `lib/serverApiBase.ts`.
const API_URL = SERVER_API_URL;

export const ACCESS_COOKIE = "admin_access";
export const REFRESH_COOKIE = "sanata_refresh";

/** Durasi cookie access token (menyamakan masa berlaku access token backend). */
export const ACCESS_COOKIE_MAX_AGE = 15 * 60;

/** Durasi cookie refresh token (7 hari). */
export const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

/**
 * Header internal penanda bahwa Proxy baru saja menyegarkan sesi pada
 * request yang sedang diproses.
 *
 * Gunanya: mencegah rotasi refresh token kedua. Kalau Proxy sudah
 * menyegarkan sesi, cookie yang dibaca Server Component sudah berisi token
 * BARU. Bila Server Component melakukan rotasi lagi, refresh token milik
 * browser ikut dicabut dan sesi akan mati pada request berikutnya.
 */
export const SESSION_REFRESHED_HEADER = "x-sanata-session-refreshed";

/**
 * Pasang cookie sesi admin pada sebuah respons.
 *
 * Cookie access sengaja `httpOnly: false` agar request dari komponen client
 * bisa membacanya dan mengirimnya sebagai header Authorization. Cookie
 * refresh tetap `httpOnly: true` supaya tidak bisa dibaca JavaScript.
 *
 * Helper ini TIDAK memakai `import "server-only"` supaya bisa dipakai oleh
 * Route Handler (`src/app/api/auth/refresh/route.ts`) dan Proxy
 * (`src/proxy.ts`) sekaligus — keduanya adalah konteks yang sah untuk
 * menulis cookie pada respons.
 */
export function writeSessionCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken?: string | null
): void {
  res.cookies.set(ACCESS_COOKIE, accessToken, {
    httpOnly: false,
    sameSite: "lax",
    maxAge: ACCESS_COOKIE_MAX_AGE,
    path: "/",
  });

  if (refreshToken) {
    res.cookies.set(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: REFRESH_COOKIE_MAX_AGE,
      path: "/",
    });
  }
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "EDITOR" | "USER";
  avatarUrl: string | null;
  twoFactorEnabled: boolean;
}

export interface LoginErrorDetails {
  requiresTwoFactor?: boolean;
  [key: string]: unknown;
}

export type LoginWithExpressResult =
  | {
      ok: true;
      accessToken: string;
      refreshToken: string | null;
      user: AdminUser;
    }
  | {
      ok: false;
      status: number;
      message: string;
      errors?: LoginErrorDetails;
    };

interface DecodedAccessToken {
  sub: string;
  role: string;
  name: string;
  exp: number;
  iat: number;
}

export function decodeAccessToken(token: string): DecodedAccessToken | null {
  try {
    const payload = token.split(".")[1];
    const json = Buffer.from(payload, "base64url").toString("utf-8");
    return JSON.parse(json) as DecodedAccessToken;
  } catch {
    return null;
  }
}

export function isAccessTokenValid(token: string | undefined, skewSeconds = 10): boolean {
  if (!token) return false;
  const decoded = decodeAccessToken(token);
  if (!decoded) return false;
  return decoded.exp * 1000 > Date.now() + skewSeconds * 1000;
}

/**
 * Ambil access token admin dari cookie (client-side).
 *
 * Cookie `admin_access` sengaja dibuat `httpOnly: false` saat login agar
 * request dari komponen client bisa memakai header Authorization. Fungsi ini
 * dipakai untuk request non-JSON (mis. unduh file) yang tidak bisa lewat
 * `adminFetch`.
 */
export function getAccessToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
  return match ? match[1] : null;
}

/**
 * Extract cookie value from set-cookie header(s)
 * Handles both single and multiple set-cookie headers
 */
function extractCookieValue(setCookieHeader: string | string[] | null, name: string): string | null {
  if (!setCookieHeader) return null;

  // Handle array of cookies (getAll)
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];

  for (const header of headers) {
    // Match cookie name followed by = and value up to ; or end
    const regex = new RegExp(`${name}=([^;]+)`);
    const match = header.match(regex);
    if (match) {
      return match[1];
    }
  }
  return null;
}

export async function loginWithExpress(email: string, password: string, totpCode?: string): Promise<LoginWithExpressResult> {
  try {
    const res = await fetchWithTimeout(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, totpCode }),
    });

    const json = await readJsonSafely<{ message?: string; errors?: LoginErrorDetails; data?: { accessToken: string; user: AdminUser } }>(res);

    if (!res.ok) {
      return {
        ok: false as const,
        status: res.status,
        message: json?.message ?? "Login gagal. Silakan coba lagi.",
        errors: json?.errors,
      };
    }

    if (!json?.data?.accessToken || !json?.data?.user) {
      return {
        ok: false as const,
        status: 502,
        message: "Respons login dari backend tidak valid.",
        errors: undefined,
      };
    }

    // Get all set-cookie headers
    const setCookieHeaders = res.headers.getSetCookie?.() ?? [];
    const setCookieHeader = setCookieHeaders.length > 0 ? setCookieHeaders.join('; ') : res.headers.get?.("set-cookie") ?? "";

    console.log("[loginWithExpress] Set-Cookie headers:", setCookieHeaders);
    console.log("[loginWithExpress] Set-Cookie header:", setCookieHeader);

    const refreshToken = extractCookieValue(setCookieHeaders.length > 0 ? setCookieHeaders : setCookieHeader, "sanata_refresh");
    console.log("[loginWithExpress] Extracted refresh token:", refreshToken ? refreshToken.substring(0, 20) + "..." : "NULL");

    return {
      ok: true as const,
      accessToken: json.data.accessToken,
      refreshToken,
      user: json.data.user,
    };
  } catch (error) {
    return {
      ok: false as const,
      status: 503,
      message: isHttpRequestError(error)
        ? "Backend tidak dapat dijangkau. Pastikan server backend berjalan lalu coba lagi."
        : "Terjadi gangguan saat menghubungi server. Silakan coba lagi.",
      errors: undefined,
    };
  }
}

/**
 * Segarkan sesi admin di sisi server.
 *
 * Opsi `rotate` menentukan apakah backend mencabut refresh token lama:
 * - `true` (default) — rotasi. Dipakai jalur yang hasilnya langsung ditulis
 *   ke cookie browser (Proxy dan Route Handler), sehingga token lama memang
 *   tak berlaku lagi di browser.
 * - `false` — non-rotasi. Dipakai jalur Server Component: hasil refresh di
 *   sana tak pernah sampai ke browser, jadi mencabut token lama akan
 *   mematikan sesi pada request berikutnya.
 */
export async function refreshWithExpress(
  refreshToken: string,
  options: { rotate?: boolean } = {}
) {
  const rotate = options.rotate !== false;

  console.log("[refreshWithExpress] Starting refresh...");
  console.log("[refreshWithExpress] Refresh token length:", refreshToken.length);
  console.log("[refreshWithExpress] Rotate:", rotate);

  try {
    // Try with Cookie header first (for server-side)
    let res = await fetchWithTimeout(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `sanata_refresh=${refreshToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refreshToken, rotate }),
    });

    console.log("[refreshWithExpress] Cookie attempt status:", res.status);

    // If cookie didn't work, try with body (for client-side)
    if (!res.ok) {
      console.log("[refreshWithExpress] Cookie failed, trying body...");
      res = await fetchWithTimeout(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refreshToken, rotate }),
      });
      console.log("[refreshWithExpress] Body attempt status:", res.status);
    }

    console.log("[refreshWithExpress] Final response status:", res.status);
    console.log("[refreshWithExpress] Response ok:", res.ok);

    if (!res.ok) {
      console.log("[refreshWithExpress] Response not ok");
      return { ok: false as const };
    }

    const json = await readJsonSafely<{
      success?: boolean;
      data?: { accessToken: string; refreshToken?: string; user: AdminUser };
    }>(res);
    console.log("[refreshWithExpress] JSON response:", json);

    if (!json) {
      console.log("[refreshWithExpress] JSON is null");
      return { ok: false as const };
    }

    if (!json.success || !json.data?.accessToken || !json.data?.user) {
      console.log("[refreshWithExpress] Missing data in response");
      return { ok: false as const };
    }

    // Get all set-cookie headers
    const setCookieHeaders = res.headers.getSetCookie?.() ?? [];
    const setCookieHeader = setCookieHeaders.length > 0 ? setCookieHeaders.join('; ') : res.headers.get?.("set-cookie") ?? "";

    console.log("[refreshWithExpress] Set-Cookie headers:", setCookieHeaders);

    const newRefreshToken = extractCookieValue(setCookieHeaders.length > 0 ? setCookieHeaders : setCookieHeader, "sanata_refresh");

    console.log("[refreshWithExpress] SUCCESS! New access token:", json.data.accessToken.substring(0, 30) + "...");

    // Pada mode non-rotasi, refresh token milik pemanggil tetap berlaku dan
    // token baru dari backend tak pernah disimpan di database — jadi tak boleh
    // dikembalikan sebagai pengganti, agar tak ada yang memakainya nanti.
    const tokenHasil = rotate
      ? (json.data.refreshToken ?? newRefreshToken ?? refreshToken)
      : refreshToken;

    return {
      ok: true as const,
      accessToken: json.data.accessToken,
      // Prioritas sumber refresh token: body backend (Task 1 mengirimnya)
      // -> header Set-Cookie (fallback) -> token lama (fallback terakhir).
      refreshToken: tokenHasil,
      user: json.data.user,
    };
  } catch (err) {
    console.log("[refreshWithExpress] CATCH ERROR:", err);
    return { ok: false as const };
  }
}

/**
 * Refresh access token admin dari sisi browser.
 *
 * Cookie refresh (`sanata_refresh`) bersifat httpOnly sehingga tidak bisa
 * dibaca JavaScript — tapi BISA dikirim bersama request. Refresh dilakukan
 * lewat Route Handler frontend (`POST /api/auth/refresh`) supaya rotasi
 * cookie ikut terjadi: hanya Route Handler yang boleh menulis cookie httpOnly
 * untuk permintaan browser.
 *
 * Dipakai oleh koneksi Socket.IO admin: saat handshake ditolak karena token
 * kedaluwarsa, admin perlu access token baru agar koneksi bisa hidup lagi.
 * Tanpa ini, `reconnectionAttempts: Infinity` membuat admin terjebak dalam
 * loop handshake gagal dan badge "Realtime terputus" tampil permanen.
 *
 * @returns Access token baru, atau `null` bila refresh gagal.
 */
export async function refreshAdminAccessToken(): Promise<string | null> {
  try {
    const res = await fetchWithTimeout("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (!res.ok) return null;

    const json = await readJsonSafely<{
      success?: boolean;
      data?: { accessToken?: string };
    }>(res);

    const fresh = json?.data?.accessToken;
    if (!json?.success || !fresh) return null;

    // Cookie access dibuat httpOnly:false supaya bisa dibaca client.
    // Perbarui di browser agar request berikutnya memakai token baru.
    document.cookie = `${ACCESS_COOKIE}=${fresh}; path=/; max-age=${ACCESS_COOKIE_MAX_AGE}; SameSite=Lax`;

    return fresh;
  } catch {
    return null;
  }
}

export async function logoutFromExpress(refreshToken: string) {
  await fetchWithTimeout(`${API_URL}/auth/logout`, {
    method: "POST",
    headers: { Cookie: `sanata_refresh=${refreshToken}` },
  }).catch(() => {});
}
