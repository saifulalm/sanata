import { describe, expect, it } from "vitest";
import { settingsUpdateSchema } from "@/validators/siteContent.validator";

/**
 * Validasi setting "Tampilan & Latar".
 *
 * Nilai setting ini sampai ke stylesheet situs publik (lihat
 * `frontend-next/src/lib/appearanceOverrides.ts`), jadi backend WAJIB
 * membatasi nilainya. Tanpa pembatasan, siapa pun yang bisa menulis ke
 * API admin bisa menyuntik CSS arbitrer — termasuk menutupi halaman atau
 * mencuri klik lewat `position: fixed` + `z-index: 9999`.
 *
 * Frontend juga menyanitasi ulang (defense in depth), tapi sanitasi
 * frontend bukan pengaman: nilainya sudah sampai ke database kalau
 * backend tak menolak.
 */
describe("settingsUpdateSchema - validasi setting tampilan", () => {
  it("menerima warna hex 6 digit", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "appearance.surface_base", value: "#101418" }],
    });
    expect(result.success).toBe(true);
  });

  it("menerima warna hex huruf besar", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "appearance.surface_elevated", value: "#1A1F22" }],
    });
    expect(result.success).toBe(true);
  });

  it("menolak warna yang tries menyuntik CSS", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [
        { key: "appearance.surface_base", value: "red;} body{display:none}" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("menolak warna dengan panjang hex yang salah", () => {
    for (const value of ["#12345", "#1234567", "rgb(1,2,3)", "transparent"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.surface_deep", value }],
      });
      expect(result.success, `harus menolak ${value}`).toBe(false);
    }
  });

  it("menerima pola yang diizinkan", () => {
    for (const value of ["grid", "dots", "none"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.pattern", value }],
      });
      expect(result.success, `harus menerima ${value}`).toBe(true);
    }
  });

  it("menolak pola di luar daftar", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "appearance.pattern", value: "evil" }],
    });
    expect(result.success).toBe(false);
  });

  it("menerima tema yang diizinkan", () => {
    for (const value of ["dark", "light"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.default_theme", value }],
      });
      expect(result.success, `harus menerima ${value}`).toBe(true);
    }
  });

  it("menolak tema di luar daftar", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "appearance.default_theme", value: "neon" }],
    });
    expect(result.success).toBe(false);
  });

  it("menerima kepekatan pola dalam rentang 0–0.3", () => {
    for (const value of ["0", "0.06", "0.3"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.pattern_opacity", value }],
      });
      expect(result.success, `harus menerima ${value}`).toBe(true);
    }
  });

  it("menolak kepekatan pola di luar rentang", () => {
    for (const value of ["0.31", "1", "9", "-0.1"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.pattern_opacity", value }],
      });
      expect(result.success, `harus menolak ${value}`).toBe(false);
    }
  });

  it("menerima radius dalam rentang 0–64", () => {
    for (const value of ["0", "18", "64"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.radius", value }],
      });
      expect(result.success, `harus menerima ${value}`).toBe(true);
    }
  });

  it("menolak radius di luar rentang dan non-angka", () => {
    for (const value of ["65", "999", "abc", "18px"]) {
      const result = settingsUpdateSchema.safeParse({
        settings: [{ key: "appearance.radius", value }],
      });
      expect(result.success, `harus menolak ${value}`).toBe(false);
    }
  });

  it("menyebut indeks setting yang bermasalah dalam pesan galat", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [
        { key: "appearance.pattern", value: "dots" },
        { key: "appearance.radius", value: "999" },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["settings", 1, "value"]);
    }
  });

  it("tidak menolak setting non-tampilan yangTak ada aturannya", () => {
    const result = settingsUpdateSchema.safeParse({
      settings: [{ key: "site.company_name", value: "SANATA GROUP" }],
    });
    expect(result.success).toBe(true);
  });
});
