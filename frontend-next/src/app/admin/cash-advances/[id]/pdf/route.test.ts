import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test route handler unduh PDF DBM.
 *
 * Handler ini adalah satu-satunya jalur unduh PDF: token sesi disimpan pada
 * cookie milik Next (bukan backend), sehingga PDF tak bisa diambil langsung
 * dari backend lewat tautan biasa. Handler meneruskan cookie itu secara
 * eksplisit dan meneruskan body PDF apa adanya.
 */

const cookiesMock = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

import { GET } from "./route";

/** Peta cookie yang dibaca handler. */
function cookieStore(nilai: Record<string, string>) {
  return {
    get: (name: string) => (nilai[name] ? { name, value: nilai[name] } : undefined),
  };
}

describe("route handler unduh PDF DBM", () => {
  beforeEach(() => {
    cookiesMock.mockReset();
    fetchMock.mockReset();
    // Handler memanggil `fetch` global — di-stub supaya request ke backend
    // tak pernah benar-benar keluar pada saat test.
    vi.stubGlobal("fetch", fetchMock);
  });

  it("meneruskan cookie sesi ke backend dan mengembalikan body PDF apa adanya", async () => {
    cookiesMock.mockResolvedValue(cookieStore({ admin_access: "token-abc" }));
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      })
    );

    const res = await GET(new Request("http://localhost/api/admin/cash-advances/ca-1/pdf"), {
      params: Promise.resolve({ id: "ca-1" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-abc");
    expect(String(init.headers.Authorization)).toContain("token-abc");
  });

  it("menolak permintaan tanpa cookie sesi", async () => {
    cookiesMock.mockResolvedValue(cookieStore({}));

    const res = await GET(new Request("http://localhost/api/admin/cash-advances/ca-1/pdf"), {
      params: Promise.resolve({ id: "ca-1" }),
    });

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("meneruskan status galat dari backend tanpa membungkus ulang", async () => {
    cookiesMock.mockResolvedValue(cookieStore({ admin_access: "token-abc" }));
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "DBM tidak ditemukan" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await GET(new Request("http://localhost/api/admin/cash-advances/ca-9/pdf"), {
      params: Promise.resolve({ id: "ca-9" }),
    });

    expect(res.status).toBe(404);
  });
});
