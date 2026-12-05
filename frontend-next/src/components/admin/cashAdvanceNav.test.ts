import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { navGroups } from "./navRegistry";

// Frontend Next.js = ESM dan test berjalan di lingkungan jsdom, jadi
// `import.meta.url` bukan URL skema `file`. Path berkas sumber dibaca dari
// root workspace frontend — sama seperti `navRegistry.test.ts`.
const TABS_PATH = join(process.cwd(), "src/components/admin/ProjectTabs.tsx");

/**
 * Daftar tab proyek dibaca dari sumber `ProjectTabs.tsx`.
 *
 * `TABS` di berkas itu tidak diekspor (hanya dipakai di dalam komponen),
 * jadi urutan segment diambil dari teks sumber. Yang diperiksa bukan
 * keberadaan string, melainkan POSISI segment dalam larik — syarat yang
 * diminta brief: tab Cash Advance harus berada SETELAH tab Pengajuan.
 */
function readProjectTabSegments(): string[] {
  const isi = readFileSync(TABS_PATH, "utf8");
  return [...isi.matchAll(/segment:\s*"([^"]*)"/g)].map((m) => m[1]);
}

describe("navigasi cash advance", () => {
  it("menu Cash Advance ada di grup Proyek", () => {
    const grupProyek = navGroups.find((group) => group.label === "Proyek");
    expect(grupProyek).toBeDefined();

    const item = grupProyek?.items.find((i) => i.href === "/admin/cash-advances");
    expect(item).toBeDefined();
    expect(item?.label).toBe("Cash Advance (DBM)");
  });

  it("menu Cash Advance berada setelah menu Pengajuan di grup Proyek", () => {
    const grupProyek = navGroups.find((group) => group.label === "Proyek");
    const hrefs = grupProyek?.items.map((item) => item.href) ?? [];

    const posisiPengajuan = hrefs.indexOf("/admin/submissions");
    const posisiCashAdvance = hrefs.indexOf("/admin/cash-advances");

    // Kedua menu harus benar-benar ada, kalau tidak perbandingan posisi
    // jadi sia-sia (index -1 tak bisa dibandingkan dengan index valid).
    expect(posisiPengajuan).toBeGreaterThanOrEqual(0);
    expect(posisiCashAdvance).toBeGreaterThanOrEqual(0);
    expect(posisiCashAdvance).toBeGreaterThan(posisiPengajuan);
  });

  it("tab Cash Advance ada di navigasi proyek", () => {
    const segments = readProjectTabSegments();
    expect(segments).toContain("cash-advances");
  });

  it("tab Cash Advance berada setelah tab Pengajuan", () => {
    const segments = readProjectTabSegments();

    const posisiPengajuan = segments.indexOf("submissions");
    const posisiCashAdvance = segments.indexOf("cash-advances");

    expect(posisiPengajuan).toBeGreaterThanOrEqual(0);
    expect(posisiCashAdvance).toBeGreaterThanOrEqual(0);
    expect(posisiCashAdvance).toBeGreaterThan(posisiPengajuan);
  });
});
