import { describe, expect, it } from "vitest";
import { researchPromoteSchema } from "@/validators/socialResearch.validator";

describe("researchPromoteSchema", () => {
  it("menerima keyword minimal 2 karakter", () => {
    const hasil = researchPromoteSchema.parse({ keyword: "bangun rumah" });
    expect(hasil.keyword).toBe("bangun rumah");
  });

  it("menolak keyword kosong", () => {
    expect(() => researchPromoteSchema.parse({ keyword: "" })).toThrow();
  });

  it("menolak keyword terlalu pendek", () => {
    expect(() => researchPromoteSchema.parse({ keyword: "b" })).toThrow();
  });

  it("menerima daftar id sumber", () => {
    const hasil = researchPromoteSchema.parse({
      keyword: "bangun rumah",
      sourceIds: ["sumber-1", "sumber-2"],
    });
    expect(hasil.sourceIds).toHaveLength(2);
  });

  it("menolak daftar id sumber yang kelewat banyak", () => {
    const hasil = researchPromoteSchema.safeParse({
      keyword: "bangun rumah",
      sourceIds: Array.from({ length: 31 }, (_, i) => `s${i}`),
    });
    expect(hasil.success).toBe(false);
  });
});
