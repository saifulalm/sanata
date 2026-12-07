import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const TABS_PATH = join(process.cwd(), "src/components/admin/ProjectTabs.tsx");

/** Daftar segment tab proyek dibaca dari sumber `ProjectTabs.tsx`. */
function readProjectTabSegments(): string[] {
  const isi = readFileSync(TABS_PATH, "utf8");
  return [...isi.matchAll(/segment:\s*"([^"]*)"/g)].map((m) => m[1]);
}

describe("navigasi pengeluaran", () => {
  it("tab Pengeluaran ada di navigasi proyek", () => {
    const segments = readProjectTabSegments();
    expect(segments).toContain("expenses");
  });

  it("tab Pengeluaran berada setelah tab Logbook", () => {
    const segments = readProjectTabSegments();

    const posisiLogbook = segments.indexOf("logbook");
    const posisiExpenses = segments.indexOf("expenses");

    expect(posisiLogbook).toBeGreaterThanOrEqual(0);
    expect(posisiExpenses).toBeGreaterThanOrEqual(0);
    expect(posisiExpenses).toBeGreaterThan(posisiLogbook);
  });
});
