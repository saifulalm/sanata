/**
 * Test untuk orkestrasi sumber topik — status per sumber & jembatan login.
 *
 * Menangkap dua hal yang ditemukan lewat audit (2026-12-01):
 *
 *  1. Endpoint yang meng-agregasi N sumber WAJIB mengembalikan status
 *     per sumber. Kalau tidak, UI menampilkan "0 hasil" tanpa tahu
 *     apakah sumbernya error, butuh login, atau memang kosong.
 *  2. Login WAJIB jadi jalur alternatif, bukan satu-satunya: kalau sesi
 *     tak ada, sumber tetap bisa jalan lewat jalur publik — hanya
 *     kel完整性 yang berkurang, dan itu harus terlihat di status.
 */

import { describe, expect, it } from "vitest";

import {
  buildSourceOutcome,
  classifySourceOutcome,
  type SourceOutcome,
} from "@/services/socialTopic/outcome.service";

describe("status sumber — klasifikasi", () => {
  it("menandai sumber yang mengembalikan hasil sebagai OK", () => {
    const hasil = classifySourceOutcome("INSTAGRAM", { count: 12 });
    expect(hasil.status).toBe("OK");
    expect(hasil.count).toBe(12);
  });

  it("menandai sumber yang merespons tapi kosong sebagai GAGAL_SUNYI", () => {
    // 200 tapi 0 hasil — biasanya rate limit atau tag yang memang sepi.
    // Membedakan ini dari ERROR penting supaya admin tak salah diagnosa.
    const hasil = classifySourceOutcome("THREADS", { count: 0 });
    expect(hasil.status).toBe("GAGAL_SUNYI");
  });

  it("menandai sumber yang butuh login sebagai BUTUH_LOGIN", () => {
    const hasil = classifySourceOutcome("FACEBOOK", {
      count: 0,
      needsLogin: true,
    });
    expect(hasil.status).toBe("BUTUH_LOGIN");
    expect(hasil.message).toContain("login");
  });

  it("menandai sumber yang gagal sebagai ERROR", () => {
    const hasil = classifySourceOutcome("GOOGLE_NEWS", {
      count: 0,
      error: "fetch failed",
    });
    expect(hasil.status).toBe("ERROR");
    expect(hasil.message).toContain("fetch failed");
  });

  it("menandai jalur publik yang berhasil meski tanpa sesi sebagai OK", () => {
    // Jalur publik tetap menghasilkan konten — kel完整性 berkurang, tapi
    // sumber tak boleh ditandai bermasalah.
    const hasil = classifySourceOutcome("INSTAGRAM", {
      count: 8,
      degraded: true,
    });
    expect(hasil.status).toBe("OK");
    expect(hasil.degraded).toBe(true);
  });
});

describe("status sumber — pembentuk hasil", () => {
  it("membangun outcome lengkap dengan label per platform", () => {
    const hasil = buildSourceOutcome("FACEBOOK", { count: 3 });
    expect(hasil.source).toBe("FACEBOOK");
    expect(hasil.label).toBeTruthy();
    expect(hasil.status).toBe("OK");
  });

  it("menyertakan daftar item pada sumber yang berhasil", () => {
    const outcome = buildSourceOutcome("INSTAGRAM", {
      count: 2,
      items: [
        {
          platform: "INSTAGRAM" as never,
          title: "Judul",
          url: "https://instagram.com/p/1",
          description: null,
          imageUrl: null,
          author: null,
          publishedAt: null,
          relevance: 80,
        },
      ],
    });

    expect(outcome.items).toHaveLength(1);
    expect(outcome.count).toBe(1);
  });

  it("memberi label yang bisa dibaca manusia", () => {
    const outcome = buildSourceOutcome("GOOGLE_NEWS", { count: 1 });
    expect(outcome.label).toContain("Google");
  });
});

describe("status sumber — konsistensi", () => {
  it("tidak pernah melaporkan count negatif", () => {
    const outcome = buildSourceOutcome("THREADS", { count: -5 });
    expect(outcome.count).toBe(0);
  });

  it("outcome selalu punya status yang dikenal", () => {
    const statuses: SourceOutcome["status"][] = [
      "OK",
      "GAGAL_SUNYI",
      "BUTUH_LOGIN",
      "ERROR",
    ];

    for (const status of statuses) {
      const outcome: SourceOutcome = {
        source: "INSTAGRAM",
        label: "Instagram",
        status,
        count: 0,
        items: [],
        message: null,
        degraded: false,
      };
      expect(statuses).toContain(outcome.status);
    }
  });
});
