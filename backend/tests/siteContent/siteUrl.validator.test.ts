import { describe, expect, it } from "vitest";
import {
  normalizeSiteUrlSetting,
  settingsUpdateSchema,
} from "@/validators/siteContent.validator";

/**
 * Validasi setting CMS.
 *
 * `seo.site_url` dipakai `new URL()` di root layout frontend
 * (`metadataBase`). Nilai yang tak bisa di-parse membuat root layout melempar
 * `TypeError: Invalid URL`, dan itu menjatuhkan SELURUH situs — semua halaman
 * publik dan panel admin membalas 500. Karena panel admin ikut mati, admin tak
 * bisa memperbaiki nilai itu dari panel; jadi backend WAJIB menolaknya.
 */
describe("normalizeSiteUrlSetting", () => {
  it("mempertahankan URL https yang sudah sah", () => {
    expect(normalizeSiteUrlSetting("https://sanatagroup.id")).toBe("https://sanatagroup.id");
  });

  it("menambahkan skema https pada domain polos", () => {
    // Bentuk ini yang menjatuhkan situs: `new URL("sanatagroup.id")` melempar.
    expect(() => new URL("sanatagroup.id")).toThrow();
    expect(normalizeSiteUrlSetting("sanatagroup.id")).toBe("https://sanatagroup.id");
  });

  it("mempertahankan skema http yang eksplisit", () => {
    expect(normalizeSiteUrlSetting("http://localhost:5001")).toBe("http://localhost:5001");
  });

  it("membuang slash akhir", () => {
    expect(normalizeSiteUrlSetting("https://sanatagroup.id/")).toBe("https://sanatagroup.id");
  });

  it("mempertahankan path untuk instalasi di sub-path", () => {
    expect(normalizeSiteUrlSetting("https://example.com/site/")).toBe("https://example.com/site");
  });

  it("menolak nilai kosong", () => {
    expect(() => normalizeSiteUrlSetting("")).toThrow();
    expect(() => normalizeSiteUrlSetting("   ")).toThrow();
  });

  it("menolak skema yang bukan http/https", () => {
    expect(() => normalizeSiteUrlSetting("javascript:alert(1)")).toThrow();
    expect(() => normalizeSiteUrlSetting("file:///etc/passwd")).toThrow();
  });

  it("menolak host kosong", () => {
    expect(() => normalizeSiteUrlSetting("https://")).toThrow();
  });

  it("menolak skema tanpa host (https: tak boleh jadi https://https)", () => {
    // Tanpa cek host, `new URL("https:")` menjadi `https://https` — URL yang
    // technically valid tapi bukan domain.
    expect(() => normalizeSiteUrlSetting("https:")).toThrow();
    expect(() => normalizeSiteUrlSetting("https://https")).toThrow();
  });

  it("menerima localhost dan alamat IP", () => {
    expect(normalizeSiteUrlSetting("http://localhost:5001")).toBe("http://localhost:5001");
    expect(normalizeSiteUrlSetting("http://127.0.0.1:5000")).toBe("http://127.0.0.1:5000");
  });
});

describe("settingsUpdateSchema", () => {
  it("menerima setting non-URL tanpa masalah", () => {
    const parsed = settingsUpdateSchema.parse({
      settings: [{ key: "site.company_name", value: "SANATA GROUP" }],
    });
    expect(parsed.settings).toHaveLength(1);
  });

  it("menerima URL kanonik yang sah", () => {
    const parsed = settingsUpdateSchema.parse({
      settings: [{ key: "seo.site_url", value: "https://sanatagroup.id" }],
    });
    expect(parsed.settings[0].value).toBe("https://sanatagroup.id");
  });

  it("menerima domain polos (dinormalkan, bukan ditolak)", () => {
    const parsed = settingsUpdateSchema.parse({
      settings: [{ key: "seo.site_url", value: "sanatagroup.id" }],
    });
    expect(parsed.settings[0].value).toBe("sanatagroup.id");
  });

  it("menolak URL kanonik yang rusak", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "seo.site_url", value: "javascript:alert(1)" }],
    });
    expect(result.success).toBe(false);
  });

  it("menolak nilai kosong untuk URL kanonik", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "seo.site_url", value: "" }],
    });
    expect(result.success).toBe(false);
  });

  it("menyebut indeks setting yang bermasalah dalam pesan galat", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [
        { key: "site.company_name", value: "SANATA" },
        { key: "seo.site_url", value: "javascript:alert(1)" },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["settings", 1, "value"]);
    }
  });

  it("tidak menolak setting biasa yang resemble URL", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "seo.google_site_verification", value: "abc123" }],
    });
    expect(result.success).toBe(true);
  });
});
