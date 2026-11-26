import { describe, expect, it } from "vitest";
import {
  normalizeLeadPlatform,
  normalizeLeadUsername,
  planPromotion,
} from "@/services/socialResearch/leadBridge/plan";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Item riset dari Mastodon — sumber yang boleh dipromosikan. */
const MASTODON: ResearchItem = {
  url: "https://mastodon.social/@budi/1",
  title: "Bangun rumah 2 lantai",
  description: "Butuh estimasi biaya",
  author: "budi",
  imageUrl: null,
  publishedAt: new Date("2026-11-01T00:00:00Z"),
  relevance: 80,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG",
};

/** Item dari feed RSS dengan penulis bernama orang. */
const RSS: ResearchItem = {
  ...MASTODON,
  url: "https://contoh.id/artikel",
  author: "Siti Aminah",
  source: "Blog Konstruksi",
  sourceKind: "RSS_FEED",
};

describe("normalizeLeadPlatform", () => {
  it("memetakan MASTODON_TAG menjadi MASTODON", () => {
    expect(normalizeLeadPlatform("MASTODON_TAG")).toBe("MASTODON");
  });

  it("memetakan RSS_FEED menjadi RSS", () => {
    expect(normalizeLeadPlatform("RSS_FEED")).toBe("RSS");
  });

  it("memetakan TELEGRAM_CHANNEL menjadi TELEGRAM", () => {
    expect(normalizeLeadPlatform("TELEGRAM_CHANNEL")).toBe("TELEGRAM");
  });

  it("memetakan YOUTUBE_CHANNEL menjadi YOUTUBE", () => {
    expect(normalizeLeadPlatform("YOUTUBE_CHANNEL")).toBe("YOUTUBE");
  });

  it("memetakan BING_NEWS menjadi BING_NEWS", () => {
    expect(normalizeLeadPlatform("BING_NEWS")).toBe("BING_NEWS");
  });
});

describe("normalizeLeadUsername", () => {
  it("membuang tanda @ di depan", () => {
    expect(normalizeLeadUsername("@budi")).toBe("budi");
  });

  it("membuang tanda # di depan", () => {
    expect(normalizeLeadUsername("#bangunrumah")).toBe("bangunrumah");
  });

  it("memangkas spasi", () => {
    expect(normalizeLeadUsername("  budi  ")).toBe("budi");
  });
});

describe("planPromotion", () => {
  it("mempromosikan item Mastodon", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0]).toMatchObject({
      platform: "MASTODON",
      username: "budi",
      whatsapp: null,
    });
  });

  it("mempromosikan item RSS yang penulisnya ada", () => {
    const plan = planPromotion({ items: [RSS], keyword: "bangun rumah" });
    expect(plan.leads).toHaveLength(1);
    expect(plan.leads[0].username).toBe("Siti Aminah");
  });

  it("melewati item tanpa penulis dan melaporkannya", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
    expect(plan.skipped[0].reason).toBe("NO_AUTHOR");
  });

  it("melewati item dari channel Telegram", () => {
    // author-nya nama channel — sama untuk semua item — bukan orang.
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "TELEGRAM_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari channel YouTube", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "YOUTUBE_CHANNEL", author: "@sanata" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati item dari Bing News", () => {
    const plan = planPromotion({
      items: [{ ...MASTODON, sourceKind: "BING_NEWS", author: "Antara" }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NOT_PROMOTABLE).toBe(1);
  });

  it("melewati RSS tanpa creator", () => {
    const plan = planPromotion({
      items: [{ ...RSS, author: null }],
      keyword: "bangun rumah",
    });
    expect(plan.skipCounts.NO_AUTHOR).toBe(1);
  });

  it("menggabungkan item duplikat dari sumber sama jadi satu lead", () => {
    const plan = planPromotion({
      items: [MASTODON, { ...MASTODON, url: "https://mastodon.social/@budi/2" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads).toHaveLength(1);
  });

  it("menyimpan cuplikan konteks sebagai bahan sapaan", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads[0].contextSnippet).toBeTruthy();
  });

  it("normalisasi nomor telepon dari contactText ke format kanonik", () => {
    const plan = planPromotion({
      items: [
        {
          ...MASTODON,
          contactText: "WA +62 812-3456-7890",
        },
      ],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBe("6281234567890");
  });

  it("mengambil nomor dari bio profil penulis", () => {
    // Bio profil adalah kontak yang dipublikasikan penulis sendiri — sah
    // jadi sumber kontak (bukan isi artikel).
    const plan = planPromotion({
      items: [{ ...MASTODON, bioText: "Kontraktor. WA 0812-3456-7890" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBe("6281234567890");
  });

  it("tidak memindai isi artikel untuk mencari kontak", () => {
    // Nomor di deskripsi artikel milik redaksi, bukan penulis prospek.
    const plan = planPromotion({
      items: [{ ...MASTODON, description: "Hubungi redaksi 0812-9999-0000" }],
      keyword: "bangun rumah",
    });
    expect(plan.leads[0].whatsapp).toBeNull();
  });

  it("menghasilkan rencana kosong bila tak ada item", () => {
    const plan = planPromotion({ items: [], keyword: "bangun" });
    expect(plan.leads).toHaveLength(0);
    expect(plan.skipped).toHaveLength(0);
  });

  it("menyimpan keyword yang dipakai pada rencana", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.keyword).toBe("bangun rumah");
  });

  it("menyimpan sumber item pada lead untuk keperluan audit", () => {
    const plan = planPromotion({ items: [MASTODON], keyword: "bangun rumah" });
    expect(plan.leads[0].sourceUrl).toBe(MASTODON.url);
    expect(plan.leads[0].sourceKind).toBe("MASTODON_TAG");
  });

  it("cuplikan konteks tak mengulang isi yang sama dua kali", () => {
    // Mastodon: `title` = 200 char pertama dari teks, `description` = 500
    // char pertama dari teks yang SAMA. Kalau keduanya dirangkai, cuplikan
    // jadi memuat teks yang sama dua kali — bahan sapaan jadi jelek.
    const plan = planPromotion({
      items: [
        {
          ...MASTODON,
          title: "Bangun rumah 2 lantai",
          description: "Bangun rumah 2 lantai — butuh estimasi biaya konstruksi",
        },
      ],
      keyword: "bangun rumah",
    });

    const cuplikan = plan.leads[0].contextSnippet ?? "";
    expect(cuplikan).not.toContain("Bangun rumah 2 lantai — Bangun rumah 2 lantai");
    expect(cuplikan).toContain("Bangun rumah 2 lantai");
    expect(cuplikan).toContain("butuh estimasi biaya konstruksi");
  });
});
