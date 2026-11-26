import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResearchItem } from "@/services/socialResearch/types";

/**
 * Test eksekutor bridging dengan Prisma yang di-mock — tanpa database.
 *
 * Yang diuji (Review Focus Plan 2):
 * - #2 — tiga format nomor berbeda jadi SATU kontak, bukan tiga.
 * - #3 — kontak yang sudah ada: catatan admin tak terhapus, tag lama tak
 *       hilang, skor tak turun, nama tak berubah.
 */

/**
 * Mock Prisma di-hoist bersama `vi.hoisted` — `vi.mock` dipindahkan ke
 * atas file, sehingga variabel biasa belum terinisialisasi saat factory
 * dijalankan.
 */
const mocks = vi.hoisted(() => ({
  marketingContactFindFirst: vi.fn(),
  marketingContactFindMany: vi.fn(),
  marketingContactFindUnique: vi.fn(),
  marketingContactCreate: vi.fn(),
  marketingContactUpdate: vi.fn(),
  leadFindUnique: vi.fn(),
  leadUpsert: vi.fn(),
}));

const marketingContactFindFirst = mocks.marketingContactFindFirst;
const marketingContactFindMany = mocks.marketingContactFindMany;
const marketingContactFindUnique = mocks.marketingContactFindUnique;
const marketingContactCreate = mocks.marketingContactCreate;
const marketingContactUpdate = mocks.marketingContactUpdate;
const leadFindUnique = mocks.leadFindUnique;
const leadUpsert = mocks.leadUpsert;

vi.mock("@/lib/prisma", () => ({
  prisma: {
    marketingContact: {
      findFirst: mocks.marketingContactFindFirst,
      findMany: mocks.marketingContactFindMany,
      findUnique: mocks.marketingContactFindUnique,
      create: mocks.marketingContactCreate,
      update: mocks.marketingContactUpdate,
    },
    scrapedLeadProfile: {
      findUnique: mocks.leadFindUnique,
      upsert: mocks.leadUpsert,
    },
  },
}));

import { promoteResearchLeads } from "@/services/socialResearch/leadBridge/service";

/**
 * Item Mastodon dengan kontak di bio profil.
 *
 * Teksnya sengaja memakai kata kunci intensi panas ("butuh", "mau beli")
 * supaya klasifikasi lead-nya `HOT_LEAD`.
 */
const ITEM_MASTODON: ResearchItem = {
  url: "https://mastodon.social/@budi/1",
  title: "Bangun rumah 2 lantai",
  description: "Butuh estimasi biaya, mau beli paket lengkap",
  author: "budi",
  imageUrl: null,
  publishedAt: new Date("2026-11-01T00:00:00Z"),
  relevance: 80,
  source: "#bangunrumah",
  sourceKind: "MASTODON_TAG",
  bioText: "Kontraktor. WA 0812-3456-7890",
};

/** Item dari sumber yang tak boleh dipromosikan. */
const ITEM_TELEGRAM: ResearchItem = {
  ...ITEM_MASTODON,
  url: "https://t.me/sanata/2",
  sourceKind: "TELEGRAM_CHANNEL",
  author: "@sanata",
  bioText: null,
};

