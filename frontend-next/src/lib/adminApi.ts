import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, REFRESH_COOKIE, decodeAccessToken, isAccessTokenValid, refreshWithExpress } from "@/lib/adminAuth";
import { fetchWithTimeout, isHttpRequestError, readJsonSafely } from "@/lib/http";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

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
 * Simpan access token baru ke cookie browser.
 *
 * Cookie `admin_access` sengaja httpOnly:false agar request dari komponen
 * client bisa membaca dan mengirimnya sebagai header Authorization. Tanpa
 * penulisan ini, request berikutnya masih memakai token lama yang sudah
 * kedaluwarsa → 401 → admin dipaksa login ulang.
 */
async function persistAccessToken(token: string) {
  await setCookie(ACCESS_COOKIE, token, {
    httpOnly: false,
    sameSite: "lax",
    maxAge: 15 * 60,
    path: "/",
  });
}

/**
 * Simpan refresh token hasil rotasi ke cookie httpOnly.
 *
 * Cookie refresh tidak boleh ditulis dari JavaScript browser, jadi rotasi
 * hanya bisa dilakukan dari sisi server (Server Action / Route Handler).
 */
async function persistRefreshToken(token: string) {
  await setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });
}

/**
 * Tulis cookie lewat `cookies()` dari next/headers.
 *
 * Penulisan cookie hanya sah di Server Action atau Route Handler. Bila
 * dipanggil saat render Server Component, Next.js melempar error — error itu
 * ditangkap agar halaman tetap ter-render (sesi akan tetap valid karena
 * request berjalan memakai token baru pada percobaan ulang).
 */
async function setCookie(
  name: string,
  value: string,
  options: { httpOnly?: boolean; sameSite?: "lax" | "strict" | "none"; maxAge?: number; path?: string }
) {
  try {
    const store = await cookies();
    store.set(name, value, options);
  } catch (error) {
    console.error(`[adminFetch] Gagal menulis cookie ${name}:`, error);
  }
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
  if (res.status === 401 && refreshToken) {
    console.log("[adminFetch] Got 401, attempting token refresh...");
    try {
      const fresh = await refreshWithExpress(refreshToken);
      if (fresh.ok) {
        console.log("[adminFetch] Token refresh succeeded, retrying request...");
        token = fresh.accessToken;

        // Cookie access token harus diperbarui, kalau tidak request
        // berikutnya masih memakai token lama yang sudah kedaluwarsa.
        await persistAccessToken(fresh.accessToken);

        // Refresh token juga dirotasi backend — simpan yang baru supaya
        // putaran refresh berikutnya tidak memakai token yang sudah dicabut.
        // Cookie ini httpOnly, jadi hanya bisa ditulis dari sisi server.
        if (fresh.refreshToken) {
          await persistRefreshToken(fresh.refreshToken);
        }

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
