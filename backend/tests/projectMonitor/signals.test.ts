import { describe, expect, it } from "vitest";
import { normalizeHandle, deriveTags, extractLocation, analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

describe("normalizeHandle", () => {
  it(" membuang tanda @ di depan", () => {
    expect(normalizeHandle("@sudutsipil")).toBe("sudutsipil");
  });

  it(" menggabungkan handle yang ditulis dua kali (@a@a)", () => {
    expect(normalizeHandle("@dony@architecture")).toBe("donyarchitecture");
  });

  it(" membuang sufiks /post/<id> dari URL profil", () => {
    expect(normalizeHandle("@sarhid17/post/DgMLempEiaq")).toBe("sarhid17");
  });

  it(" mengembalikan null untuk handle kosong", () => {
    expect(normalizeHandle("@")).toBeNull();
    expect(normalizeHandle(null)).toBeNull();
  });
});

describe("deriveTags", () => {
  it(" mengubah frasa ber-spasi menjadi tag tanpa spasi", () => {
    expect(deriveTags("bangun rumah")).toContain("bangunrumah");
  });

  it(" mengembalikan tag lowercase", () => {
    expect(deriveTags("BangunRumah")).toContain("bangunrumah");
  });

  it(" membuang karakter yang tak sah untuk URL tag", () => {
    for (const tag of deriveTags("renovasi & gambar!")) {
      expect(tag).toMatch(/^[a-z0-9_]+$/);
    }
  });
});

describe("analyzeSignal", () => {
  it(" memberi HOT_LEAD untuk orang yang mengunggah progres renovasi", () => {
    const hasil = analyzeSignal("Progress renovasi kamar sudah jadi, sekarang ganti atap");
    expect(hasil.intentLabel).toBe("HOT_LEAD");
    expect(hasil.intentScore).toBeGreaterThanOrEqual(60);
  });

  it(" mendeteksi peran PEMILIK_PROYEK", () => {
    const hasil = analyzeSignal("Renovasi rumah saya, budget 350 juta");
    expect(hasil.role).toBe("PEMILIK_PROYEK");
  });

  it(" mendeteksi peran KONTRAKTOR", () => {
    const hasil = analyzeSignal("Jasa bangun rumah borongan, kami terima bangun se-Indonesia");
    expect(hasil.role).toBe("KONTRAKTOR");
  });

  it(" mendeteksi peran MATERIAL", () => {
    const hasil = analyzeSignal("Distributor material, harga semen ready stok");
    expect(hasil.role).toBe("MATERIAL");
  });

  it(" memberi ASKING_INFO untuk orang yang minta estimasi biaya", () => {
    const hasil = analyzeSignal("Mau bangun 2 rumah, biayanya berapa ya?");
    expect(hasil.intentLabel).toBe("ASKING_INFO");
  });

  it(" mengekstrak lokasi", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di Sleman, budget 400 juta");
    expect(hasil.locationText).toBe("sleman");
  });

  it(" tidak memberi lokasi untuk frasa umum", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di rumah");
    expect(hasil.locationText).toBeNull();
  });
});

describe("isProjectSignal", () => {
  it(" menolak artikel berita umum", () => {
    expect(isProjectSignal("10 tips bangun rumah murah untuk pemula")).toBe(false);
  });

  it(" menerima orang yang sedang mengerjakan proyek", () => {
    expect(isProjectSignal("Sudah pondasi nih, minggu depan ngecor")).toBe(true);
  });

  it(" menerima orang yang punya rencana konkret", () => {
    expect(isProjectSignal("Rencana renovasi dapur, budget 50 juta")).toBe(true);
  });
});
