import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  SESSION_REFRESHED_HEADER,
  decodeAccessToken,
  writeSessionCookies,
} from "@/lib/adminAuth";
import { lookupRotation, singleFlightRotation } from "@/lib/refreshRotationCache";
import { SERVER_API_URL } from "@/lib/serverApiBase";

/**
 * Proxy panel admin.
 *
 * Proxy berjalan SEBELUM render sehingga cocok untuk menyegarkan sesi: pada
 * request navigasi (RSC maupun client) access token bisa saja sudah
 * kedaluwarsa. Proxy menulis cookie pada responsnya, dan cookie yang ditulis
 * di sini benar-benar sampai ke browser.
 */

// Panggilan dari sisi SERVER memakai basis URL internal (127.0.0.1:5000), bukan
// NEXT_PUBLIC_API_URL — supaya request tak kembali ke Route Handler Next.js
// yang sama (rekursi tak berujung) dan tak bergantung pada nginx.
// Lihat `lib/serverApiBase.ts`.
const API_URL = SERVER_API_URL;

// Public routes that don't need auth
const PUBLIC_ADMIN_ROUTES = [
  "/admin/login",
];

// Seluruh panel admin di bawah /admin dilindungi. Satu entri "/admin"
// sudah mencakup semua sub-path karena pencocokan memakai startsWith.
const PROTECTED_ADMIN_ROUTES = ["/admin"];

// Cookie name - MUST match adminAuth.ts

// Client portal routes - handled client-side in layout.tsx
// DO NOT add proxy auth for /client/* routes

/**
 * Ambil nilai cookie dari request.
 */
function readCookie(request: NextRequest, name: string): string | undefined {
  return request.cookies.get(name)?.value;
}

/**
 * Cek apakah access token masih berlaku.
 *
 * Margin 60 detik dipakai supaya token yang akan segera kedaluwarsa tidak
 * dipakai untuk render panjang — dengan begitu refresh dipicu oleh proxy
 * (bukan di tengah render RSC).
 */
function isAccessTokenUsable(token: string | undefined): boolean {
  if (!token) return false;
  const decoded = decodeAccessToken(token);
  if (!decoded) return false;
  return decoded.exp * 1000 > Date.now() + 60 * 1000;
}

/**
 * Segarkan sesi lewat backend memakai cookie refresh yang ada di request.
 *
 * Backend membalas access token baru + refresh token baru (rotasi) dan
 * memasang cookie `sanata_refresh` miliknya sendiri. Set-Cookie backend
 * diabaikan karena cookie itu milik domain backend; cookie sesi untuk
 * frontend dipasang di respons proxy memakai helper bersama.
 *
 * PERHATIAN — rotasi & request paralel:
 * Backend mencabut refresh token lama setiap rotasi berhasil. Browser sering
 * mengirim beberapa request secara bersamaan (navigasi utama + prefetch RSC
 * sidebar) yang semuanya masih membawa refresh token LAMA. Tanpa penanganan
 * tambahan, hanya satu request yang berhasil merotasi; sisanya mendapat 401
 * karena tokennya sudah dicabut — dan proxy lalu menghapus cookie refresh,
 * yang membuat admin terlempar ke halaman login.
 *
 * Karena itu, refresh dilakukan dalam dua lapis:
 * 1. Cache rotasi — kalau token itu baru saja dirotasi, penerusnya dipakai
 *    langsung tanpa menyentuh backend.
 * 2. Single-flight — kalau rotasi memang harus memanggil backend, hanya satu
 *    request yang boleh melakukannya; request paralel lainnya menunggu
 *    hasil yang sama.
 *
 * @returns Token baru, atau `null` bila refresh gagal.
 */
