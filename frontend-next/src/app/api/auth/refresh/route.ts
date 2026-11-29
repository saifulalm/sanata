import { NextResponse } from "next/server";
import { REFRESH_COOKIE, writeSessionCookies } from "@/lib/adminAuth";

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

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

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

  let backendRes: Response;
  try {
    backendRes = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
      body: JSON.stringify(bodyRefreshToken ? { refreshToken: bodyRefreshToken } : {}),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Backend admin tidak dapat dijangkau. Coba lagi sebentar lagi." },
      { status: 503 }
    );
  }

  let payload: RefreshBackendPayload | null = null;
  try {
    payload = (await backendRes.json()) as RefreshBackendPayload;
  } catch {
    payload = null;
  }

  if (!backendRes.ok) {
    // Teruskan status yang sama (401 → 401) tanpa memasang cookie baru.
    return NextResponse.json(
      {
        success: false,
        message: payload?.message ?? "Sesi tidak dapat diperpanjang. Silakan login ulang.",
      },
      { status: backendRes.status }
    );
  }

  const accessToken = payload?.data?.accessToken;
  if (!accessToken) {
    return NextResponse.json(
      { success: false, message: "Respons backend admin tidak valid." },
      { status: 502 }
    );
  }

  // Refresh token baru hanya boleh hidup di cookie httpOnly — body respons ke
  // browser sengaja TIDAK memuat refreshToken.
  const res = NextResponse.json({ success: true, data: { accessToken } });
  writeSessionCookies(res, accessToken, payload?.data?.refreshToken ?? null);

  return res;
}
