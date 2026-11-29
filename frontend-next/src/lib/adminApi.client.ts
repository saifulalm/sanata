/**
 * Client-side API fetch wrapper for admin pages
 * Uses cookies for authentication
 */

import { ACCESS_COOKIE, ACCESS_COOKIE_MAX_AGE, isAccessTokenValid } from "@/lib/adminAuth";
import { fetchWithTimeout, isHttpRequestError, readJsonSafely } from "@/lib/http";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

export class AdminApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: unknown
  ) {
    super(message);
  }
}

/**
 * Get access token from cookie (client-side)
 */
function getAccessTokenFromCookie(): string | null {
  if (typeof document === "undefined") return null;

  const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
  return match ? match[1] : null;
}

/**
 * Ringkas pesan error dari backend — termasuk detail validasi per field.
 *
 * Backend menjawab 422 dengan `message: "Validation failed"` (generik) dan
 * `errors: [{ path, message }]`. Tanpa helper ini, panel hanya menampilkan
 * "Validation failed" sehingga admin tidak tahu field mana yang salah.
 *
 * @param err Error yang ditangkap dari pemanggilan API.
 * @returns Pesan yang layak ditampilkan ke pengguna.
 */
export function formatAdminError(err: unknown, fallback: string): string {
  if (!(err instanceof AdminApiError)) {
    return err instanceof Error ? err.message : fallback;
  }

  const details = err.errors;
  if (Array.isArray(details)) {
    const lines = details
      .map((item) => {
        if (item && typeof item === "object") {
          const record = item as { path?: string; message?: string };
          const label = record.path ? record.path : "input";
          return record.message ? `${label}: ${record.message}` : label;
        }
        return String(item);
      })
      .filter(Boolean);

    if (lines.length > 0) {
      return `${err.message} — ${lines.join("; ")}`;
    }
  }

  return err.message || fallback;
}

/**
 * Minta access token baru lewat Route Handler refresh frontend.
 *
 * Cookie refresh (`sanata_refresh`) httpOnly tidak bisa dibaca JavaScript,
 * tapi browser mengirimnya otomatis bila request memakai
 * `credentials: "include"`. Route Handler meneruskan refresh ke backend lalu
 * memasang cookie access + refresh yang baru.
 *
 * @returns Access token baru, atau `null` bila refresh gagal.
 */
async function refreshAccessToken(): Promise<string | null> {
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

    // Cookie access sengaja httpOnly:false supaya bisa dibaca client.
    document.cookie = `${ACCESS_COOKIE}=${fresh}; path=/; max-age=${ACCESS_COOKIE_MAX_AGE}; SameSite=Lax`;

    return fresh;
  } catch {
    return null;
  }
}

/**
 * Client-side admin fetch - uses ACCESS_COOKIE for auth
 * ACCESS_COOKIE is set with httpOnly: false so JavaScript can read it
 * REFRESH_COOKIE is httpOnly (server-only), so refresh goes through the
 * frontend Route Handler `POST /api/auth/refresh` — only a Route Handler may
 * write an httpOnly cookie for a browser request.
 */
export async function adminFetch<T>(
  path: string,
  init: RequestInit & { raw?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const token = getAccessTokenFromCookie();

  // Check if token is expired
  if (token && !isAccessTokenValid(token)) {
    console.log("[adminFetch] Token expired, attempting refresh via route handler...");
    const fresh = await refreshAccessToken();
    if (!fresh) {
      console.log("[adminFetch] Refresh failed, continuing with request anyway");
    }
  }

  const { raw, timeoutMs, ...requestInit } = init;
  const isMultipart = requestInit.body instanceof FormData;

  let res: Response;
  try {
    const headers: Record<string, string> = {
      ...(requestInit.body && !isMultipart ? { "Content-Type": "application/json" } : {}),
      ...requestInit.headers as Record<string, string>,
    };

    // Add Authorization header if token exists
    const currentToken = getAccessTokenFromCookie();
    if (currentToken) {
      headers["Authorization"] = `Bearer ${currentToken}`;
    }

    console.log("[adminFetch] Request:", path, "Has token:", !!currentToken);

    res = await fetchWithTimeout(
      `${API_URL}${path}`,
      {
        ...requestInit,
        headers,
        credentials: "include", // Important: include cookies in cross-origin requests
      },
      timeoutMs
    );

    console.log("[adminFetch] Response:", path, "Status:", res.status);
  } catch (error) {
    console.error("[adminFetch] Network error:", error);
    if (isHttpRequestError(error)) {
      throw new AdminApiError(503, "Backend admin tidak dapat dijangkau. Pastikan server backend berjalan.");
    }
    throw new AdminApiError(500, "Terjadi gangguan saat menghubungi backend admin.");
  }

  // Handle 401 - backend will reject invalid/expired tokens
  if (res.status === 401) {
    console.log("[adminFetch] Got 401 - token may be invalid or expired");
    let errorMsg = "Unauthorized. Silakan login ulang.";
    try {
      const errorJson = await res.json() as { message?: string };
      errorMsg = errorJson.message ?? errorMsg;
    } catch {
      // Ignore parse errors
    }
    throw new AdminApiError(401, errorMsg);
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
