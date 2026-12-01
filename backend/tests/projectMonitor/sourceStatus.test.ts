import { describe, expect, it } from "vitest";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import { mergeSourceOutcomes } from "@/services/projectMonitor/sourceStatus";
import type { ProjectSourceOutcome } from "@/services/projectMonitor/types";

/**
 * Outcome hasil run terakhir — bentuk sama dengan yang disimpan di
 * `ProjectWatch.lastOutcomes`.
 */
const OUTCOME_RUN: ProjectSourceOutcome[] = [
  { label: "Threads #bangunrumah", platform: "THREADS", status: "OK", itemCount: 12 },
  {
    label: "Instagram (profil & komentar)",
    platform: "INSTAGRAM",
    status: "GAGAL_SUNYI",
    itemCount: 0,
    message: "Tidak ada item yang bisa diambil dari Instagram.",
  },
];

describe("mergeSourceOutcomes", () => {
  it(" selalu memuat sumber yang diblokir, apa pun hasil run", () => {
    const merged = mergeSourceOutcomes(OUTCOME_RUN);
    const platforms = merged.map((row) => row.platform);
    expect(platforms).toContain("FACEBOOK");
    expect(platforms).toContain("REDDIT");
    expect(platforms).toContain("PINTEREST");
    expect(platforms).toContain("TIKTOK");
  });

  it(" memuat sumber aktif beserta jumlah itemnya", () => {
    const merged = mergeSourceOutcomes(OUTCOME_RUN);
    const threads = merged.find((row) => row.platform === "THREADS");
    expect(threads).toBeDefined();
    expect(threads?.status).toBe("OK");
    expect(threads?.itemCount).toBe(12);
  });

  it(" menampilkan sumber aktif yang belum pernah dijalankan", () => {
    const merged = mergeSourceOutcomes(null);
    const threads = merged.find((row) => row.platform === "THREADS");
    expect(threads).toBeDefined();
    expect(threads?.status).toBe("BELUM_DIJALANKAN");
    expect(threads?.itemCount).toBe(0);
    // Pesan wajib ada agar tak ada sumber tanpa penjelasan.
    expect(threads?.message).toBeTruthy();
  });

  it(" tak menggandakan sumber yang sama", () => {
    const merged = mergeSourceOutcomes(OUTCOME_RUN);
    const unik = new Set(merged.map((row) => row.platform));
    expect(unik.size).toBe(merged.length);
  });

  it(" tak pernah menimpa sumber yang diblokir dengan hasil run", () => {
    // Instagram (profil) adalah platform berbeda dari Instagram hashtag
    // yang diblokir — keduanya wajib tampil.
    const merged = mergeSourceOutcomes(OUTCOME_RUN);
    const hashtag = merged.find((row) => row.platform === "INSTAGRAM_HASHTAG");
    const profil = merged.find((row) => row.platform === "INSTAGRAM");
    expect(hashtag?.status).toBe("TIDAK_TERSEDIA");
    expect(profil?.status).toBe("GAGAL_SUNYI");
  });

  it(" outcome sumber diblokir tetap utuh", () => {
    const merged = mergeSourceOutcomes(null);
    const blokir = merged.filter((row) =>
      blockedOutcomes().some((b) => b.platform === row.platform)
    );
    expect(blokir.length).toBe(blockedOutcomes().length);
    for (const row of blokir) {
      expect(row.message).toBeTruthy();
    }
  });
});
