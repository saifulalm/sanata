/**
 * Test untuk discovery Threads (Task 3).
 *
 * Cakupannya dua:
 * 1. Parser blok komentar dari `innerText` halaman post Threads.
 * 2. `discoverThreads` — konversi post menjadi `RawDiscoveryItem`.
 *
 * Modul sumber data (`socialPublicFallback.service`) di-mock agar test
 * tidak menyentuh jaringan.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/socialPublicFallback.service", () => ({
  fetchPublicPostLinks: vi.fn(),
  fetchPublicPostDetail: vi.fn(),
}));

import { fetchPublicPostDetail, fetchPublicPostLinks } from "@/services/socialPublicFallback.service";
import {
  discoverThreads,
  parseThreadsCommentBlocks,
} from "@/services/projectMonitor/discovery/threads";

/**
 * Fixture diambil dari probe nyata terhadap
 * `threads.net/@sarhid17/post/DgMLempEiaq` (2026-12-01).
 */
const BLOCK_TENGAH = `Hallo warga Threads! 👋
Mau tanya dong, kalau budget bangun rumah sekitar Rp350–400 juta, dengan kondisi tanah sudah tersedia, kira-kira bisa dapat rumah seperti apa ya? 🏡
Translate
29
69
2
donyarchitecture
4d
Ini beberapa design saya dengan budget sesuai postingan KK
@sarhid17
1
1
sarhid17
3d
Ini budget berapa kak?
1
2
pandugoldenboy
4d
Lokasi dmn . Bisa konsultasi 082242427700
1
1
sarhid17
3d
Sleman kak
1`;

/**
 * Fixture layout Threads terbaru (probe nyata 2026-12-01,
 * `threads.net/@ytha.s/post/DeyawMrFEzs`):
 *
 *   <handle> | <tanggal "10/23/26"> | <teks komentar>
 *   <handle> | <tanggal> | · | Author | <teks komentar>
 */
const LAYOUT_TERBARU = `Thread
20.9K views
ytha.s
10/22/26
Ada yg lg bangun rumah di 2026 .. gimana mental kalian saat ini ? 😅
Translate
64
165
1
17
keisha_iznaf
10/23/26
Dar der dor tapi All memulilah punya allah maha kaya
1
1
ytha.s
10/23/26
·
Author
Ho oh . Langsung minta ke pemilik bumi ya kak 😭
loraluayya
10/23/26
Gak bikin si kak, tapi beli cash + lahiran wkwkkwkwwk.
1
1
faisallamrs
10/22/26
Sejauh ini aman..khawatir dikit wajar, tapi inget punya Allah yg maha kaya 😊
9
1
ytha.s
10/23/26
·
Author
MashaaAllah Tabarakallah , mantap bang
Log in to see more replies.
Log in`;

describe("parseThreadsCommentBlocks", () => {
  it(" memuat blok komentar beserta handle-nya", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("donyarchitecture");
    expect(handles).toContain("pandugoldenboy");
  });

  it(" mengambil teks komentar beserta handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const target = hasil.find((row) => row.username === "pandugoldenboy");
    expect(target?.text).toContain("082242427700");
  });

  it(" mengabaikan baris angka-only (jumlah like) sebagai handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("29");
    expect(handles).not.toContain("69");
  });

  it(" mengembalikan array kosong untuk teks kosong", () => {
    expect(parseThreadsCommentBlocks("")).toEqual([]);
  });

  it(" menangani layout Threads terbaru (tanggal absolut & penanda Author)", () => {
    // Fixture nyata: threads.net/@ytha.s/post/DeyawMrFEzs (2026-12-01).
    const hasil = parseThreadsCommentBlocks(LAYOUT_TERBARU);
    const handles = hasil.map((row) => row.username);

    expect(handles).toContain("keisha_iznaf");
    expect(handles).toContain("faisallamrs");
    // Penulis post sendiri ("ytha.s") bukan pengomentator.
    expect(handles).not.toContain("ytha.s");
    // Nama tampilan bukan handle.
    expect(handles).not.toContain("Kontraktor");
  });

  it(" tidak memasukkan penghitung like ke isi komentar", () => {
    const hasil = parseThreadsCommentBlocks(LAYOUT_TERBARU);
    const target = hasil.find((row) => row.username === "faisallamrs");
    expect(target?.text).toContain("aman");
    expect(target?.text).not.toContain("Translate");
  });
});

describe("discoverThreads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it(" mengubah post menjadi RawDiscoveryItem dengan author ternormalisasi", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "DgMLempEiaq", url: "https://www.threads.net/@sarhid17/post/DgMLempEiaq" },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: "Budget bangun rumah sekitar 350 juta",
      authorHandle: "@sarhid17",
      authorName: "Sarif Hidayat",
      postedAt: new Date("2026-11-26T03:50:29.000Z"),
      likeCount: 29,
      commentCount: 2,
      mediaUrl: null,
      thumbnailUrl: null,
      title: null,
      notFound: false,
    });

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items.length).toBeGreaterThan(0);
    expect(hasil.items[0].username).toBe("sarhid17");
    expect(hasil.items[0].evidenceChannel).toBe("POST");
  });

  it(" melewati post yang tidak ditemukan", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "x", url: "https://www.threads.net/@a/post/x" },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: null,
      authorHandle: null,
      authorName: null,
      postedAt: null,
      likeCount: null,
      commentCount: null,
      mediaUrl: null,
      thumbnailUrl: null,
      title: null,
      notFound: true,
    });

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items).toHaveLength(0);
  });

  it(" mencatat error tanpa melempar saat sumber gagal", async () => {
    vi.mocked(fetchPublicPostLinks).mockRejectedValue(new Error("timeout"));
    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.error).toContain("timeout");
  });
});
