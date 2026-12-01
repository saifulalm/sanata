/**
 * Test untuk discovery Threads (Task 3) & Instagram (Task 4).
 *
 * Cakupannya:
 * 1. Parser blok komentar dari `innerText` halaman post Threads.
 * 2. `discoverThreads` — konversi post menjadi `RawDiscoveryItem`.
 * 3. Parser bio Instagram dari `meta[description]`.
 * 4. Parser blok komentar dari `innerText` halaman post Instagram.
 * 5. `discoverInstagram` — konversi profil & komentar menjadi
 *    `RawDiscoveryItem`.
 *
 * Modul sumber data (`socialPublicFallback.service`) di-mock agar test
 * tidak menyentuh jaringan.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/socialPublicFallback.service", () => ({
  fetchPublicProfile: vi.fn(),
  fetchPublicPostLinks: vi.fn(),
  fetchPublicPostDetail: vi.fn(),
}));

import {
  fetchPublicPostDetail,
  fetchPublicPostLinks,
  fetchPublicProfile,
} from "@/services/socialPublicFallback.service";
import {
  discoverThreads,
  parseThreadsCommentBlocks,
} from "@/services/projectMonitor/discovery/threads";
import {
  discoverInstagram,
  parseInstagramBio,
  parseInstagramCommentBlocks,
  setInstagramPageTextReader,
} from "@/services/projectMonitor/discovery/instagram";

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

/**
 * Fixture dari probe nyata `instagram.com/abadirizki/` (2026-12-01).
 *
 * `meta[name="description"]` memuat bio profil di dalam tanda kutip,
 * sedangkan `og:description` hanya berisi ringkasan statistik.
 */
const META_DESCRIPTION =
  '163K Followers, 2,011 Following, 1,110 Posts - Rizki Abadi (@abadirizki) on Instagram: "@tetanggaonlinekamu | manusia merdeka di @yoi.house"';

/**
 * Fixture dari probe nyata `instagram.com/reel/DPn9HnzCTRq/` (2026-12-01).
 *
 * Layout nyata IG: `<handle>` di baris sendiri, lalu baris waktu relatif
 * ("47w"), lalu isi komentar, lalu "Like"/"Reply".
 */
const IG_TEXT = `Log In
Sign Up
Never miss a post from abadirizki
Sign up for Instagram to stay in the loop.
By continuing, you agree to Instagram's Terms of Use and Privacy Policy.
Sign up
Log in
abadirizki
•
Follow
Original audio
abadirizki
59w
Nih udah di spill budget pembangunan @strangerhouse13

Tapi please note kalo yg namanya budget sangat tergantung dengan banyak faktor yaa, tetangga! jadi emang bisa beda2

#hometour #rumahmodern #bangunrumah #desainrumah #rumahindustrial #rumah
alhusnakarpetmasjid
8w
Terima kasih sudah dibuka transparan. Budget bangun rumah memang beda tiap daerah, bahan sama upah tukang juga naik turun.
1 like
Reply
herndump
47w
Bikin rumah 100 jt bisa ga?😭
Like
Reply
19.3K
169
October 10, 2025
Log in to like or comment.
More posts from abadirizki
See more posts
Meta
About
Blog
Jobs
Help
API
Privacy`;

/**
 * Fixture dari PROBE ULANG nyata (2026-12-01) terhadap
 * `instagram.com/tetanggaonlinekamu/p/DgXI_SYknyz/`.
 *
 * Layout nyata ini memuat tiga jebakan:
 *   - Baris "•" (dekoratif) di antara handle dan blok.
 *   - Baris "and 3 others" (penanda post kolaboratif).
 *   - Caption penulis dengan bentuk identik seperti komentar
 *     (handle + waktu relatif + teks panjang).
 */
const IG_TEKS_LAYOUT_NYATA = `Log In
Sign Up
Never miss a post from tetanggaonlinekamu
Sign up for Instagram to stay in the loop.
By continuing, you agree to Instagram's Terms of Use and Privacy Policy.
Sign up
Log in
abadirizki
mharfansyah
phidiasindonesia
tetanggaonlinekamu
 and 3 others
tetanggaonlinekamu

17h
Pernah bayangin punya lapangan basket dan mini soccer sendiri di rumah?

Rumah karya arsitek @mharfansyah dari @phidiasindonesia ini dirancang seperti ekosistem mandiri agar semua kebutuhan penghuninya terpenuhi. Mulai dari home office, area komunal yang konsepnya open space, sampai kolam renang dan lapangan di area belakang.

Jadi, mau kerja, istirahat, main, atau olahraga, semuanya bisa dari rumah aja. Mantap kan, Tetangga?

Nonton selengkapnya di YouTube @abadirizki, ya!

#ngobrolbarengarsitek #bangunrumah #rumah2lantai #rumahmodern #desainrumah
vila_talang

1h
Ma sya Allah, kerren mas karyanya dan teem
Like
Reply
firman_rhamdani

13h
👌🏻
2 likes
Reply
casa.di_luhur

13h
Josjis sekali 🙌
Like
Reply
jannah_house_

2h
Masya Allah mantap jiwa raga😍
Like
Reply
mharfansyah

2h
Terimakasih banyak mas @abadirizki dan Tim @tetanggaonlinekamu 🙌❤️
Like
Reply
Log in to like or comment.
More posts from tetanggaonlinekamu
See more posts
Meta
About
Blog
Jobs
Help
API
Privacy`;

