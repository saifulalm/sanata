/**
 * Test regresi untuk sumber riset topik.
 *
 * Menangkap akar masalah yang ditemukan lewat probe manual:
 * - Tag Threads hanya menerima SATU token. Keyword multi-kata seperti
 *   "jasa renovasi rumah" menghasilkan 0 post → sebelumnya UI diam-diam
 *   menampilkan "Belum ada" tanpa penjelasan.
 * - URL post Instagram harus kanonik (`/reel/<shortcode>/`), bukan hasil
 *   penggabungan path tag + query string.
 * - Judul Threads harus per-post (bukan teks halaman global yang sama
 *   untuk semua item).
 * - Caption Instagram harus diambil dari `alt` gambar, dan post yang
 *   hanya berisi "profile picture" harus dilewati.
 */

import { describe, expect, it } from "vitest";

import {
  buildInstagramTagUrl,
  buildThreadsTagUrl,
  extractInstagramPostCode,
  extractThreadsPostHandle,
  hasLoneSurrogate,
  normalizeInstagramPostUrl,
  normalizeThreadsPostUrl,
  pickLimitedTagCandidates,
  pickTagCandidates,
  pickThreadsPostText,
  sanitizeText,
  scoreRelevance,
  scoreRelevanceStrict,
  shouldSkipInstagramAnchor,
  truncate,
} from "@/services/socialTopic.service";

describe("sumber topik — URL hashtag", () => {
  it("memakai hanya token pertama untuk tag Threads (Threads tak menerima tag multi-kata)", () => {
    expect(buildThreadsTagUrl("jasa renovasi rumah")).toBe(
      "https://www.threads.net/tag/jasa"
    );
    expect(buildThreadsTagUrl("#konstruksi")).toBe(
      "https://www.threads.net/tag/konstruksi"
    );
  });

  it("memakai hanya token pertama untuk tag Instagram", () => {
    expect(buildInstagramTagUrl("jasa renovasi rumah")).toBe(
      "https://www.instagram.com/explore/tags/jasa"
    );
  });

  it("menolak kata kunci kosong", () => {
    expect(() => buildThreadsTagUrl("   ")).toThrow();
    expect(() => buildInstagramTagUrl("")).toThrow();
  });
});

describe("sumber topik — URL post Threads", () => {
  it("mengubah tautan relatif menjadi URL post kanonik", () => {
    expect(normalizeThreadsPostUrl("/@ipemendoan/post/DcOWbJYkvg0")).toBe(
      "https://www.threads.net/@ipemendoan/post/DcOWbJYkvg0"
    );
  });

  it("membuang query string dan fragment", () => {
    expect(
      normalizeThreadsPostUrl("https://www.threads.net/@a/post/b?utm_source=tag")
    ).toBe("https://www.threads.net/@a/post/b");
  });

  it("menangani handle ganda seperti di halaman profil", () => {
    expect(
      normalizeThreadsPostUrl("https://www.threads.net/@zuck/@zuck/post/DfihFPxkaZ1")
    ).toBe("https://www.threads.net/@zuck/post/DfihFPxkaZ1");
  });

  it("mengekstrak handle dan kode post", () => {
    expect(extractThreadsPostHandle("/@ipemendoan/post/DcOWbJYkvg0")).toBe(
      "ipemendoan"
    );
    expect(extractThreadsPostHandle("/@a/post/b")).toBe("a");
    expect(extractThreadsPostHandle("/bukan-post")).toBeNull();
  });
});

describe("sumber topik — URL post Instagram", () => {
  it("mengubah tautan relatif grid hashtag menjadi URL post kanonik", () => {
    expect(
      normalizeInstagramPostUrl("/reel/DM-b7Izzz6V/?utm_source=popular_topic_grid")
    ).toBe("https://www.instagram.com/reel/DM-b7Izzz6V/");
    expect(
      normalizeInstagramPostUrl("/p/Dabc123XYZ/?utm_source=popular_topic_grid")
    ).toBe("https://www.instagram.com/p/Dabc123XYZ/");
  });

  it("membuang query string dari URL absolut", () => {
    expect(
      normalizeInstagramPostUrl("https://www.instagram.com/reel/Dabc123XYZ/?x=1")
    ).toBe("https://www.instagram.com/reel/Dabc123XYZ/");
  });

  it("mengekstrak shortcode post", () => {
    expect(extractInstagramPostCode("/reel/DM-b7Izzz6V/")).toBe("DM-b7Izzz6V");
    expect(extractInstagramPostCode("/bukan-post")).toBeNull();
  });

  it("melewati anchor yang hanya berisi gambar profil", () => {
    expect(
      shouldSkipInstagramAnchor({
        href: "/reel/DcsSw7Nuw8w",
        alt: "cicirumahan.r's profile picture",
      })
    ).toBe(true);
  });

  it("tidak melewati post yang punya caption", () => {
    expect(
      shouldSkipInstagramAnchor({
        href: "/reel/DM-b7Izzz6V",
        alt: "10 Hal yg tidak aku sesali saat renovasi rumah",
      })
    ).toBe(false);
  });
});

