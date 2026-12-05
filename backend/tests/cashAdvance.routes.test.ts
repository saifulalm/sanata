import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROUTES_PATH = join(__dirname, "../src/routes/cashAdvance.routes.ts");
const INDEX_PATH = join(__dirname, "../src/routes/index.ts");

describe("rute cash advance", () => {
  it("file rute ada dan mendaftarkan endpoint alur", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    expect(isi).toContain('router.post("/:id/submit"');
    expect(isi).toContain('router.post("/:id/review"');
    expect(isi).toContain('router.post("/:id/disburse"');
    expect(isi).toContain('router.post("/:id/cancel"');
  });

  it("rute statis didaftarkan sebelum rute ber-parameter", () => {
    const isi = readFileSync(ROUTES_PATH, "utf8");
    const posisiParameter = isi.indexOf('router.get("/:id"');
    const posisiList = isi.indexOf('router.get("/"');
    expect(posisiList).toBeGreaterThanOrEqual(0);
    expect(posisiParameter).toBeGreaterThan(posisiList);
  });

  it("didaftarkan di router utama", () => {
    const isi = readFileSync(INDEX_PATH, "utf8");
    expect(isi).toContain('router.use("/cash-advances", cashAdvanceRoutes)');
  });
});
