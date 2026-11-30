import { describe, expect, it } from "vitest";
import { validateAttach } from "@/services/accountRegistry/service";

/** Basis aturan attach yang sah. */
const DASAR = {
  platform: "INSTAGRAM" as const,
  registryId: "reg-1",
  socialTarget: {
    id: "soc-1",
    platform: "INSTAGRAM",
    ownerId: null,
  },
  automationTarget: null,
};

describe("validateAttach", () => {
  it("menerima tautan yang cocok dan belum dipakai", () => {
    expect(validateAttach(DASAR)).toEqual({ ok: true });
  });

  it("menerima melepas tautan (id target null)", () => {
    expect(
      validateAttach({
        ...DASAR,
        socialTarget: { id: null, platform: null, ownerId: null },
      })
    ).toEqual({ ok: true });
  });

  it("menolak tautan dengan platform tidak cocok", () => {
    // Akun Instagram tak boleh ditautkan ke SocialAccount Threads.
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "THREADS", ownerId: null },
    });
    expect(hasil).toEqual({ ok: false, reason: "PLATFORM_TIDAK_COCOK" });
  });

  it("menolak target yang sudah tertaut ke registry lain", () => {
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: "reg-2" },
    });
    expect(hasil).toEqual({ ok: false, reason: "SUDAH_TERTAUT" });
  });

  it("menerima target yang sudah tertaut ke registry ini sendiri", () => {
    // Menautkan ulang akun yang sama bukan konflik.
    const hasil = validateAttach({
      ...DASAR,
      socialTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: "reg-1" },
    });
    expect(hasil).toEqual({ ok: true });
  });

  it("menolak dua FK yang menunjuk baris legacy yang sama", () => {
    const hasil = validateAttach({
      ...DASAR,
      automationTarget: { id: "soc-1", platform: "INSTAGRAM", ownerId: null },
    });
    expect(hasil).toEqual({ ok: false, reason: "TARGET_SAMA" });
  });

  it("menerima dua FK yang menunjuk baris legacy berbeda", () => {
    const hasil = validateAttach({
      ...DASAR,
      automationTarget: { id: "auto-1", platform: "INSTAGRAM", ownerId: null },
    });
    expect(hasil).toEqual({ ok: true });
  });
});
