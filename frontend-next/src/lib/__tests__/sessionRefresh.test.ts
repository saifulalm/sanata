import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { POST } from "@/app/api/auth/refresh/route";

/**
 * Tes Route Handler refresh sesi frontend.
 *
 * Route Handler `POST /api/auth/refresh` adalah satu-satunya tempat di sisi
 * server yang BOLEH menulis cookie untuk permintaan browser (Server Component
 * tidak boleh — cookies.md Next 16: "Setting cookies is not supported during
 * Server Component rendering").
 *
 * Kontrak yang dijaga tes ini:
 * - cookie `admin_access` httpOnly:false (harus bisa dibaca JavaScript client)
 * - cookie `sanata_refresh` httpOnly:true (refresh token tak boleh bocor ke JS)
 * - body respons ke browser TIDAK memuat refresh token
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

/** Baca seluruh header Set-Cookie dari sebuah respons. */
function setCookiesOf(res: Response): string[] {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const raw = res.headers.get("set-cookie");
  return raw ? [raw] : [];
}

/** Susun respons tiruan dari backend. */
function backendResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Route Handler POST /api/auth/refresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("memasang cookie admin_access (terbaca JS) dan sanata_refresh (httpOnly)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(`${API_URL}/auth/refresh`);
      return backendResponse({
        success: true,
        data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("http://localhost:5001/api/auth/refresh", {
      method: "POST",
      headers: { cookie: "sanata_refresh=refresh-lama" },
    });

    const res = await POST(request);
    const cookies = setCookiesOf(res);

    expect(res.status).toBe(200);

    const accessCookie = cookies.find((c) => c.startsWith("admin_access="));
    const refreshCookie = cookies.find((c) => c.startsWith("sanata_refresh="));

    expect(accessCookie).toBeTruthy();
    expect(accessCookie).toContain("access-baru");
    // Access token harus bisa dibaca JavaScript → httpOnly TIDAK boleh ada.
    expect(accessCookie).not.toContain("HttpOnly");

    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie).toContain("refresh-baru");
    // Refresh token harus tetap httpOnly.
    expect(refreshCookie).toContain("HttpOnly");
  });

  it("tidak mengirim refresh token ke browser lewat body respons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        backendResponse({
          success: true,
          data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
        })
      )
    );

    const request = new Request("http://localhost:5001/api/auth/refresh", {
      method: "POST",
      headers: { cookie: "sanata_refresh=refresh-lama" },
    });

    const res = await POST(request);
    const bodyText = await res.text();

    expect(bodyText).not.toContain("refresh-baru");
    expect(bodyText).not.toContain("refreshToken");
    expect(bodyText).toContain("access-baru");
  });

  it("meneruskan kegagalan 401 dari backend tanpa memasang cookie baru", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        backendResponse({ success: false, message: "Refresh token tidak valid." }, 401)
      )
    );

    const request = new Request("http://localhost:5001/api/auth/refresh", {
      method: "POST",
      headers: { cookie: "sanata_refresh=refresh-lama" },
    });

    const res = await POST(request);

    expect(res.status).toBe(401);
    expect(setCookiesOf(res)).toHaveLength(0);
  });

  it("balas 401 bila cookie refresh tidak ada di request", async () => {
    const fetchMock = vi.fn(async () => backendResponse({ success: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("http://localhost:5001/api/auth/refresh", {
      method: "POST",
    });

    const res = await POST(request);

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