describe("sumber topik — ekstraksi teks Threads", () => {
  it("memilih kandidat tag terbaik dari beberapa token kata kunci", () => {
    expect(
      pickTagCandidates("jasa renovasi rumah", ["jasa", "renovasi", "rumah"])
    ).toEqual(["jasa", "renovasi", "rumah"]);
  });

  it("tidak menghasilkan kandidat kosong untuk kata kunci tanpa huruf", () => {
    expect(pickTagCandidates("###", ["a", "b"])).toEqual([]);
  });

  it("membatasi jumlah hashtag yang dicoba agar scraping tidak terlalu lama", () => {
    // Tanpa batas, keyword panjang menembak belasan halaman Chromium dan
    // satu pencarian bisa berjalan > 2 menit.
    const hasil = pickLimitedTagCandidates(
      "jasa renovasi rumah jogja dek payingaravelvillagarde"
    );
    expect(hasil.length).toBeLessThanOrEqual(3);
    expect(hasil[0]).toBe("jasa");
  });

  it("membatasi jumlah hashtag walau kandidat sudah sedikit", () => {
    expect(pickLimitedTagCandidates("jasa renovasi")).toEqual([
      "jasa",
      "renovasi",
    ]);
  });

  it("mengambil teks post (bukan handle/tanggal) dari baris DOM", () => {
    const lines = [
      "sharifah_sakinah",
      "11/17/26",
      "Kelapa sawit.",
      "16.1K",
      "215",
      "138",
    ];
    expect(pickThreadsPostText(lines)).toBe("Kelapa sawit.");
  });

  it("mengabaikan baris angka-only dan label tombol", () => {
    const lines = ["handle", "10/21/26", "Komentar", "223", "56", "8", "58"];
    expect(pickThreadsPostText(lines)).toBe("Komentar");
  });

  it("mengembalikan null bila tidak ada teks yang cocok", () => {
    expect(pickThreadsPostText(["handle", "11/17/26"])).toBeNull();
  });
});

describe("sumber topik — helper umum", () => {
  it("memotong teks panjang dan menambahkan elipsis", () => {
    expect(truncate("abcdefghij", 5)).toBe("abcd…");
    expect(truncate("abc", 10)).toBe("abc");
  });

  it("tidak memberi skor tinggi pada teks yang cuma cocok satu token", () => {
    // Regresi (2026-12-01): keyword ikut disisipkan ke teks penilaian,
    // sehingga SETIAP post otomatis dapat skor penuh (80). Judul "mamah2
    // ada yg tau kaah berapa biaya lesnya" cuma memuat "biaya" — harus
    // tetap rendah, bukan dianggap relevan tinggi.
    const judul =
      "mamah2 ada yg tau kaah berapa biaya lesnya di I Can Read ?";
    const keyword = "biaya bangun rumah jogja";

    const skor = scoreRelevance(judul, keyword);
    expect(skor).toBe(20); // hanya "biaya" yang cocok
    expect(skor).toBeLessThan(60);

    // Varian bermasalah lama: keyword ikut masuk ke teks.
    const skorBuruk = scoreRelevance(`${judul} ${keyword}`, keyword);
    expect(skorBuruk).toBe(80); // documents the bug we are preventing
  });

  it("menandai teks tak cocok sebagai null dengan ambang ketat", () => {
    expect(
      scoreRelevanceStrict("desain logo baru", "biaya bangun rumah")
    ).toBeNull();
    // Teks yang benar-benar relevan (4 token cocok = 80) lolos ambang.
    expect(
      scoreRelevanceStrict(
        "biaya bangun rumah jogja",
        "biaya bangun rumah jogja"
      )
    ).toBe(80);
    // Teks yang cuma cocok separuh token TIDAK lolos ambang 40.
    expect(
      scoreRelevanceStrict("biaya les piano", "biaya bangun rumah jogja")
    ).toBeNull();
  });

  it("tidak memotong pasangan emoji menjadi surrogate menggantung", () => {
    // Emoji occupies 2 UTF-16 code units. Memotong di tengah них
    // menghasilkan lone surrogate, yang PostgreSQL tolak dengan
    // "unexpected end of hex escape".
    const text = "abc\u{1F600}def";
    const result = truncate(text, 5);

    // Hasil harus memuat emoji utuh, bukan separuh pasangan surrogate.
    expect(result).toContain("\u{1F600}");
    expect([...result].every((ch) => ch.codePointAt(0)! <= 0x10ffff)).toBe(true);
    // Tidak ada surrogate menggantung di hasil.
    expect(hasLoneSurrogate(result)).toBe(false);
  });

  it("mengganti lone surrogate dari sumber data dengan karakter pengganti", () => {
    const bad = `hello ${String.fromCharCode(0xd83d)}world`;
    expect(hasLoneSurrogate(bad)).toBe(true);

    const cleaned = sanitizeText(bad);
    expect(hasLoneSurrogate(cleaned)).toBe(false);
    expect(cleaned).toContain("hello");
    expect(cleaned).toContain("world");
  });

  it("menjaga string valid tetap utuh saat sanitasi", () => {
    const ok = "Pembangunan rumah \u{1F600}achev";
    expect(sanitizeText(ok)).toBe(ok);
  });
});
