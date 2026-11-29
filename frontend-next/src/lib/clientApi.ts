/**
 * Client-side API helper for admin pages
 * Use this instead of adminApi for client components
 */

import { isAccessTokenValid } from "@/lib/adminAuth";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
const ACCESS_COOKIE = "admin_access";

interface ApiError {
  message: string;
  errors?: Array<{ field: string; message: string }>;
}

/**
 * Get access token from cookie (client-side)
 */
function getAccessTokenFromCookie(): string | null {
  if (typeof document === "undefined") return null;

  // Fixed: Use correct regex pattern for cookie parsing
  const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
  return match ? match[1] : null;
}

/**
 * Set access token cookie (client-side)
 */
function setAccessTokenCookie(token: string, maxAge: number): void {
  if (typeof document === "undefined") return;

  const expires = new Date(Date.now() + maxAge * 1000).toUTCString();
  document.cookie = `${ACCESS_COOKIE}=${token}; expires=${expires}; path=/; sameSite=lax`;
}

/**
 * Redirect to login page
 */
function redirectToLogin(): void {
  if (typeof window === "undefined") return;

  window.location.href = "/admin/login";
}

/**
 * Minta access token baru lewat Route Handler refresh milik frontend.
 *
 * Cookie refresh (`sanata_refresh`) httpOnly sehingga tidak bisa dibaca
 * JavaScript — tapi browser mengirimnya otomatis bila request memakai
 * `credentials: "include"`. Route Handler meneruskan refresh ke backend lalu
 * memasang cookie access + refresh yang baru pada responsnya.
 *
 * Sengaja TIDAK memanggil backend secara langsung: hanya Route Handler yang
 * boleh menulis cookie httpOnly untuk permintaan browser.
 *
 * @returns Access token baru, atau `null` bila refresh gagal.
 */
async function tryRefreshToken(): Promise<string | null> {
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const token = data?.data?.accessToken;
    return typeof token === "string" ? token : null;
  } catch {
    return null;
  }
}

/**
 * Check if token is valid and not expired
 */
function isTokenValid(): boolean {
  const token = getAccessTokenFromCookie();
  return isAccessTokenValid(token ?? undefined);
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  // Check token validity
  if (!isTokenValid()) {
    const fresh = await tryRefreshToken();
    if (!fresh) {
      redirectToLogin();
      throw new Error("Session expired. Silakan login ulang.");
    }
    setAccessTokenCookie(fresh, 15 * 60);
  }

  const accessToken = getAccessTokenFromCookie();

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
    credentials: "include",
  });

  // Handle 401 Unauthorized
  if (res.status === 401) {
    console.log("[clientApi] Got 401, attempting token refresh...");

    // Minta access token baru ke backend
    const fresh = await tryRefreshToken();

    if (fresh) {
      // Simpan access token baru agar request berikutnya tidak memakai
      // token lama yang sudah kedaluwarsa.
      setAccessTokenCookie(fresh, 15 * 60);

      // Retry the request with new token
      console.log("[clientApi] Retrying request with new token...");
      const retryRes = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fresh}`,
          ...options.headers,
        },
        credentials: "include",
      });

      if (retryRes.ok) {
        return retryRes.json();
      }

      if (retryRes.status === 401) {
        // Tetap tidak sah walau setelah refresh
        redirectToLogin();
        throw new Error("Unauthorized. Silakan login ulang.");
      }
    }

    // Refresh failed or no new token
    redirectToLogin();
    const errorData = await res.json().catch(() => ({ message: "Unauthorized" }));
    throw new Error(errorData.message || "Unauthorized. Silakan login ulang.");
  }

  if (!res.ok) {
    const error: ApiError = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(error.message || `Request failed: ${res.status}`);
  }

  return res.json();
}

export const adminApi = {
  // Generic fetch wrapper
  fetch: <T = unknown>(endpoint: string, options?: RequestInit): Promise<T> =>
    request<T>(endpoint, options),

  // Convenience methods
  get: <T = unknown>(endpoint: string) => request<T>(endpoint),
  post: <T = unknown>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: "POST", body: JSON.stringify(body) }),
  put: <T = unknown>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: "PUT", body: JSON.stringify(body) }),
  delete: <T = unknown>(endpoint: string) =>
    request<T>(endpoint, { method: "DELETE" }),
};
