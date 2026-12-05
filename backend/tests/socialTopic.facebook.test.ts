/**
 * Test untuk sumber FACEBOOK di modul Riset Topik.
 *
 * Menangkap temuan probe lapangan (2026-12-01):
 *
 *  - Plain HTTP ke `facebook.com` selalu dibalas **HTTP 400** (Meta
 *    memblokir request tanpa browser). Jadi scraping WAJIB lewat Chromium.
 *  - `/search/posts/?q=` dan `/search/groups/?q=` membalas **HTTP 404**
 *    — halaman pencarian tak bisa dipakai tanpa login.
 *  - Halaman **hashtag** (`/hashtag/<tag>`) membalas HTTP 200 dan memuat
 *    post walau tak login. Ini satu-satunya jalur publik yang punya post.
 *  - Post di hashtag memuat grup (`/groups/<id>`) — bukan permalink post.
 *    Jadi harus ada normalizer yang mengubah URL grup + multi_permalinks
 *    menjadi URL yang bisa dibuka.
 */

import { describe, expect, it } from "vitest";

import {
  buildFacebookHashtagUrl,
  extractFacebookPostText,
  normalizeFacebookPostUrl,
  shouldSkipFacebookBlock,
} from "@/services/socialTopic/facebook.service";

describe("sumber Facebook — URL hashtag", () => {
  it("membangun URL halaman hashtag", () => {
    expect(buildFacebookHashtagUrl("bangunrumah")).toBe(
      "https://www.facebook.com/hashtag/bangunrumah"
    );
  });

  it("menolak tag kosong", () => {
    expect(() => buildFacebookHashtagUrl("   ")).toThrow();
  });
});

describe("sumber Facebook — normalisasi URL post", () => {
  it("mengubah tautan multi_permalinks menjadi URL post kanonik", () => {
    // Probe nyata: halaman hashtag menautkan grup + multi_permalinks,
    // bukan permalink post langsung.
    const raw =
      "https://www.facebook.com/groups/564926852378712/?multi_permalinks=2325423804861669&hoisted_section_header_type=recently_seen&__cft__[0]=AZi90&__tn__=%2CO%2CP-R";

    const url = normalizeFacebookPostUrl(raw);
    expect(url).not.toBeNull();
    expect(url).toContain("facebook.com");
    // ID post harus terbawa — itu yang bikin URL bisa dibuka.
    expect(url).toMatch(/2325423804861669/);
    // Query stringTracking harus dibuang.
    expect(url).not.toContain("__cft__");
    expect(url).not.toContain("hoisted_section");
  });

  it("membuang query string dari URL absolut", () => {
    expect(
      normalizeFacebookPostUrl(
        "https://www.facebook.com/permalink.php?story_fbid=12345&id=67890"
      )
    ).toBe("https://www.facebook.com/permalink.php?story_fbid=12345&id=67890");
  });

  it("menerima URL posts/ dan videos/ yang sudah kanonik", () => {
    expect(
      normalizeFacebookPostUrl("https://www.facebook.com/sanata/posts/12345")
    ).toBe("https://www.facebook.com/sanata/posts/12345");
  });

  it("mengembalikan null untuk URL yang bukan post Facebook", () => {
    expect(normalizeFacebookPostUrl("https://www.google.com/")).toBeNull();
    expect(normalizeFacebookPostUrl("")).toBeNull();
  });
});

describe("sumber Facebook — ekstraksi teks post", () => {
  it("mengambil teks post dari blok DOM", () => {
    const blocks = [
      {
        href: "https://www.facebook.com/groups/123/?multi_permalinks=999",
        text: "Rumah type 36 hanya 300 juta,游击 siap bangun. #BangunRumah",
        author: "Ifan Erlangga",
        timestamp: "18 November 2026",
      },
    ];

    const hasil = extractFacebookPostText(blocks);
    expect(hasil.length).toBe(1);
    expect(hasil[0].title).toContain("Rumah type 36");
    expect(hasil[0].author).toBe("Ifan Erlangga");
  });

  it("membuang blok yang teksnya terlalu pendek", () => {
    const blocks = [
      { href: "https://www.facebook.com/x", text: "ok", author: null },
    ];
    expect(extractFacebookPostText(blocks)).toHaveLength(0);
  });

  it("membuang blok tanpa URL post yang bisa dipakai", () => {
    const blocks = [
      {
        href: "https://www.facebook.com/",
        text: "teks yang cukup panjang untuk lolos filter minimal",
        author: null,
      },
    ];
    expect(extractFacebookPostText(blocks)).toHaveLength(0);
  });

  it("mengambil judul dari kalimat pertama bila ada", () => {
    const blocks = [
      {
        href: "https://www.facebook.com/groups/1/?multi_permalinks=555",
        text:
          "Pembangunan rumah 2 lantai selesai 3 bulan. Biaya total 450 juta. Lihat detail di komen.",
        author: "BUDI",
        timestamp: null,
      },
    ];

    const hasil = extractFacebookPostText(blocks);
    expect(hasil[0].title).toBe("Pembangunan rumah 2 lantai selesai 3 bulan.");
  });
});

describe("sumber Facebook — filter blok", () => {
  it("membuang blok yang cuma berisi tanggal", () => {
    expect(
      shouldSkipFacebookBlock({
        text: "Rabu, 18 November 2026 pada 07.42",
        href: "https://www.facebook.com/groups/1/",
      })
    ).toBe(true);
  });

  it("membuang blok 'Lihat selengkapnya' tanpa konten", () => {
    expect(
      shouldSkipFacebookBlock({
        text: "Lihat selengkapnya",
        href: "https://www.facebook.com/groups/1/?multi_permalinks=1",
      })
    ).toBe(true);
  });

  it("mempertahankan blok yang punya konten nyata", () => {
    expect(
      shouldSkipFacebookBlock({
        text: "Rumah type 36 hanya 300 juta, siap dibangun bulan ini",
        href: "https://www.facebook.com/groups/1/?multi_permalinks=1",
      })
    ).toBe(false);
  });
});
