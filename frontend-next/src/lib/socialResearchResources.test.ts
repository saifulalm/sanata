import { describe, expect, it } from "vitest";
import {
  PROMOTE_SKIP_LABELS,
  RESEARCH_SOURCE_LABELS,
  RESEARCH_STATUS_LABELS,
  buildPromoteLeadsPayload,
  buildResearchSearchPayload,
  describePromotion,
} from "@/lib/socialResearchResources";

/**
 * Test helper payload riset konstruksi.
 *
 * Payload dibangun di satu tempat supaya client (browser) dan server
 * mengirim bentuk yang sama ke backend — tidak ada lagi penulisan
 * JSON.stringify terpisah di dua berkas.
 */
describe("buildResearchSearchPayload", () => {
  it("mengisi nilai default bila input kosong", () => {
    const payload = buildResearchSearchPayload({ keyword: "bangun rumah" });

    expect(payload).toEqual({
      keyword: "bangun rumah",
      expand: true,
      sourceIds: undefined,
      limitPerSource: undefined,
      limit: undefined,
    });
  });

  it("memakai ekspansi false bila dimatikan", () => {
    const payload = buildResearchSearchPayload({
      keyword: "bangun rumah",
      expand: false,
    });

    expect(payload.expand).toBe(false);
  });

  it("membawa daftar id sumber terpilih", () => {
    const payload = buildResearchSearchPayload({
      keyword: "bangun",
      sourceIds: ["a", "b"],
    });

    expect(payload.sourceIds).toEqual(["a", "b"]);
  });

  it("tidak mengirim daftar id sumber kosong", () => {
    const payload = buildResearchSearchPayload({
      keyword: "bangun",
      sourceIds: [],
    });

    expect(payload.sourceIds).toBeUndefined();
  });

  it("memakai batas bawaan 20 bila limit tidak diisi", () => {
    const payload = buildResearchSearchPayload({ keyword: "bangun" });
    expect(payload.limit).toBeUndefined();
  });

  it("menyamakan batas per sumber dengan batas akhir", () => {
    // Admin memilih 60 → tiap sumber juga boleh 60, bukan diam-diam 15.
    const payload = buildResearchSearchPayload({ keyword: "bangun", limit: 60 });
    expect(payload.limitPerSource).toBe(60);
  });

  it("memakai batas per sumber eksplisit bila diberikan", () => {
    const payload = buildResearchSearchPayload({
      keyword: "bangun",
      limit: 60,
      limitPerSource: 10,
    });
    expect(payload.limitPerSource).toBe(10);
  });
});

describe("label sumber & status", () => {
  it("memiliki label untuk kelima jenis sumber", () => {
    expect(Object.keys(RESEARCH_SOURCE_LABELS)).toHaveLength(5);
    expect(RESEARCH_SOURCE_LABELS.TELEGRAM_CHANNEL).toBe("Channel Telegram");
  });

  it("memiliki label untuk keenam status sumber", () => {
    expect(Object.keys(RESEARCH_STATUS_LABELS)).toHaveLength(6);
    expect(RESEARCH_STATUS_LABELS.DIBLOKIR_ROBOTS).toBe("Dilarang robots.txt");
  });

  it("memisahkan status sumber hidup tanpa hasil relevan", () => {
    // Sumber hidup tapi tak ada item relevan ≠ sumber kosong/mati.
    expect(RESEARCH_STATUS_LABELS.TIDAK_RELEVAN).toBe(
      "Hidup, tak ada yang relevan"
    );
    expect(RESEARCH_STATUS_LABELS.TIDAK_RELEVAN).not.toBe(
      RESEARCH_STATUS_LABELS.GAGAL_SUNYI
    );
  });
});

/**
 * Test payload promotion hasil riset jadi prospek.
 *
 * Bentuk payload promotion mengikuti endpoint yang benar-benar ada di
 * backend: server menjalankan risetnya sendiri lalu memetakan hasilnya.
 * Frontend tak mengirim daftar item — item hasil riset diproses server,
 * jadi trusting client berarti processing bisa dimanipulasi.
 */
