import { describe, it, expect, vi, beforeEach } from "vitest";
import { adminApi } from "@/lib/clientApi";
import { ACCESS_COOKIE } from "@/lib/adminAuth";

/**
 * Tes jalur refresh di sisi browser.
 *
 * Cookie refresh (`sanata_refresh`) dibuat httpOnly sehingga tidak bisa dibaca
 * JavaScript. Karena itu browser harus meminta refresh ke Route Handler
 * frontend (`POST /api/auth/refresh`) dengan `credentials: "include"` — route
 * handler meneruskan permintaan ke backend lalu memasang cookie access dan
 * refresh yang baru. JavaScript hanya boleh menulis access token; refresh
 * token TIDAK PERNAH boleh masuk `document.cookie`.
 */

const REFRESH_ENDPOINT = "/api/auth/refresh";

/** Token JWT access yang sudah kedaluwarsa (exp di masa lalu). */
const EXPIRED_TOKEN = [
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
  btoa(JSON.stringify({ sub: "u1", role: "ADMIN", name: "Admin", exp: 1000, iat: 900 }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, ""),
  "signature",
].join(".");

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { getSetCookie: () => [] },
    json: async () => body,
  };
}

describe("clientApi — refresh di sisi browser", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.cookie = `${ACCESS_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    document.cookie = `sanata_refresh=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });

  it("menulis access token baru ke document.cookie dan tidak pernah menulis refresh token", async () => {
    document.cookie = `${ACCESS_COOKIE}=${EXPIRED_TOKEN}; path=/`;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === REFRESH_ENDPOINT) {
        return jsonResponse({
          success: true,
          data: { accessToken: "access-baru", refreshToken: "refresh-baru", user: { id: "u1" } },
        });
      }
      return jsonResponse({ success: true, data: { ok: true } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await adminApi.get<{ data: { ok: boolean } }>("/auth/me");

    expect(result.data.ok).toBe(true);
    expect(document.cookie).toContain(`${ACCESS_COOKIE}=access-baru`);
    // Refresh token wajib tetap httpOnly — tidak boleh muncul di document.cookie.
    expect(document.cookie).not.toContain("refresh-baru");
    expect(document.cookie).not.toContain("sanata_refresh=refresh-baru");
  });

  it("mengirim cookie refresh secara otomatis lewat credentials: include", async () => {
    document.cookie = `${ACCESS_COOKIE}=${EXPIRED_TOKEN}; path=/`;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === REFRESH_ENDPOINT) {
        // Request refresh harus memakai credentials include supaya browser
        // mengirim cookie httpOnly milik backend.
        expect(init?.credentials).toBe("include");
        return jsonResponse({ success: true, data: { accessToken: "access-baru" } });
      }
      return jsonResponse({ success: true, data: { ok: true } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await adminApi.get("/auth/me");

    expect(fetchMock).toHaveBeenCalled();
  });
});
