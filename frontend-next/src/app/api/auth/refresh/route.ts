import { NextResponse } from "next/server";
import { REFRESH_COOKIE, writeSessionCookies } from "@/lib/adminAuth";
import { lookupRotation, singleFlightRotation } from "@/lib/refreshRotationCache";

/**
 * Route Handler refresh sesi admin.
 *
 * Ini adalah satu-satunya tempat di sisi server yang BOLEH menulis cookie
 * untuk permintaan browser. Server Component TIDAK boleh menulis cookie saat
 * render (dokumentasi Next 16 — cookies.md: "Setting cookies is not supported
 * during Server Component rendering"), sehingga refresh yang dipicu browser
 * harus lewat endpoint ini.
 *
 * Alur:
 * 1. Browser memanggil endpoint ini dengan `credentials: "include"`, sehingga
 *    cookie refresh `sanata_refresh` (httpOnly) ikut terkirim.
 * 2. Handler meneruskan permintaan ke backend dan meneruskan cookie refresh.
 * 3. Backend membalas access token baru + refresh token baru (rotasi).
 * 4. Handler memasang cookie baru pada responsnya sendiri:
 *    - `admin_access` httpOnly:false → bisa dibaca JavaScript client.
 *    - `sanata_refresh` httpOnly:true → refresh token tak boleh bocor ke JS.
 */

import { SERVER_API_URL } from "@/lib/serverApiBase";

// Route Handler meneruskan refresh ke BACKEND, bukan ke dirinya sendiri.
// Basis URL server (127.0.0.1:5000) dipakai supaya request tak kembali ke
// Route Handler `/api/auth/refresh` yang sama → rekursi tak berujung.
const API_URL = SERVER_API_URL;

/** Ambil nilai satu cookie dari header `Cookie` mentah. */
function readCookieFromHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawName, ...rawValue] = part.trim().split("=");
    if (rawName === name) {
      const value = rawValue.join("=").trim();
      return value.length > 0 ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

interface RefreshBackendPayload {
  success?: boolean;
  message?: string;
  data?: { accessToken?: string; refreshToken?: string };
}

export async function POST(request: Request): Promise<Response> {
  const cookieHeader = request.headers.get("cookie");
  const refreshToken = readCookieFromHeader(cookieHeader, REFRESH_COOKIE);

  // Tanpa cookie refresh tidak ada yang bisa dirotasi — paksa login ulang.
  if (!refreshToken) {
    return NextResponse.json(
      { success: false, message: "Sesi tidak ditemukan. Silakan login ulang." },
      { status: 401 }
    );
  }

  // Backend juga menerima refresh token lewat body. Kirim bila ada, tapi
  // utamakan cookie karena di sinilah token httpOnly berada.
  let bodyRefreshToken: string | undefined;
  try {
    const body = (await request.json()) as { refreshToken?: unknown } | null;
    if (body && typeof body.refreshToken === "string") bodyRefreshToken = body.refreshToken;
  } catch {
    // Body tidak ada / bukan JSON — cookie tetap cukup.
  }

  // Token ini mungkin baru saja dirotasi oleh request paralel lain (mis.
  // prefetch RSC yang berjalan bersamaan). Backend mencabut refresh token
  // lama setiap rotasi, jadi memakai token lama lagi akan menghasilkan 401
  // dan memutus sesi. Cache rotasi memberi penerusnya tanpa perlu memanggil
  // backend — hasilnya identik dengan rotasi yang baru saja terjadi.
  const cached = await lookupRotation(refreshToken);
  if (cached) {
    const res = NextResponse.json({ success: true, data: { accessToken: cached.accessToken } });
    writeSessionCookies(res, cached.accessToken, cached.refreshToken);
    return res;
  }

  // Rotasi lewat backend memakai single-flight: kalau beberapa request
  // paralel membawa token yang sama, hanya satu yang mengabler backend.
  // Request lainnya menunggu hasil yang sama — tak ada rotasi ganda yang
  // saling mencabut token.
  const rotated = await singleFlightRotation(refreshToken, async () => {
    try {
      const backendRes = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: JSON.stringify(bodyRefreshToken ? { refreshToken: bodyRefreshToken } : {}),
        cache: "no-store",
      });

      if (!backendRes.ok) return null;

      const payload = (await backendRes.json().catch(() => null)) as RefreshBackendPayload | null;
      const accessToken = payload?.data?.accessToken;
      const newRefreshToken = payload?.data?.refreshToken ?? null;
      if (!payload?.success || !accessToken || !newRefreshToken) return null;

      return { accessToken, refreshToken: newRefreshToken };
    } catch {
      return null;
    }
  });

  if (!rotated) {
    // Refresh gagal — teruskan status yang sama dari backend bila bisa,
    // tanpa memasang cookie baru.
    return NextResponse.json(
      { success: false, message: "Sesi tidak dapat diperpanjang. Silakan login ulang." },
      { status: 401 }
    );
  }

  // Refresh token baru hanya boleh hidup di cookie httpOnly — body respons ke
  // browser sengaja TIDAK memuat refreshToken.
  const res = NextResponse.json({ success: true, data: { accessToken: rotated.accessToken } });
  writeSessionCookies(res, rotated.accessToken, rotated.refreshToken);

  return res;
}