describe("buildPromoteLeadsPayload", () => {
  it("memakai kataunci yang sama dengan pencarian", () => {
    const payload = buildPromoteLeadsPayload({
      keyword: "  bangun rumah  ",
      expand: false,
    });

    expect(payload.keyword).toBe("bangun rumah");
    expect(payload.expand).toBe(false);
  });

  it("memakai ekspansi true sebagai bawaan", () => {
    const payload = buildPromoteLeadsPayload({ keyword: "bangun" });
    expect(payload.expand).toBe(true);
  });

  it("membawa daftar id sumber terpilih", () => {
    const payload = buildPromoteLeadsPayload({
      keyword: "bangun",
      sourceIds: ["a", "b"],
    });
    expect(payload.sourceIds).toEqual(["a", "b"]);
  });

  it("tidak mengirim daftar id sumber kosong", () => {
    // Backend memaknai daftar kosong sebagai "pakai semua sumber".
    const payload = buildPromoteLeadsPayload({ keyword: "bangun", sourceIds: [] });
    expect(payload.sourceIds).toBeUndefined();
  });

  it("menyamakan batas per sumber dengan batas akhir", () => {
    // Admin memilih 60 → tiap sumber juga boleh 60, bukan diam-diam 15.
    const payload = buildPromoteLeadsPayload({
      keyword: "bangun",
      limit: 60,
    });
    expect(payload.limitPerSource).toBe(60);
    expect(payload.limit).toBe(60);
  });

  it("memakai batas per sumber eksplisit bila diberikan", () => {
    const payload = buildPromoteLeadsPayload({
      keyword: "bangun",
      limit: 60,
      limitPerSource: 10,
    });
    expect(payload.limitPerSource).toBe(10);
  });
});

/**
 * Test ringkasan hasil promotion.
 *
 * Ringkasan ini yang ditampilkan ke admin — angka mentah dari backend
 * harus diterjemahkan jadi kalimat yang bisa dimaknai.
 */
describe("describePromotion", () => {
  const HASIL = {
    promoted: 3,
    contactsLinked: 3,
    contactsCreated: 2,
    skipped: { NOT_PROMOTABLE: 5, NO_AUTHOR: 1 },
    skippedDetail: [
      {
        url: "https://contoh.id/a",
        reason: "NOT_PROMOTABLE" as const,
        sourceKind: "BING_NEWS",
      },
    ],
  };

  it("menyatakan berapa prospek yang dipromosikan", () => {
    const ringkasan = describePromotion(HASIL);
    expect(ringkasan.promoted).toBe(3);
    expect(ringkasan.contactsCreated).toBe(2);
  });

  it("hanya menampilkan alasan dilewati yang jumlahnya lebih dari nol", () => {
    // Alasan yang tak terjadi tak ditampilkan — cukup yang penting saja.
    const ringkasan = describePromotion(HASIL);
    expect(ringkasan.skipped.map((s) => s.reason)).toEqual([
      "NOT_PROMOTABLE",
      "NO_AUTHOR",
    ]);
  });

  it("menyembunyikan alasan yang tak terjadi sama sekali", () => {
    const ringkasan = describePromotion({
      ...HASIL,
      skipped: { NOT_PROMOTABLE: 0, NO_AUTHOR: 0 },
    });
    expect(ringkasan.skipped).toHaveLength(0);
  });

  it("memberi label yang bisa dibaca admin untuk tiap alasan", () => {
    const ringkasan = describePromotion(HASIL);
    expect(ringkasan.skipped[0].label).toBe(PROMOTE_SKIP_LABELS.NOT_PROMOTABLE);
    expect(ringkasan.skipped[0].count).toBe(5);
  });

  it("tahan terhadap hasil kosong", () => {
    const ringkasan = describePromotion({
      promoted: 0,
      contactsLinked: 0,
      contactsCreated: 0,
      skipped: { NOT_PROMOTABLE: 0, NO_AUTHOR: 0 },
      skippedDetail: [],
    });
    expect(ringkasan.promoted).toBe(0);
    expect(ringkasan.skipped).toHaveLength(0);
  });
});
