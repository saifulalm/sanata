import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, REFRESH_COOKIE, SESSION_REFRESHED_HEADER, decodeAccessToken, isAccessTokenValid, refreshWithExpress } from "@/lib/adminAuth";
import { fetchWithTimeout, isHttpRequestError, readJsonSafely } from "@/lib/http";
import { SERVER_API_URL } from "@/lib/serverApiBase";

// Re-export konstanta guard role supaya kode lama yang mengimpor dari
// `@/lib/adminApi` tetap jalan. Definisi aslinya ada di file terpisah
// (`adminRoleGuards.ts`) tanpa `import "server-only"` supaya bisa diuji
// dan dipakai bersama oleh halaman server maupun client.
export { ADMIN_ROLE_GUARDS, allowedRolesForPath } from "@/lib/adminRoleGuards";

// Panggilan dari sisi SERVER memakai basis URL internal (127.0.0.1:5000), bukan
// NEXT_PUBLIC_API_URL — supaya request tak kembali ke Route Handler Next.js
// yang sama (rekursi tak berujung) dan tak bergantung pada nginx.
// Lihat `lib/serverApiBase.ts`.
const API_URL = SERVER_API_URL;

export interface AdminSession {
  sub: string;
  role: "ADMIN" | "EDITOR" | "USER";
  name: string;
}

export async function getAdminSession(): Promise<AdminSession> {
  const store = await cookies();
  const token = store.get(ACCESS_COOKIE)?.value;

  // Debug logging
  console.log("[getAdminSession] Token exists:", !!token);
  console.log("[getAdminSession] Token valid:", token ? isAccessTokenValid(token) : false);

  const decoded = token ? decodeAccessToken(token) : null;

  if (!decoded) {
    console.log("[getAdminSession] No valid decoded token, redirecting to login");
    redirect("/admin/login");
  }

  console.log("[getAdminSession] Session valid for user:", decoded.sub);
  return { sub: decoded.sub, role: decoded.role as AdminSession["role"], name: decoded.name };
}

export async function requireAdminRole(...roles: Array<"ADMIN" | "EDITOR" | "USER">): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!roles.includes(session.role)) redirect("/admin");
  return session;
}

/**
 * `raw: true` mengembalikan body apa adanya sebagai teks — dipakai untuk endpoint
 * non-JSON seperti ekspor CSV.
 */
export async function adminFetch<T>(
  path: string,
  init: RequestInit & { raw?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const store = await cookies();
  let token = store.get(ACCESS_COOKIE)?.value;
  const refreshToken = store.get(REFRESH_COOKIE)?.value;

  // Kalau Proxy baru saja menyegarkan sesi pada request ini, cookie di atas
  // sudah berisi token BARU. Rotasi lagi di sini akan mencabut refresh
  // token milik browser dan mematikan sesi.
  const refreshedByProxy = (await headers()).get(SESSION_REFRESHED_HEADER) === "1";

  const { raw, timeoutMs, ...requestInit } = init;

  // FormData harus menentukan boundary-nya sendiri, jadi Content-Type tidak
  // boleh dipaksa ke JSON untuk unggahan berkas.
  const isMultipart = requestInit.body instanceof FormData;

  // Build headers helper
  const buildHeaders = (authToken?: string) => ({
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(requestInit.body && !isMultipart ? { "Content-Type": "application/json" } : {}),
    ...requestInit.headers,
  });

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${API_URL}${path}`,
      {
        ...requestInit,
        headers: buildHeaders(token),
        cache: "no-store",
      },
      timeoutMs
    );
  } catch (error) {
    if (isHttpRequestError(error)) {
      throw new AdminApiError(503, "Backend admin tidak dapat dijangkau. Pastikan server backend berjalan.");
    }
    throw new AdminApiError(500, "Terjadi gangguan saat menghubungi backend admin.");
  }

  // Handle 401 - try token refresh
  if (res.status === 401 && refreshToken && !refreshedByProxy) {
    console.log("[adminFetch] Got 401, attempting token refresh...");
    try {
      // Refresh NON-ROTASI: hasil refresh di Server Component tak pernah
      // sampai ke browser (Server Component tak boleh menulis cookie saat
      // render). Kalau backend mencabut refresh token milik browser di sini,
      // sesi akan mati pada request berikutnya. Karena itu rotasi dimatikan
      // dan refresh token browser dibiarkan tetap hidup.
      const fresh = await refreshWithExpress(refreshToken, { rotate: false });
      if (fresh.ok) {
        console.log("[adminFetch] Token refresh succeeded, retrying request...");
        token = fresh.accessToken;

        // Cookie sesi TIDAK ditulis di sini. Server Component tidak boleh
        // menulis cookie saat render (Next.js 16 — cookies.md: "Setting
        // cookies is not supported during Server Component rendering").
        // Cookie browser diperbarui oleh Proxy (`proxy.ts`) pada request
        // berikutnya, atau oleh Route Handler `POST /api/auth/refresh` bila
        // refresh dipicu dari sisi browser.

        // Retry the request with new token
        const retryRes = await fetchWithTimeout(`${API_URL}${path}`, {
          ...requestInit,
          headers: buildHeaders(token),
          cache: "no-store",
        });

        if (retryRes.ok) {
          if (raw) {
            return await retryRes.text() as T;
          }
          const json = await readJsonSafely<{ message?: string; errors?: unknown } & T>(retryRes);
          if (!json) throw new AdminApiError(502, "Respons backend admin tidak valid.");
          return json as T;
        }

        // Still unauthorized after refresh
        console.log("[adminFetch] Still unauthorized after refresh");
      } else {
        console.log("[adminFetch] Token refresh failed");
      }
    } catch (refreshError) {
      console.error("[adminFetch] Token refresh error:", refreshError);
    }

    // Refresh failed or still unauthorized, redirect to login
    console.log("[adminFetch] Redirecting to login");
    redirect("/admin/login");
  }

  if (raw) {
    const text = await res.text();
    if (!res.ok) throw new AdminApiError(res.status, "Request failed");
    return text as T;
  }

  const json = await readJsonSafely<{ message?: string; errors?: unknown } & T>(res);
  if (!res.ok) {
    throw new AdminApiError(res.status, json?.message ?? "Request failed", json?.errors);
  }
  if (!json) {
    throw new AdminApiError(502, "Respons backend admin tidak valid.");
  }
  return json as T;
}

export class AdminApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: unknown
  ) {
    super(message);
  }
}
