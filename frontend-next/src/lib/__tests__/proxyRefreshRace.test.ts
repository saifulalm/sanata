import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { clearRotationCache } from "@/lib/refreshRotationCache";

/**
 * TesBalapan refresh token pada Proxy.
 *
 * Backend mencabut refresh token lama setiap kali rotasi berhasil. Browser
 * sering mengirim beberapa request BERBARINGAN (navigasi utama + prefetch
 * RSC) yang semuanya membawa refresh token LAMA.
 *
 * Tanpa perlindungan, hanya satu request yang berhasil merotasi; sisanya
 * mendapat 401 "Refresh token expired or revoked" karena tokennya sudah
 * dicabut. Proxy lalu menghapus cookie refresh — admin yang baru saja login
 * langsung terlempar ke halaman login.
 *
 * Tes ini memastikan rotasi hanya terjadi SATU KALI untuk token yang sama
 * dan seluruh request paralel berakhir dengan cookie sesi yang valid.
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

const EXPIRED_ACCESS = makeToken(Math.floor(Date.now() / 1000) - 10);

describe("Proxy — balapan rotasi refresh token", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearRotationCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearRotationCache();
  });

  it("tidak merotasi dua kali saat beberapa request paralel membawa token yang sama", async () => {
    let backendCalls = 0;

    const fetchMock = vi.fn(async () => {
      backendCalls += 1;
      // Simulasikan latensi backend supaya request lain sempat mulai.
      await new Promise((resolve) => setTimeout(resolve, 10));
      return new Response(
        JSON.stringify({
          success: true,
          data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const makeRequest = () =>
      new NextRequest("http://localhost:5001/admin/users", {
        headers: {
          cookie: `admin_access=${EXPIRED_ACCESS}; sanata_refresh=refresh-lama`,
        },
      });

    // Tiga request paralel — sama persis dengan prefetch RSC browser.
    const results = await Promise.all([proxy(makeRequest()), proxy(makeRequest()), proxy(makeRequest())]);

    // Rotasi hanya boleh terjadi sekali.
    expect(backendCalls).toBe(1);

    // Semua request harus berakhir dengan cookie sesi yang valid.
    for (const res of results) {
      const cookies = setCookiesOf(res);
      const accessCookie = cookies.find((c) => c.startsWith("admin_access="));
      const refreshCookie = cookies.find((c) => c.startsWith("sanata_refresh="));

      expect(accessCookie).toContain("access-baru");
      expect(refreshCookie).toContain("refresh-baru");
      // Cookie refresh tak boleh dihapus — sesi harus tetap hidup.
      expect(cookies.some((c) => c.includes("Expires=Thu, 01 Jan 1970"))).toBe(false);
    }
  });

  it("request paralel setelah rotasi pertama memakai cache tanpa memanggil backend", async () => {
    let backendCalls = 0;

    const fetchMock = vi.fn(async () => {
      backendCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          data: { accessToken: "access-baru", refreshToken: "refresh-baru" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const makeRequest = () =>
      new NextRequest("http://localhost:5001/admin/users", {
        headers: {
          cookie: `admin_access=${EXPIRED_ACCESS}; sanata_refresh=refresh-lama`,
        },
      });

    await proxy(makeRequest());
    expect(backendCalls).toBe(1);

    // Request berikutnya masih membawa token LAMA (browser belum来得及
    // menyimpan cookie baru). Harus dilayani dari cache, bukan backend.
    const second = await proxy(makeRequest());

    expect(backendCalls).toBe(1);
    const cookies = setCookiesOf(second);
    expect(cookies.find((c) => c.startsWith("sanata_refresh="))).toContain("refresh-baru");
  });

  it("tetap menghapus cookie refresh bila tokennya memang tak berlaku", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ success: false, message: "Refresh token expired or revoked" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const request = new NextRequest("http://localhost:5001/admin/users", {
      headers: {
        cookie: `admin_access=${EXPIRED_ACCESS}; sanata_refresh=refresh-mati`,
      },
    });

    const res = await proxy(request);
    const cookies = setCookiesOf(res);

    // Sesi yang benar-benar mati tetap harus dibersihkan.
    expect(cookies.some((c) => c.includes("Expires=Thu, 01 Jan 1970"))).toBe(true);
  });
});
