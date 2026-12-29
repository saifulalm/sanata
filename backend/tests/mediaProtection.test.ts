import { describe, expect, it, beforeEach, vi } from "vitest";
import sharp from "sharp";
import {
  MEDIA_PROTECTION_DEFAULTS,
  applyMediaProtection,
  buildMediaHeaders,
  resetMediaProtectionSettingsCache,
  shouldBlockHotlink,
} from "@/lib/mediaProtection";

/**
 * Proteksi media publik.
 *
 * Fokus pengujian: lapisan SERVER. Proteksi client-side (klik-kanan/drag)
 * sudah ada sebelumnya dan mudah dilewati; yang diuji di sini adalah
 * bagian yang benar-benar bicara dengan server — watermark, batas
 * resolusi, strip metadata, dan anti-hotlink.
 */

// Mock prisma supaya modul proteksi bisa diuji tanpa database.
const settingsRows: Array<{ key: string; value: string }> = [];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    siteSetting: {
      findMany: async () => settingsRows.map((r) => ({ ...r })),
    },
  },
}));

function setSetting(key: string, value: string) {
  const existing = settingsRows.find((r) => r.key === key);
  if (existing) existing.value = value;
  else settingsRows.push({ key, value });
}

describe("applyMediaProtection", () => {
  beforeEach(() => {
    settingsRows.length = 0;
    resetMediaProtectionSettingsCache();
  });

  it("mencap watermark ke dalam piksel gambar", async () => {
    const input = await sharp({
      create: { width: 400, height: 300, channels: 3, background: "#808080" },
    })
      .jpeg()
      .toBuffer();

    const result = await applyMediaProtection(input, "image/jpeg");

    expect(result.watermarked).toBe(true);

    // Bukti watermark benar-benar ada: piksel berubah, bukan berkas yang sama.
    const before = await sharp(input).raw().toBuffer();
    const after = await sharp(result.buffer).raw().toBuffer();
    let changed = 0;
    for (let i = 0; i < Math.min(before.length, after.length); i += 3) {
      if (Math.abs(before[i] - after[i]) > 10) changed++;
    }
    expect(changed).toBeGreaterThan(100);
  });

  it("membatasi lebar gambar pada max_width", async () => {
    setSetting("media.max_width", "800");

    const input = await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: "#404040" },
    })
      .jpeg()
      .toBuffer();

    const result = await applyMediaProtection(input, "image/jpeg");
    const meta = await sharp(result.buffer).metadata();

    expect(meta.width).toBe(800);
    // Rasio aspek tetap terjaga.
    expect(meta.height).toBe(Math.round((2000 / 3000) * 800));
  });

  it("membuang metadata EXIF dari berkas hasil", async () => {
    const input = await sharp({
      create: { width: 200, height: 200, channels: 3, background: "#222222" },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Make: "Canon", Model: "EOS R5" } } })
      .toBuffer();

    expect((await sharp(input).metadata()).exif).toBeDefined();

    const result = await applyMediaProtection(input, "image/jpeg");
    const meta = await sharp(result.buffer).metadata();

    // EXIF tidak boleh ikut ke publik — GPS & model kamera adalah data pribadi.
    expect(meta.exif).toBeUndefined();
  });

  it("meneruskan berkas apa adanya bila proteksi dimatikan", async () => {
    setSetting("media.protect_images", "false");

    const input = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#123456" },
    })
      .jpeg()
      .toBuffer();

    const result = await applyMediaProtection(input, "image/jpeg");

    expect(result.watermarked).toBe(false);
    expect(result.buffer).toBe(input);
  });

  it("membiarkan GIF utuh agar animasinya tidak rusak", async () => {
    const input = await sharp({
      create: { width: 100, height: 100, channels: 3, background: "#333333" },
    })
      .gif()
      .toBuffer();

    const result = await applyMediaProtection(input, "image/gif");

    expect(result.watermarked).toBe(false);
    expect(result.buffer).toBe(input);
  });

  it("mempertahankan berkas asli bila proses proteksi gagal", async () => {
    const notAnImage = Buffer.from("ini bukan gambar sama sekali");

    const result = await applyMediaProtection(notAnImage, "image/jpeg");

    // Unggahan admin tidak boleh hilang karena watermark gagal.
    expect(result.buffer).toBe(notAnImage);
    expect(result.watermarked).toBe(false);
  });

  it("menghormati saklar watermark terpisah", async () => {
    setSetting("media.watermark_enabled", "false");

    const input = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#777777" },
    })
      .jpeg()
      .toBuffer();

    const result = await applyMediaProtection(input, "image/jpeg");

    expect(result.watermarked).toBe(false);
  });
});

describe("shouldBlockHotlink", () => {
  it("menolak permintaan yang ditandai cross-site", () => {
    expect(shouldBlockHotlink({ headers: { "sec-fetch-site": "cross-site" } })).toBe(true);
  });

  it("menerima permintaan same-origin dan same-site", () => {
    expect(shouldBlockHotlink({ headers: { "sec-fetch-site": "same-origin" } })).toBe(false);
    expect(shouldBlockHotlink({ headers: { "sec-fetch-site": "same-site" } })).toBe(false);
    expect(shouldBlockHotlink({ headers: { "sec-fetch-site": "none" } })).toBe(false);
  });

  it("menerima permintaan tanpa header fetch (klien non-browser)", () => {
    expect(shouldBlockHotlink({ headers: {} })).toBe(false);
  });

  it("menolak referer dari domain lain saat Sec-Fetch-Site tidak ada", () => {
    expect(
      shouldBlockHotlink({
        headers: { referer: "https://pencuri.example.com/halaman", host: "localhost:5000" },
      })
    ).toBe(true);
  });

  it("menerima referer dari host yang sama", () => {
    expect(
      shouldBlockHotlink({
        headers: { referer: "https://localhost:5000/galeri", host: "localhost:5000" },
      })
    ).toBe(false);
  });

  it("tidak menganggap referer rusak sebagai hotlink", () => {
    expect(shouldBlockHotlink({ headers: { referer: "bukan-url", host: "localhost:5000" } })).toBe(
      false
    );
  });
});

describe("buildMediaHeaders", () => {
  it("menyasang header anti-indeks dan anti-hotlink saat proteksi aktif", () => {
    const headers = buildMediaHeaders("image/jpeg", {
      ...MEDIA_PROTECTION_DEFAULTS,
      enabled: true,
      hotlink: true,
    });

    expect(headers["Cross-Origin-Resource-Policy"]).toBe("same-origin");
    expect(headers["X-Robots-Tag"]).toContain("noimageindex");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Content-Disposition"]).toContain("inline");
    // Cache harus privat — kalau `public`, proxy/CDN bisa melayani salinan
    // tanpa menyentuh backend dan pemeriksaan anti-hotlink dilewati.
    expect(headers["Cache-Control"]).toContain("private");
    expect(headers["Cache-Control"]).not.toContain("public");
  });

  it("tidak memasang CORP bila hotlink dimatikan", () => {
    const headers = buildMediaHeaders("image/jpeg", {
      ...MEDIA_PROTECTION_DEFAULTS,
      enabled: true,
      hotlink: false,
    });

    expect(headers["Cross-Origin-Resource-Policy"]).toBeUndefined();
  });

  it("memakai nama berkas generik agar nama asli tidak bocor", () => {
    const headers = buildMediaHeaders("image/png", MEDIA_PROTECTION_DEFAULTS);
    expect(headers["Content-Disposition"]).toBe('inline; filename="media.png"');
  });
});
