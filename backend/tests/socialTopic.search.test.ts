/**
 * Test untuk orkestrasi pencarian multi-sumber.
 *
 * Menangkap masalah yang ditemukan lewat audit (2026-12-01):
 *
 * Endpoint `/api/social-topics/search` menggabungkan beberapa sumber.
 * Sebelumnya kegagalan satu sumber dihapus diam-diam, jadi panel
 * menampilkan "0 hasil" tanpa tahu apakah sumbernya:
 *
 *  - error (timeout / 403),
 *  - butuh login (Meta memblokir scraping tanpa sesi),
 *  - atau memang tidak ada posting untuk tag itu.
 *
 * Orestrator WAJIB mengembalikan status per sumber, dan status itu
 * harus bisa dibedakan antar ketiga kasus di atas.
 */

import { describe, expect, it } from "vitest";

import {
  deteksiButuhLogin,
  jalankanPencarianSumber,
  type SourceFetcher,
} from "@/services/socialTopic/search.service";

/** Membuat item topik dummy. */
function item(judul: string) {
  return {
    platform: "INSTAGRAM" as never,
    title: judul,
    url: `https://example.com/${judul}`,
    description: null,
    imageUrl: null,
    author: null,
    publishedAt: null,
    relevance: 80,
  };
}

describe("orkestrator pencarian — status per sumber", () => {
  it("menandai sumber yang mengembalikan hasil sebagai OK", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      INSTAGRAM: async () => [item("a"), item("b")],
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["INSTAGRAM"],
      fetchers,
    });

    expect(hasil.items).toHaveLength(2);
    expect(hasil.outcomes).toHaveLength(1);
    expect(hasil.outcomes[0].status).toBe("OK");
    expect(hasil.outcomes[0].count).toBe(2);
  });

  it("menandai sumber yang error sebagai ERROR tanpa menggagalkan sumber lain", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      INSTAGRAM: async () => {
        throw new Error("timeout exceeded");
      },
      GOOGLE_NEWS: async () => [item("a")],
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["INSTAGRAM", "GOOGLE_NEWS"],
      fetchers,
    });

    // Sumber yang sehat tetap menghasilkan item.
    expect(hasil.items).toHaveLength(1);

    const instagram = hasil.outcomes.find((o) => o.source === "INSTAGRAM");
    const news = hasil.outcomes.find((o) => o.source === "GOOGLE_NEWS");

    expect(instagram?.status).toBe("ERROR");
    expect(instagram?.message).toContain("timeout");
    expect(news?.status).toBe("OK");
  });

  it("menandai sumber yang butuh login sebagai BUTUH_LOGIN", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      FACEBOOK: async () => {
        throw new Error("Facebook tidak dapat dibaca tanpa login");
      },
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["FACEBOOK"],
      fetchers,
    });

    expect(hasil.outcomes[0].status).toBe("BUTUH_LOGIN");
  });

  it("menandai sumber yang merespons tapi kosong sebagai GAGAL_SUNYI", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      THREADS: async () => [],
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["THREADS"],
      fetchers,
    });

    expect(hasil.outcomes[0].status).toBe("GAGAL_SUNYI");
    expect(hasil.outcomes[0].count).toBe(0);
  });

  it("membuat sumber tanpa fetcher jadi GAGAL_SUNYI, bukan error", async () => {
    // Sumber yang tak punya implementasi tak boleh dilaporkan sebagai
    // kegagalan — itu akan menyesatkan admin.
    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["THREADS"],
      fetchers: {},
    });

    expect(hasil.outcomes[0].status).toBe("GAGAL_SUNYI");
    expect(hasil.outcomes[0].message).toContain("tidak");
  });
});

describe("orkestrator pencarian — urutan & konsistensi", () => {
  it("mengurutkan item dari yang paling relevan", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      INSTAGRAM: async () => [{ ...item("rendah"), relevance: 20 }],
      GOOGLE_NEWS: async () => [{ ...item("tinggi"), relevance: 95 }],
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["INSTAGRAM", "GOOGLE_NEWS"],
      fetchers,
    });

    expect(hasil.items[0].title).toBe("tinggi");
    expect(hasil.items[1].title).toBe("rendah");
  });

  it("menghasilkan satu outcome per sumber yang diminta", async () => {
    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["INSTAGRAM", "THREADS", "GOOGLE_NEWS"],
      fetchers: {},
    });

    expect(hasil.outcomes.map((o) => o.source)).toEqual([
      "INSTAGRAM",
      "THREADS",
      "GOOGLE_NEWS",
    ]);
  });

  it("total jumlah item pada outcome sama dengan jumlah item hasil", async () => {
    const fetchers: Record<string, SourceFetcher> = {
      INSTAGRAM: async () => [item("a")],
      GOOGLE_NEWS: async () => [item("b"), item("c")],
    };

    const hasil = await jalankanPencarianSumber({
      keyword: "biaya bangun",
      sources: ["INSTAGRAM", "GOOGLE_NEWS"],
      fetchers,
    });

    const total = hasil.outcomes.reduce((acc, o) => acc + o.count, 0);
    expect(total).toBe(hasil.items.length);
  });
});

describe("deteksi kebutuhan login", () => {
  it("mengenali pesan yang menyebut login", () => {
    expect(deteksiButuhLogin("tidak dapat dibaca tanpa login")).toBe(true);
    expect(deteksiButuhLogin("Silakan masuk ke akun")).toBe(true);
    expect(deteksiButuhLogin("login required")).toBe(true);
  });

  it("tidak salah menandai error biasa sebagai kebutuhan login", () => {
    expect(deteksiButuhLogin("timeout exceeded")).toBe(false);
    expect(deteksiButuhLogin("ECONNREFUSED")).toBe(false);
  });
});
