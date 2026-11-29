import { describe, it, expect, vi, beforeEach } from "vitest";
import { refreshWithExpress, ACCESS_COOKIE } from "@/lib/adminAuth";

/**
 * Tes untuk alur refresh token admin.
 *
 * Fokus: backend (Task 1) sudah mengembalikan refresh token BARU di body JSON
 * `POST /api/auth/refresh`. Frontend harus mengambil token itu supaya
 * putaran refresh berikutnya tidak memakai token lama yang sudah dicabut.
 */
describe("refreshWithExpress", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = `${ACCESS_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });

  it("mengembalikan refresh token baru dari body backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      json: async () => ({
        success: true,
        data: {
          accessToken: "access-baru",
          refreshToken: "refresh-baru",
          user: { id: "u1", name: "Admin", email: "a@b.c", role: "ADMIN", avatarUrl: null, twoFactorEnabled: false },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await refreshWithExpress("refresh-lama");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.accessToken).toBe("access-baru");
      expect(result.refreshToken).toBe("refresh-baru");
    }
  });

  it("fallback ke header Set-Cookie bila body tidak menyertakan refresh token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { getSetCookie: () => ["sanata_refresh=refresh-dari-header; Path=/; HttpOnly"] },
      json: async () => ({
        success: true,
        data: {
          accessToken: "access-baru",
          user: { id: "u1", name: "Admin", email: "a@b.c", role: "ADMIN", avatarUrl: null, twoFactorEnabled: false },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await refreshWithExpress("refresh-lama");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.refreshToken).toBe("refresh-dari-header");
    }
  });

  it("fallback ke token lama bila backend tidak mengirim refresh token sama sekali", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { getSetCookie: () => [] },
      json: async () => ({
        success: true,
        data: {
          accessToken: "access-baru",
          user: { id: "u1", name: "Admin", email: "a@b.c", role: "ADMIN", avatarUrl: null, twoFactorEnabled: false },
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await refreshWithExpress("refresh-lama");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.refreshToken).toBe("refresh-lama");
    }
  });
});
