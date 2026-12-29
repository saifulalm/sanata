import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { clearRotationCache } from "@/lib/refreshRotationCache";

/**
 * Tes refresh sesi di Proxy.
 *
 * Proxy berjalan SEBELUM render, jadi ia satu-satunya titik yang menutup
 * jalur RSC/navigasi: bila access token tak ada atau kedaluwarsa tapi
 * refresh token masih ada, proxy harus menyegarkan sesi lewat backend lalu
 * memasang cookie baru pada respons.
 *
 * Cookie yang dipasang proxy hanya sampai ke browser, jadi header Cookie
 * pada request juga diperbarui agar render Server Component memakai token
 * yang sama.
 */

// Panggilan refresh dari sisi server memakai basis URL internal backend
// (bukan NEXT_PUBLIC_API_URL) supaya request tak kembali ke Route Handler
// Next.js yang sama. Lihat `lib/serverApiBase.ts`.
import { SERVER_API_URL as API_URL } from "@/lib/serverApiBase";

/** Token JWT access yang sudah kedaluwarsa. */
function makeToken(exp: number): string {
  const payload = btoa(JSON.stringify({ sub: "u1", role: "ADMIN", name: "Admin", exp, iat: exp - 100 }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${payload}.signature`;
}

function setCookiesOf(res: Response): string[] {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const raw = res.headers.get("set-cookie");
  return raw ? [raw] : [];
}

describe("Proxy — refresh sesi admin", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    // Cache rotasi bersifat global (dibagi antar bundle Next.js), jadi harus
    // dibersihkan tiap tes supaya hasil tes lain tak bocor ke sini.
    clearRotationCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearRotationCache();
  });

  it("menyegarkan sesi dan memasang cookie baru saat access token kedaluwarsa", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(`${API_URL}/auth/refresh`);
      return new Response(
        JSON.stringify({
          success: true,
          data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const request = new NextRequest("http://localhost:5001/admin/users", {
      headers: {
        cookie: `admin_access=${makeToken(1000)}; sanata_refresh=refresh-lama`,
      },
    });

    const res = await proxy(request);
    const cookies = setCookiesOf(res);

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const accessCookie = cookies.find((c) => c.startsWith("admin_access="));
    const refreshCookie = cookies.find((c) => c.startsWith("sanata_refresh="));
    expect(accessCookie).toContain("access-baru");
    expect(accessCookie).not.toContain("HttpOnly");
    expect(refreshCookie).toContain("refresh-baru");
    expect(refreshCookie).toContain("HttpOnly");
  });

  it("meneruskan cookie baru ke request agar render RSC memakai token terbaru", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const request = new NextRequest("http://localhost:5001/admin/users", {
      headers: {
        cookie: `admin_access=${makeToken(1000)}; sanata_refresh=refresh-lama`,
      },
    });

    const res = await proxy(request);

    // Header Cookie pada request harus memuat token baru.
    expect(res.headers.get("x-middleware-request-cookie")).toContain("admin_access=access-baru");
    expect(res.headers.get("x-middleware-request-cookie")).toContain("sanata_refresh=refresh-baru");
  });

  it("tidak memanggil backend bila access token masih valid", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const request = new NextRequest("http://localhost:5001/admin/users", {
      headers: {
        cookie: `admin_access=${makeToken(Math.floor(Date.now() / 1000) + 3600)}; sanata_refresh=refresh-lama`,
      },
    });

    const res = await proxy(request);

    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(setCookiesOf(res)).toHaveLength(0);
  });

  it("membuang cookie refresh dan meneruskan request bila refresh gagal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ success: false, message: "Refresh token tidak valid." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const request = new NextRequest("http://localhost:5001/admin/users", {
      headers: {
        cookie: `admin_access=${makeToken(1000)}; sanata_refresh=refresh-lama`,
      },
    });

    const res = await proxy(request);
    const cookies = setCookiesOf(res);

    expect(res.status).toBe(200);
    expect(cookies.some((c) => c.startsWith("sanata_refresh="))).toBe(true);
    // Cookie dihapus → nilai kosong + tanggal kedaluwarsa di masa lalu.
    expect(cookies.some((c) => c.includes("Expires=Thu, 01 Jan 1970"))).toBe(true);
  });

  it("mengalihkan ke login bila tidak ada sama sekali cookie sesi", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const request = new NextRequest("http://localhost:5001/admin/users");

    const res = await proxy(request);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/admin/login");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
