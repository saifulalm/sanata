/**
 * Test untuk jembatan kredensial → scraping.
 *
 * Menangkap celah nyata yang ditemukan lewat audit (2026-12-01):
 * ada DUA silo kredensial terpisah di repo ini —
 *
 *  1. `SocialAccount.sessionState` — cookie hasil login browser (Social
 *     Media → "Login"). Dipakai untuk PUBLISH saja.
 *  2. `SocialAutomationAccount.credentialsEncrypted` — cookie yang
 *     diinput manual admin di Growth Engine. Dipakai untuk SCRAPING.
 *
 * Cookie hasil login browser tidak pernah sampai ke scraper. Modul ini
 * menjembatkan keduanya.
 */

import { describe, expect, it } from "vitest";

import {
  buildMetaCookieList,
  extractMetaTokens,
  hasUsableMetaSession,
  resolveMetaSessionFromAccount,
  type MetaSessionPayload,
} from "@/services/socialTopic/session.service";

/** Payload sesi browser seperti yang disimpan `socialBrowserAuth`. */
function makeSession(overrides: Partial<MetaSessionPayload> = {}) {
  return {
    platform: "INSTAGRAM",
    username: "sanata",
    cookie: "c_user=abc; csrftoken=xyz; sessionid=zzz",
    csrfToken: "xyz",
    userId: "123",
    userAgent: "Mozilla/5.0 test",
    loggedInAt: 1_700_000_000_000,
    ...overrides,
  } as MetaSessionPayload;
}

describe("jembatan kredensial — parsing cookie Meta", () => {
  it("memecah header cookie menjadi daftar cookie per domain", () => {
    const cookies = buildMetaCookieList("c_user=abc; csrftoken=xyz");

    // 2 cookie × 4 domain Meta = 8 entri. Yang penting: setiap cookie
    // ada di SEMUA domain Meta.
    expect(cookies.length).toBe(8);
    expect([...new Set(cookies.map((c) => c.name))]).toEqual([
      "c_user",
      "csrftoken",
    ]);

    // Cookie harus dipasang di SEMUA domain Meta, bukan cuma facebook.com.
    // Bug lama: `parseCookieHeader` di NetworkInterceptScraper hanya memakai
    // `domains[0]` → cookie Instagram tak pernah terkirim ke instagram.com.
    const domains = new Set(cookies.map((c) => c.domain));
    expect(domains.has(".instagram.com")).toBe(true);
    expect(domains.has(".threads.net")).toBe(true);
    expect(domains.has(".facebook.com")).toBe(true);
  });

  it("membuang entri cookie yang tak valid", () => {
    const cookies = buildMetaCookieList("buruk;=nilai; c_user=abc; ;   ");
    // Cookie dipasang di 4 domain Meta, jadi namanya berulang — yang
    // penting: hanya ada SATU nama cookie unik yang lolos.
    const unique = [...new Set(cookies.map((c) => c.name))];
    expect(unique).toEqual(["c_user"]);
  });

  it("mengambil token fb_dtsg dan lsd dari cookie", () => {
    const tokens = extractMetaTokens("fb_dtsg=DTG123; lsd=LSD456; c_user=abc");
    expect(tokens.fbDtsg).toBe("DTG123");
    expect(tokens.lsd).toBe("LSD456");
  });

  it("mengembalikan null untuk token yang tidak ada", () => {
    const tokens = extractMetaTokens("c_user=abc");
    expect(tokens.fbDtsg).toBeNull();
    expect(tokens.lsd).toBeNull();
  });
});

describe("jembatan kredensial — resolusi sesi", () => {
  it("mengenali sesi yang bisa dipakai", () => {
    expect(hasUsableMetaSession(makeSession())).toBe(true);
  });

  it("menolak sesi tanpa cookie", () => {
    expect(hasUsableMetaSession(makeSession({ cookie: "" }))).toBe(false);
    expect(hasUsableMetaSession(null)).toBe(false);
  });

  it("membentuk kredensial Meta dari payload sesi", () => {
    const creds = resolveMetaSessionFromAccount(makeSession());

    expect(creds).not.toBeNull();
    expect(creds!.cookie).toContain("c_user=abc");
    expect(creds!.userAgent).toBe("Mozilla/5.0 test");
    expect(creds!.source).toContain("INSTAGRAM");
    expect(creds!.source).toContain("sanata");
  });

  it("mengembalikan null bila cookie tidak punya isinya", () => {
    expect(resolveMetaSessionFromAccount(makeSession({ cookie: "" }))).toBeNull();
  });

  it("menolak platform yang bukan Meta", () => {
    const payload = makeSession();
    (payload as { platform: string }).platform = "TELEGRAM";
    expect(resolveMetaSessionFromAccount(payload)).toBeNull();
  });
});
