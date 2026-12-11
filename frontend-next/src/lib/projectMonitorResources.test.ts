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
