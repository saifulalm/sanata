import { describe, expect, it } from "vitest";
import { buildWatchPayload, deriveWatchTags } from "@/lib/projectMonitorResources";

describe("deriveWatchTags", () => {
  it("menggabungkan kata multi-word menjadi satu tag", () => {
    expect(deriveWatchTags("bangun rumah")).toContain("bangunrumah");
  });

  it("memotong kata pendek di bawah 3 huruf", () => {
    expect(deriveWatchTags("di rumah")).not.toContain("di");
  });

  it("menormalisasi huruf besar dan tanda baca", () => {
    const tags = deriveWatchTags("Renovasi & Gambar!");
    expect(tags).toContain("renovasi");
    for (const tag of tags) {
      expect(tag).toMatch(/^[a-z0-9]+$/);
    }
  });

  it("mengembalikan daftar kosong untuk kata kunci kosong", () => {
    expect(deriveWatchTags("   ")).toEqual([]);
  });

  /**
   * PARITAS DENGAN BACKEND.
   *
   * `deriveWatchTags()` di frontend harus mengulang persis
   * `deriveTags()` backend (`backend/src/services/projectMonitor/signals.ts`).
   * Nilai di bawah diambil dari keluaran backend — kalau backend berubah,
   * tabel ini harus ikut diperbarui (dan failing test ini yang
   * memberi tahu).
   */
  const PARITAS: Array<[string, string[]]> = [
    ["bangun rumah", ["bangunrumah", "bangun", "rumah"]],
    ["renovasi kamar", ["renovasikamar", "renovasi", "kamar"]],
    ["Renovasi & Gambar!", ["renovasigambar", "renovasi", "gambar"]],
    ["di rumah", ["dirumah", "rumah"]],
    ["#bangunrumah", ["bangunrumah"]],
    ["bangun rumah 2 lantai", ["bangunrumah2lantai", "bangun", "rumah", "lantai"]],
  ];

  for (const [keyword, diharapkan] of PARITAS) {
    it(`mengulang keluaran backend untuk "${keyword}"`, () => {
      expect(deriveWatchTags(keyword)).toEqual(diharapkan);
    });
  }
});

describe("buildWatchPayload", () => {
  it("menormalisasi handle Instagram (buang @, lowercase, filter tak valid)", () => {
    const payload = buildWatchPayload({
      name: "Bangun rumah",
      keyword: "bangun rumah",
      instagramHandles: ["@Sanata, ,!!"],
    });
    expect(payload.instagramHandles).toEqual(["sanata"]);
  });
});