describe("promoteResearchLeads", () => {
  beforeEach(() => {
    marketingContactFindFirst.mockReset();
    marketingContactFindMany.mockReset();
    marketingContactFindUnique.mockReset();
    marketingContactCreate.mockReset();
    marketingContactUpdate.mockReset();
    leadFindUnique.mockReset();
    leadUpsert.mockReset();

    // Tak ada kontak existing — kontak baru dibuat.
    marketingContactFindFirst.mockResolvedValue(null);
    marketingContactFindMany.mockResolvedValue([]);
    marketingContactFindUnique.mockResolvedValue(null);
    marketingContactCreate.mockImplementation(async (args: { data: Record<string, unknown> }) => ({
      id: "kontak-baru",
      ...args.data,
    }));
    leadFindUnique.mockResolvedValue(null);
    leadUpsert.mockResolvedValue({});
  });

  it("membuat kontak baru dengan consentMarketing false", async () => {
    const hasil = await promoteResearchLeads({
      items: [ITEM_MASTODON],
      keyword: "bangun rumah",
    });

    expect(hasil.promoted).toBe(1);
    expect(hasil.contactsCreated).toBe(1);
    expect(marketingContactCreate).toHaveBeenCalledTimes(1);

    const data = marketingContactCreate.mock.calls[0][0].data;
    // Kontak hasil scraping belum pernah menyetujui → tak boleh kampanye.
    expect(data.consentMarketing).toBe(false);
    expect(data.source).toBe("RISET_KONSTRUKSI");
    expect(data.name).toBe("Riset: budi");
    expect(data.phone).toBe("6281234567890");
  });

  it("menandai kontak dengan tag segmentasi riset & intensi", async () => {
    await promoteResearchLeads({ items: [ITEM_MASTODON], keyword: "bangun rumah" });

    const data = marketingContactCreate.mock.calls[0][0].data;
    expect(data.tags).toContain("riset-konstruksi");
    expect(data.tags).toContain("lead-HOT_LEAD");
  });

  it("melewati sumber yang tak boleh dipromosikan dan melaporkannya", async () => {
    const hasil = await promoteResearchLeads({
      items: [ITEM_TELEGRAM],
      keyword: "bangun rumah",
    });

    expect(hasil.promoted).toBe(0);
    expect(hasil.skipped.NOT_PROMOTABLE).toBe(1);
    expect(marketingContactCreate).not.toHaveBeenCalled();
  });

  it("tiga format nomor berbeda jadi satu kontak, bukan tiga", async () => {
    // Tiga item Mastodon berbeda, tapi nomornya sama dalam format berbeda.
    const items: ResearchItem[] = [
      { ...ITEM_MASTODON, url: "https://mastodon.social/@budi/1", bioText: "WA 0812-3456-7890" },
      { ...ITEM_MASTODON, url: "https://mastodon.social/@budi/2", bioText: "WA +62 812-3456-7890" },
      { ...ITEM_MASTODON, url: "https://mastodon.social/@budi/3", bioText: "WA 081234567890" },
    ];

    // Semua menghasilkan lead dengan (MASTODON, budi) yang sama → 1 lead.
    const hasil = await promoteResearchLeads({ items, keyword: "bangun rumah" });
    expect(hasil.promoted).toBe(1);
    expect(marketingContactCreate).toHaveBeenCalledTimes(1);
  });

  it("kontak existing: nama, catatan, tag, dan skor tak dirusak", async () => {
    // Kontak lama dari pesan inbound WA.
    marketingContactFindFirst.mockResolvedValue(null);
    marketingContactFindMany.mockResolvedValue([
      {
        id: "kontak-lama",
        name: "Budi Santoso",
        phone: "6281234567890",
        email: "budi@contoh.id",
        tags: ["manual", "prospek"],
        notes: "Catatan admin: sudahvisited lokasi.",
        leadScore: 70,
        source: "INBOUND_WA",
      },
    ]);

    const hasil = await promoteResearchLeads({
      items: [ITEM_MASTODON],
      keyword: "bangun rumah",
    });

    expect(hasil.promoted).toBe(1);
    expect(hasil.contactsCreated).toBe(0);
    expect(marketingContactCreate).not.toHaveBeenCalled();

    const update = marketingContactUpdate.mock.calls[0][0];
    const data = update.data;

    // `name` tak diubah.
    expect(data.name).toBeUndefined();
    // Catatan admin tetap ada, baris baru ditambahkan di bawah.
    expect(data.notes).toContain("Catatan admin");
    expect(data.notes).toContain("Riset: bangun rumah");
    // Tag lama tak hilang.
    expect(data.tags).toContain("manual");
    expect(data.tags).toContain("prospek");
    expect(data.tags).toContain("riset-konstruksi");
    // Skor tak turun.
    expect(data.leadScore).toBeGreaterThanOrEqual(70);
    // `source` lama tak ditimpa.
    expect(data.source).toBeUndefined();
    // Consent tak diubah oleh jalur scraping.
    expect(data.consentMarketing).toBeUndefined();
    expect(data.status).toBeUndefined();
  });

  it("lead existing: cuplikan & kontak tak ditimpa", async () => {
    leadFindUnique.mockResolvedValue({
      id: "lead-lama",
      fullName: "Budi Santoso",
      bioText: "Bio lama",
      externalUrl: null,
      contextSnippet: "Cuplikan lama",
      extractedWhatsapp: "6289999999999",
      extractedEmail: "lama@contoh.id",
      notes: "Catatan lama",
      marketingContactId: null,
    });

    await promoteResearchLeads({ items: [ITEM_MASTODON], keyword: "bangun rumah" });

    const update = leadUpsert.mock.calls[0][0].update;
    // Field isi tak ditimpa.
    expect(update.contextSnippet).toBe("Cuplikan lama");
    expect(update.extractedWhatsapp).toBe("6289999999999");
    expect(update.extractedEmail).toBe("lama@contoh.id");
    // Catatan di-append, tak ditimpa.
    expect(update.notes).toContain("Catatan lama");
    expect(update.notes).toContain("Skor intensi:");
    // Intent label diperbarui.
    expect(update.intentLabel).toBe("HOT_LEAD");
  });

  it("lead existing tak kehilangan tautan kontak yang sudah ada", async () => {
    leadFindUnique.mockResolvedValue({
      id: "lead-lama",
      fullName: null,
      bioText: null,
      externalUrl: null,
      contextSnippet: null,
      extractedWhatsapp: null,
      extractedEmail: null,
      notes: null,
      marketingContactId: "kontak-sebelumnya",
    });

    await promoteResearchLeads({ items: [ITEM_MASTODON], keyword: "bangun rumah" });

    const update = leadUpsert.mock.calls[0][0].update;
    expect(update.marketingContactId).toBe("kontak-sebelumnya");
  });

  /**
   * Regresi: kontak kembar untuk orang yang sama.
   *
   * Sumber yang tak menyertakan kontak (Mastodon & RSS umumnya tak
   * memuat nomor di bio) membuat lead tanpa nomor & tanpa surel. Kalau
   * pencarian kontak existing hanya relies pada nomor/surel, orang yang
   * sama yang muncul di dua artikel menghasilkan DUA kontak marketing —
   * dan admin tak pernah bisa menggabungkannya sendiri.
   *
   * Kunci yang dipakai: lead `(platform, username)` → `marketingContactId`.
   * Lead itu unik per sumber, jadi satu orang = satu lead = satu kontak.
   */
  it("promotion kedua tak membuat kontak kembar untuk lead yang sama", async () => {
    // Item tanpa kontak sama sekali — sumber yang tak memuat nomor.
    const tanpaKontak: ResearchItem = {
      ...ITEM_MASTODON,
      bioText: null,
    };

    // Lead sudah ada & sudah tertaut ke kontak sebelumnya.
    leadFindUnique.mockResolvedValue({
      id: "lead-lama",
      fullName: null,
      bioText: null,
      externalUrl: null,
      contextSnippet: null,
      extractedWhatsapp: null,
      extractedEmail: null,
      notes: null,
      marketingContactId: "kontak-lama",
    });

    // Tak ada kontak existing yang bisa dicocokkan lewat nomor/surel.
    marketingContactFindFirst.mockResolvedValue(null);
    marketingContactFindMany.mockResolvedValue([]);

    // Tapi lead-nya sudah tertaut ke kontak — kontak itu pasti ada
    // (dijamin foreign key), jadi inilah yang wajib dipakai.
    marketingContactFindUnique.mockResolvedValue({
      id: "kontak-lama",
      name: "Riset: budi",
      phone: null,
      email: null,
      tags: ["riset-konstruksi"],
      notes: "Catatan lama.",
      leadScore: 3,
      source: "RISET_KONSTRUKSI",
    });

    const hasil = await promoteResearchLeads({
      items: [tanpaKontak],
      keyword: "bangun rumah",
    });

    // Kontak TAK boleh dibuat lagi — lead-nya sudah punya kontak.
    expect(marketingContactCreate).not.toHaveBeenCalled();
    expect(hasil.contactsCreated).toBe(0);
    expect(hasil.contactsLinked).toBe(1);
  });

  it("lead tanpa kontak yang belum pernah dipromosikan tetap membuat kontak", async () => {
    // Lead BARU tanpa kontak → memang harus ada kontak supaya admin
    // mulai bisa menindaklanjuti prospeknya.
    const tanpaKontak: ResearchItem = {
      ...ITEM_MASTODON,
      bioText: null,
    };

    leadFindUnique.mockResolvedValue(null);
    marketingContactFindFirst.mockResolvedValue(null);
    marketingContactFindMany.mockResolvedValue([]);

    const hasil = await promoteResearchLeads({
      items: [tanpaKontak],
      keyword: "bangun rumah",
    });

    expect(marketingContactCreate).toHaveBeenCalledTimes(1);
    expect(hasil.contactsCreated).toBe(1);
  });
});
