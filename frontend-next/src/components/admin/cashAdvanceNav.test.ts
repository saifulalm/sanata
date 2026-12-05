import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Frontend Next.js = ESM dan test berjalan di lingkungan jsdom, jadi
// `import.meta.url` bukan URL skema `file`. Path berkas sumber dibaca dari
// root workspace frontend — sama seperti `navRegistry.test.ts`.
const NAV_PATH = join(process.cwd(), "src/components/admin/navRegistry.ts");
const TABS_PATH = join(process.cwd(), "src/components/admin/ProjectTabs.tsx");

describe("navigasi cash advance", () => {
  it("menu Cash Advance ada di grup Proyek", () => {
    const isi = readFileSync(NAV_PATH, "utf8");
    expect(isi).toContain('href: "/admin/cash-advances"');
    expect(isi).toContain('label: "Cash Advance (DBM)"');
  });

  it("tab Cash Advance ada di navigasi proyek", () => {
    const isi = readFileSync(TABS_PATH, "utf8");
    expect(isi).toContain('segment: "cash-advances"');
  });
});
