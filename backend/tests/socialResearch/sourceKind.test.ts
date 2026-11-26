import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Guard untuk field `sourceKind` dan FK lead ke kontak.
 *
 * `ResearchItem.source` adalah LABEL tampilan (mis. "#bangunrumah" atau URL
 * feed), bukan identitas sumber. Kalau label itu dipakai sebagai `platform`
 * lead, dedup lintas sumber tak pernah terjadi. Karena itu tiap item wajib
 * membawa `sourceKind`.
 */
const ROOT = join(__dirname, "../..");
const TYPES_PATH = join(ROOT, "src/services/socialResearch/types.ts");
const SCHEMA_PATH = join(ROOT, "prisma/schema.prisma");

describe("ResearchItem.sourceKind", () => {
  const types = readFileSync(TYPES_PATH, "utf-8");

  it("ResearchItem mewajibkan field sourceKind", () => {
    expect(types).toMatch(/sourceKind:\s*ResearchSourceKind;/);
  });

  it("kelima fetcher mengisi sourceKind", () => {
    const fetchers = ["bingNews", "mastodon", "rssFeed", "telegram", "youtube"];
    for (const fetcher of fetchers) {
      const source = readFileSync(
        join(ROOT, `src/services/socialResearch/fetchers/${fetcher}.ts`),
        "utf-8"
      );
      expect(source).toMatch(/sourceKind:\s*"[A-Z_]+"/);
    }
  });
});

describe("FK lead ke kontak marketing", () => {
  const schema = readFileSync(SCHEMA_PATH, "utf-8");

  it("ScrapedLeadProfile punya marketingContactId yang bukan @unique", () => {
    // Bukan @unique: satu kontak bisa mewakili banyak prospek.
    expect(schema).toMatch(/marketingContactId\s+String\?/);
    expect(schema).not.toMatch(/marketingContactId\s+String\?\s+@unique/);
  });

  it("ada back-relation di MarketingContact", () => {
    expect(schema).toMatch(/researchLeads\s+ScrapedLeadProfile\[\]/);
  });

  it("ada indeks pada marketingContactId", () => {
    expect(schema).toMatch(/@@index\(\[marketingContactId\]\)/);
  });
});
