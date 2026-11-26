import { describe, expect, it } from "vitest";

/**
 * Smoke test untuk memastikan harness Vitest di backend berfungsi:
 * alias `@` harus bisa mengimpor modul dari `backend/src`.
 */
describe("harness test backend", () => {
  it("bisa mengimpor modul aplikasi lewat alias @", async () => {
    const { scoreRelevance } = await import("@/services/socialTopic.service");
    expect(scoreRelevance("bangun rumah", "bangun")).toBe(20);
  });
});