/**
 * Caption nyata post di atas (dari `og:description`).
 */
const CAPTION_LAYOUT_NYATA =
  "Pernah bayangin punya lapangan basket dan mini soccer sendiri di rumah? Rumah karya arsitek @mharfansyah dari @phidiasindonesia ini dirancang seperti ekosistem mandiri agar semua kebutuhan penghuninya terpenuhi.";

describe("parseInstagramBio", () => {
  it(" mengambil bio asli dari dalam tanda kutip", () => {
    const bio = parseInstagramBio(META_DESCRIPTION);
    expect(bio).toContain("@tetanggaonlinekamu");
    expect(bio).not.toContain("Followers");
  });

  it(" mengembalikan null saat meta kosong", () => {
    expect(parseInstagramBio(null)).toBeNull();
  });

  it(" mengembalikan null bila tidak ada tanda kutip pembuka", () => {
    expect(parseInstagramBio("163K Followers, 2,012 Following")).toBeNull();
  });
});

describe("parseInstagramCommentBlocks", () => {
  it(" memuat handle komentator", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("herndump");
    expect(handles).toContain("alhusnakarpetmasjid");
  });

  it(" mengambil isi komentar", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const target = hasil.find((row) => row.username === "herndump");
    expect(target?.text).toContain("100 jt");
  });

  it(" mengabaikan baris angka-only", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    expect(hasil.map((row) => row.username)).not.toContain("59");
    expect(hasil.map((row) => row.username)).not.toContain("47");
  });

  it(" tidak memasukkan penghitung like ke isi komentar", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const target = hasil.find((row) => row.username === "herndump");
    expect(target?.text).not.toContain("Like");
    expect(target?.text).not.toContain("Reply");
  });

  it(" melewati blok post sendiri (caption penulis)", () => {
    // Caption "Nih udah di spill budget pembangunan ..." adalah post
    // penulis, bukan komentar — handle pembicaranya harus terpisah.
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    const target = hasil.find((row) => row.username === "alhusnakarpetmasjid");
    expect(target?.text).not.toContain("spill budget pembangunan");
  });

  it(" mengembalikan array kosong untuk teks kosong", () => {
    expect(parseInstagramCommentBlocks("")).toEqual([]);
  });

  it(" mengabaikan baris dekoratif '•' sebagai isi komentar", () => {
    // Probe nyata: baris "•" muncul di antara handle dan blok
    // berikutnya — itu bukan isi komentar.
    const hasil = parseInstagramCommentBlocks(IG_TEXT);
    for (const row of hasil) {
      expect(row.text).not.toContain("•");
      expect(row.text.trim()).not.toBe("•");
    }
  });

  it(" mengabaikan baris 'and N others' sebagai komentar", () => {
    // Probe nyata: "and 3 others" adalah penanda post kolaboratif,
    // bukan komentar — tak boleh jadi handle/comentator palsu.
    const hasil = parseInstagramCommentBlocks(IG_TEKS_LAYOUT_NYATA);
    for (const row of hasil) {
      expect(row.text).not.toContain("and 3 others");
    }
    expect(hasil.map((row) => row.username)).not.toContain("others");
  });

  it(" membuang blok yang mengulang caption penulis", () => {
    // Caption & komentar punya bentuk identik di IG
    // (handle + waktu relatif + teks). Tanpa `captionText`, penulis
    // post ikut ter-register sebagai pengomentator.
    const tanpaCaption = parseInstagramCommentBlocks(IG_TEKS_LAYOUT_NYATA);
    expect(tanpaCaption.map((row) => row.username)).toContain("tetanggaonlinekamu");

    const denganCaption = parseInstagramCommentBlocks(IG_TEKS_LAYOUT_NYATA, {
      captionText: CAPTION_LAYOUT_NYATA,
    });
    expect(denganCaption.map((row) => row.username)).not.toContain("tetanggaonlinekamu");
    // Komentar asli tetap terbaca.
    expect(denganCaption.map((row) => row.username)).toContain("vila_talang");
  });

  it(" membaca handle komentator dari layout post nyata", () => {
    const hasil = parseInstagramCommentBlocks(IG_TEKS_LAYOUT_NYATA, {
      captionText: CAPTION_LAYOUT_NYATA,
    });
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("vila_talang");
    expect(handles).toContain("firman_rhamdani");
    expect(handles).toContain("casa.di_luhur");
  });
});

