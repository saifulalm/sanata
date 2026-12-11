/**
 * REGRESI VALIDATOR PANTUAN PROYEK.
 *
 * chiefly covers the RUN body: limit, maxComments, and especially
 * `deadlineMs` — batas 10.000–900.000 ms. Angka deadline ini jadi
 * pagar worker: terlalu pendek, run tak pernah selesai; terlalu
 * panjang, admin bisa mengunci worker selama berjam-jam.
 */

import { describe, expect, it } from "vitest";
import {
  projectWatchCreateSchema,
  projectWatchRunSchema,
} from "@/validators/projectMonitor.validator";

describe("projectWatchRunSchema — deadline", () => {
  it("memakai deadline default 180 detik bila tak diisi", () => {
    const hasil = projectWatchRunSchema.parse({});
    expect(hasil.deadlineMs).toBe(180_000);
  });

  it("menerima nilai custom di dalam batas 10.000–900.000 ms", () => {
    expect(projectWatchRunSchema.parse({ deadlineMs: 10_000 }).deadlineMs).toBe(10_000);
    expect(projectWatchRunSchema.parse({ deadlineMs: 900_000 }).deadlineMs).toBe(900_000);
    expect(projectWatchRunSchema.parse({ deadlineMs: 180_000 }).deadlineMs).toBe(180_000);
  });

  it("menolak deadline di bawah batas bawah", () => {
    expect(() => projectWatchRunSchema.parse({ deadlineMs: 9_999 })).toThrow();
    expect(() => projectWatchRunSchema.parse({ deadlineMs: 0 })).toThrow();
    expect(() => projectWatchRunSchema.parse({ deadlineMs: -1 })).toThrow();
  });

  it("menolak deadline di atas batas atas", () => {
    expect(() => projectWatchRunSchema.parse({ deadlineMs: 900_001 })).toThrow();
    expect(() => projectWatchRunSchema.parse({ deadlineMs: 3_600_000 })).toThrow();
  });

  it("menolak deadline bukan bilangan bulat", () => {
    expect(() => projectWatchRunSchema.parse({ deadlineMs: 1_000.5 })).toThrow();
  });

  it("menerjemahkan deadline dari string (body form) ke angka", () => {
    expect(projectWatchRunSchema.parse({ deadlineMs: "30000" }).deadlineMs).toBe(30_000);
  });
});

describe("projectWatchRunSchema — parameter lain", () => {
  it("memakai limit default 4 dan maxComments default 8", () => {
    const hasil = projectWatchRunSchema.parse({});
    expect(hasil.limit).toBe(4);
    expect(hasil.maxComments).toBe(8);
    expect(hasil.includeOpenSources).toBe(false);
  });

  it("menolak limit di luar 1–50", () => {
    expect(() => projectWatchRunSchema.parse({ limit: 0 })).toThrow();
    expect(() => projectWatchRunSchema.parse({ limit: 51 })).toThrow();
    expect(projectWatchRunSchema.parse({ limit: 50 }).limit).toBe(50);
  });

  it("menolak maxComments negatif", () => {
    expect(() => projectWatchRunSchema.parse({ maxComments: -1 })).toThrow();
    expect(projectWatchRunSchema.parse({ maxComments: 0 }).maxComments).toBe(0);
  });
});

describe("projectWatchCreateSchema", () => {
  it("menolak nama terlalu pendek", () => {
    expect(() =>
      projectWatchCreateSchema.parse({ name: "ab", keyword: "bangun rumah" }),
    ).toThrow();
  });

  it("menolak kata kunci terlalu pendek", () => {
    expect(() =>
      projectWatchCreateSchema.parse({ name: "Pantau bangun", keyword: "a" }),
    ).toThrow();
  });

  it("menerima pantauan minimal yang sah", () => {
    const hasil = projectWatchCreateSchema.parse({
      name: "Pantau bangun",
      keyword: "bangun rumah",
    });
    expect(hasil.instagramHandles).toEqual([]);
  });
});