async function refreshSession(request: NextRequest): Promise<{
  accessToken: string;
  refreshToken: string | null;
} | null> {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;

  const currentRefreshToken = readCookie(request, REFRESH_COOKIE);

  // Token ini sudah pernah dirotasi (oleh request paralel lain) → pakai
  // penerusnya. Tak perlu mengabler backend sama sekali.
  if (currentRefreshToken) {
    const cached = await lookupRotation(currentRefreshToken);
    if (cached) {
      return { accessToken: cached.accessToken, refreshToken: cached.refreshToken };
    }
  }

  // Rotasi ke backend dijalankan lewat single-flight supaya request paralel
  // tidak saling mencabut refresh token.
  const result = await singleFlightRotation(currentRefreshToken ?? "", async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookieHeader,
        },
        cache: "no-store",
      });

      if (!res.ok) return null;

      const json = (await res.json()) as {
        success?: boolean;
        data?: { accessToken?: string; refreshToken?: string };
      } | null;

      const accessToken = json?.data?.accessToken;
      if (!json?.success || !accessToken) return null;

      const refreshToken = json?.data?.refreshToken ?? null;
      if (!refreshToken) return null;

      return { accessToken, refreshToken };
    } catch {
      return null;
    }
  });

  if (!result) return null;

  return { accessToken: result.accessToken, refreshToken: result.refreshToken };
}
/**
 * Susun header `Cookie` baru dengan nilai access & refresh token terbaru.
 *
 * Cookie yang dipasang pada respons proxy hanya sampai ke browser. Agar
 * render Server Component (yang membaca cookie dari REQUEST) ikut memakai
 * token baru, header Cookie pada request ikut diperbarui — didukung Next.js
 * lewat `NextResponse.next({ request: { headers } })`.
 */
function buildForwardedCookieHeader(
  originalHeader: string | null,
  accessToken: string,
  refreshToken: string | null
): string {
  const entries: Array<[string, string]> = [];

  for (const part of (originalHeader ?? "").split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const name = trimmed.split("=")[0];
    if (name === ACCESS_COOKIE || name === REFRESH_COOKIE) continue;
    entries.push([name, trimmed.slice(name.length + 1)]);
  }

  entries.push([ACCESS_COOKIE, accessToken]);
  if (refreshToken) entries.push([REFRESH_COOKIE, refreshToken]);

  return entries.map(([name, value]) => `${name}=${value}`).join("; ");
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip client portal routes - auth handled by layout.tsx
  if (pathname.startsWith("/client")) {
    return NextResponse.next();
  }

  // Allow public admin routes
  if (PUBLIC_ADMIN_ROUTES.some((route) => pathname === route)) {
    return NextResponse.next();
  }

  // Check if it's a protected admin route
  const isProtectedAdminRoute = PROTECTED_ADMIN_ROUTES.some((route) => pathname.startsWith(route));

  if (!isProtectedAdminRoute) {
    return NextResponse.next();
  }

  // Check for admin access token - MUST use "admin_access" not "access_token"
  const accessToken = readCookie(request, ACCESS_COOKIE);

  // Access token masih valid → teruskan tanpa menyentuh backend.
  if (isAccessTokenUsable(accessToken)) {
    return NextResponse.next();
  }

  // Access token tak ada atau kedaluwarsa, tapi refresh token masih ada →
  // segarkan sesi DI SINI. Proxy berjalan sebelum render, sehingga request RSC
  // maupun navigasi client sama-sama mendapat access token yang valid.
  const refreshToken = readCookie(request, REFRESH_COOKIE);
  if (refreshToken) {
    const refreshed = await refreshSession(request);

    if (refreshed) {
      // Perbarui header Cookie pada request supaya render Server Component
      // membaca token yang baru, bukan token lama yang sudah kedaluwarsa.
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set(
        "cookie",
        buildForwardedCookieHeader(
          request.headers.get("cookie"),
          refreshed.accessToken,
          refreshed.refreshToken
        )
      );

      // Tandai request ini sebagai "sesi baru saja disegarkan" supaya
      // Server Component tidak melakukan rotasi kedua (rotasi kedua akan
      // mencabut refresh token milik browser).
      requestHeaders.set(SESSION_REFRESHED_HEADER, "1");

      const res = NextResponse.next({ request: { headers: requestHeaders } });
      writeSessionCookies(res, refreshed.accessToken, refreshed.refreshToken);
      return res;
    }

    // Refresh gagal (token dicabut/kedaluwarsa) → buang cookie refresh biar
    // browser tidak terus memakai token yang sudah tidak berlaku.
    //
    // PERHATIAN: sebelum menghapus, pastikan token ini memang sudah tak
    // berlaku. Request paralel bisa membuat proxy menganggap refresh gagal
    // padahal tokennya baru saja dirotasi oleh request lain — menghapus
    // cookie di situation itu mematikan sesi yang sebenarnya masih hidup.
    // Karena `refreshSession` sudah mengecek cache rotasi sebelum memanggil
    // backend, kegagalan di sini berarti token benar-benar tak berlaku lagi.
    const res = NextResponse.next();
    res.cookies.delete(REFRESH_COOKIE);
    return res;
  }

  // No valid token - redirect to login
  const loginUrl = new URL("/admin/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/client/:path*",
  ],
};
