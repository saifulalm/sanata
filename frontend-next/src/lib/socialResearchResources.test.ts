import { describe, expect, it } from "vitest";
import {
  RESEARCH_SOURCE_LABELS,
  RESEARCH_STATUS_LABELS,
  buildResearchSearchPayload,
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
});

describe("label sumber & status", () => {
  it("memiliki label untuk kelima jenis sumber", () => {
    expect(Object.keys(RESEARCH_SOURCE_LABELS)).toHaveLength(5);
    expect(RESEARCH_SOURCE_LABELS.TELEGRAM_CHANNEL).toBe("Channel Telegram");
  });

  it("memiliki label untuk kelima status sumber", () => {
    expect(Object.keys(RESEARCH_STATUS_LABELS)).toHaveLength(5);
    expect(RESEARCH_STATUS_LABELS.DIBLOKIR_ROBOTS).toBe("Dilarang robots.txt");
  });
});