describe("discoverInstagram", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setInstagramPageTextReader(async () => IG_TEXT);
  });

  it(" menghasilkan item BIO dari bio profil", async () => {
    vi.mocked(fetchPublicProfile).mockResolvedValue({
      username: "abadirizki",
      displayName: "Rizki Abadi",
      avatarUrl: null,
      followers: 163000,
      following: 2011,
      postCount: 1110,
      bio: META_DESCRIPTION,
      url: "https://www.instagram.com/abadirizki/",
      notFound: false,
    });
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([]);

    const hasil = await discoverInstagram({
      handles: ["@abadirizki"],
      limit: 3,
      maxComments: 0,
    });

    expect(hasil.bios.length).toBe(1);
    expect(hasil.bios[0].handle).toBe("abadirizki");
    expect(hasil.bios[0].bio).toContain("@tetanggaonlinekamu");

    const bioItem = hasil.items.find((item) => item.evidenceChannel === "BIO");
    expect(bioItem?.username).toBe("abadirizki");
    expect(bioItem?.bioText).toContain("@tetanggaonlinekamu");
  });

  it(" menghasilkan item COMMENT dari komentar post", async () => {
    vi.mocked(fetchPublicProfile).mockResolvedValue({
      username: "abadirizki",
      displayName: "Rizki Abadi",
      avatarUrl: null,
      followers: 163000,
      following: 2011,
      postCount: 1110,
      bio: META_DESCRIPTION,
      url: "https://www.instagram.com/abadirizki/",
      notFound: false,
    });
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "DPn9HnzCTRq", url: "https://www.instagram.com/reel/DPn9HnzCTRq/" },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: "Nih udah di spill budget pembangunan",
      mediaUrl: null,
      thumbnailUrl: null,
      likeCount: 19000,
      commentCount: 169,
      postedAt: new Date("2025-10-10T00:00:00.000Z"),
      authorHandle: null,
      authorName: null,
      title: "Instagram",
      notFound: false,
    });

    const hasil = await discoverInstagram({
      handles: ["abadirizki"],
      limit: 3,
      maxComments: 5,
    });

    const komentar = hasil.items.filter((item) => item.evidenceChannel === "COMMENT");
    expect(komentar.length).toBeGreaterThan(0);
    const target = komentar.find((item) => item.username === "herndump");
    expect(target?.evidenceText).toContain("100 jt");
    expect(target?.evidenceUrl).toBe("https://www.instagram.com/reel/DPn9HnzCTRq/");
  });

  it(" tidak mendaftarkan penulis post sebagai pengomentator", async () => {
    vi.mocked(fetchPublicProfile).mockResolvedValue({
      username: "tetanggaonlinekamu",
      displayName: "Tetangga Online Kamu",
      avatarUrl: null,
      followers: null,
      following: null,
      postCount: null,
      bio: META_DESCRIPTION,
      url: "https://www.instagram.com/tetanggaonlinekamu/",
      notFound: false,
    });
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      {
        externalId: "DgXI_SYknyz",
        url: "https://www.instagram.com/tetanggaonlinekamu/p/DgXI_SYknyz/",
      },
    ]);
    vi.mocked(fetchPublicPostDetail).mockResolvedValue({
      caption: CAPTION_LAYOUT_NYATA,
      mediaUrl: null,
      thumbnailUrl: null,
      likeCount: null,
      commentCount: null,
      postedAt: new Date("2026-11-30T00:00:00.000Z"),
      authorHandle: null,
      authorName: null,
      title: "Instagram",
      notFound: false,
    });
    setInstagramPageTextReader(async () => IG_TEKS_LAYOUT_NYATA);

    const hasil = await discoverInstagram({
      handles: ["tetanggaonlinekamu"],
      limit: 3,
      maxComments: 10,
    });

    const komentar = hasil.items.filter((item) => item.evidenceChannel === "COMMENT");
    // Penulis post tidak boleh muncul sebagai pengomentator.
    expect(komentar.map((item) => item.username)).not.toContain("tetanggaonlinekamu");
    // Komentar asli tetap terbaca.
    expect(komentar.map((item) => item.username)).toContain("vila_talang");
    // "and 3 others" bukan komentar.
    for (const item of komentar) {
      expect(item.evidenceText).not.toContain("and 3 others");
    }
  });

  it(" melewati profil yang tidak ditemukan", async () => {
    vi.mocked(fetchPublicProfile).mockResolvedValue({
      username: "hantu",
      displayName: null,
      avatarUrl: null,
      followers: null,
      following: null,
      postCount: null,
      bio: null,
      url: "https://www.instagram.com/hantu/",
      notFound: true,
    });

    const hasil = await discoverInstagram({
      handles: ["hantu"],
      limit: 3,
      maxComments: 0,
    });

    expect(hasil.items).toHaveLength(0);
    expect(hasil.bios).toHaveLength(0);
  });

  it(" mencatat error tanpa melempar saat profil gagal", async () => {
    vi.mocked(fetchPublicProfile).mockRejectedValue(new Error("timeout profil"));

    const hasil = await discoverInstagram({
      handles: ["abadirizki"],
      limit: 3,
      maxComments: 0,
    });

    expect(hasil.error).toContain("timeout profil");
    expect(hasil.items).toHaveLength(0);
  });
});
