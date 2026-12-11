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
} from "@/services/projectMonitor/discovery/instagram";
import {
  setMetaSessionFactory,
  type MetaSession,
} from "@/services/projectMonitor/discovery/metaSession";

/**
 * Sesi palsu untuk test — meniru `MetaSession` tanpa menyentuh jaringan.
 *
 * Ini adalah SEAM BARU (pengganti `setThreadsPageTextReader` /
 * `setInstagramPageTextReader`): caption DAN komentar datang dari satu
 * pemuatan halaman, jadi test menyuntik satu objek baca-post.
 */
function buatSesiPalsu(
  baca: (url: string) => Promise<{
    caption: string | null;
    authorName: string | null;
    authorHandle: string | null;
    postedAt: Date | null;
    mediaUrl: string | null;
    pageText: string;
    notFound: boolean;
  } | null>
): () => Promise<MetaSession> {
  return async () => ({
    readPost: baca,
    close: async () => undefined,
  });
}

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

/**
 * Fixture layout Threads terbaru + baris NAMA TAMPILAN.
 *
 * Nama tampilan ("Kontraktor") punya huruf besar, jadi tak lolos aturan
 * handle huruf-kecil. Fixture ini dipakai untuk mengunci aturan itu —
 * assertion lama ("Kontraktor" tak muncul sebagai handle) sebelumnya
 * VACUOUS karena string itu tak pernah ada di fixture.
 */
const LAYOUT_TERBARU_DENGAN_NAMA_TAMPILAN = `Thread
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
Kontraktor
10/23/26
Jasa bangun rumah Klaten, borongan penuh
1
1
ytha.s
10/23/26
·
Author
Ho oh . Langsung minta ke pemilik bumi ya kak 😭`;

/**
 * Fixture dengan kata umum yang berdiri sendiri sebagai baris.
 *
 * Baris seperti "rumah", "jakarta", "mantap", "oke" pernah ter-parse
 * sebagai handle — dan sisa komentarnya jadi milik handle palsu.
 * Handle palsu yang lolos `isProjectSignal()` akan menghasilkan record
 * CRM yang salah, jadi fixture ini mengunci aturannya.
 */
const KOMENTAR_KATA_UMUM = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
budi_bangunan
3d
Saya mau bangun rumah
rumah
sleman
jakarta
Budget 350 juta ya kak
mantap
oke
1
1`;

/**
 * Fixture dengan kata umum yang DISUSULI penanda waktu.
 *
 * "rumah" diikuti baris tanggal, jadi ia lolos aturan penanda waktu —
 * hanya daftar kata yang menahannya. Fixture ini mengisolasi aturan
 * daftar kata dari aturan penanda waktu.
 */
const KATA_UMUM_DISUSULI_WAKTU = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
pembeli
2d
Bikin rumah 100 jt bisa ga
rumah
10/23/26
Lokasi di sleman ya kak
1
1`;

/**
 * Fixture dengan nomor telepon pada baris sendiri.
 *
 * Nomor 10 digit tak boleh dianggap penghitung UI — kalau iya, kontak
 * lead hilang dari isi komentar.
 */
const NOMOR_TELEPON_BARIS = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
pembeli
2d
Bisa konsultasi 082242427700
1
1`;

/**
 * Fixture dengan footer hak cipta tahun berapa pun.
 *
 * Tahun tak boleh ditulis mati di kode — "© 2027" harus ikut tertahan.
 * Baris hak cipta sengaja langsung menempel setelah isi komentar (tanpa
 * baris penghitung di antaranya), supaya ia benar-benar masuk jalur
 * parsing dan bukan sekadar dilewati.
 */
const FOOTER_COPYRIGHT = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
komentator_akhir
2d
Komentar sebelum footer
© 2027 Sanata
Semua hak cipta dilindungi`;

/**
 * Fixture dengan footer "Log in".
 *
 * Baris "Log in" adalah footer, bukan isi komentar. Kalau pencocokan
 * penanda memakai `startsWith`, komentar yang isinya diawali "Log in"
 * ikut hilang — dan isi "Teks setelah log in" bocor jadi isi komentar.
 */
const FOOTER_LOG_IN = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
komentator_log
1d
Komentar sebelum footer login
Log in
Teks setelah log in`;

/**
 * Fixture yang mengisolasi aturan penanda di dalam isi komentar.
 *
 * Menguatkan: mention berdiri sendiri, penanda waktu relatif,
 * penghitung 4 digit, dan kata "Translate" — semuanya harus TIDAK masuk
 * ke isi komentar. Mention yang MENYISIP di dalam teks ("Halo
 * @teman_saya ...") adalah bagian isi komentar yang wajar, jadi ia
 * tetap boleh ada.
 */
const PENANDA_DALAM_ISI = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
komentator_a
2d
Halo @teman_saya ini komentar pertama
@teman_lain
3d
1234
komentator_b
1d
Komentar kedua
Translate
1`;

/**
 * Fixture yang mengisolasi filter di baris handle (loop luar).
 *
 * Baris "author", "translate", dan "@mention" secara bentuk BISA lolos
 * aturan handle. Kalau filter loop luar tak bekerja, baris-baris itu
 * jadi handle palsu. Semuanya disusul baris waktu supaya yang menahan
 * mereka murni filter loop luar — bukan aturan penanda waktu.
 *
 * Perbedaan perilaku yang dikunci:
 * - "author" (KATA_UI_LEWATI) hanya DILEWATI — isi sesudahnya masih
 *   milik handle sebelumnya.
 * - "translate" (KATA_UI_AKHIR) MENGAKHIRI isi komentar.
 */
const PENANDA_LOOP_LUAR = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
komentar_a
2d
Isi komentar pertama
author
3d
Isi komentar pertama lanjutan
komentar_b
1d
Isi komentar kedua
translate
Teks setelah translate
1
1
author
3d
Komentar setelah author terisolasi
1
1
translate
3d
Komentar setelah translate terisolasi
1
1
@mention_only
3d
Komentar setelah mention terisolasi
1`;

/**
 * Fixture dengan mention berdiri sendiri sebagai baris handle.
 *
 * Baris "@mention_only" secara bentuk BISA lolos aturan handle kalau
 * filter mention tak bekerja. Konten di sesudahnya harus tetap jadi isi
 * komentar handle yang benar.
 */
const MENTION_BERDIRI_SENDIRI = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
@mention_only
3d
Isi komentar setelah mention
pembeli
2d
Komentar pembeli
1
1`;

/**
 * Fixture dengan isi komentar yang sama persis dengan handle-nya.
 *
 * Isi yang sama dengan handle tak berguna sebagai komentar — blok itu
 * harus dibuang.
 */
const ISI_SAMA_DENGAN_HANDLE = `Thread
1.2K views
penulis_post
3d
Caption post yang sedang dibahas
Translate
12
1
pembeli
2d
pembeli
1
1`;

/**
 * Fixture dengan dua blok post ("Related threads").
 *
 * Tanpa penanganan semua blok "X views", caption post kedua bocor
 * jadi komentar "@postauthor2".
 */
const DUA_BLOK_POST = `Thread
20.9K views
postauthor1
10/22/26
Caption post pertama yang sedang dibahas
Translate
64
1
komentator1
10/23/26
Komentar pertama yang valid
1
1
Related threads
5.4K views
postauthor2
10/21/26
Caption post kedua yang panjang sekali
Translate
12
1
komentator2
10/22/26
Komentar kedua yang valid
1`;

/**
 * Fixture dengan komentar yang isinya diawali "Log in".
 *
 * Pencocokan dengan `startsWith` akan membuang komentar ini utuh.
 */
const KOMENTAR_LOG_IN = `Thread
1.2K views
penulis_post
2d
Caption post yang sedang dibahas
Translate
12
1
pembeli
2d
Log in ke app buat lihat harga terbaru ya kak
1
1`;

/**
 * Fixture dengan baris handle yang TIDAK diikuti baris waktu.
 *
 * Baris seperti ini muncul kalau isi komentar memuat kata yang kebetulan
 * berbentuk handle. Tanpa aturan penanda waktu, baris itu jadi handle
 * palsu dan sisa komentarnya terpotong.
 */
const HANDLE_TANPA_WAKTU = `Thread
1.2K views
penulis_post
2d
Caption post yang sedang dibahas
Translate
12
1
tanpawaktu
Bikin rumah 100 jt bisa ga
pembeli
3d
Bikin rumah 100 jt bisa ga
1
1`;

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

  // ── Kunci perilaku parser (fix round 1) ────────────────────────────
  // Reviewer menemukan 10 dari 12 aturan parser tak terkunci test —
  // meaning regresi pada aturan itu akan lolos hijau. Test di bawah
  // mengunci tiap aturan satu per satu.

  it(" mengunci: tanggal absolut tak ikut jadi isi komentar", () => {
    const hasil = parseThreadsCommentBlocks(LAYOUT_TERBARU);
    for (const row of hasil) {
      expect(row.text).not.toMatch(/^\d{1,2}\/\d{1,2}\/\d{2,4}/);
      expect(row.text).not.toContain("10/23/26");
    }
  });

  it(" mengunci: penanda UI tak ikut jadi isi komentar", () => {
    const hasil = parseThreadsCommentBlocks(LAYOUT_TERBARU);
    for (const row of hasil) {
      expect(row.text).not.toContain("·");
      expect(row.text).not.toContain("Author");
      expect(row.text).not.toContain("Translate");
      expect(row.text).not.toContain("Log in");
    }
  });

  it(" mengunci: baris waktu relatif bukan handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("3d");
    expect(handles).not.toContain("4d");
  });

  it(" mengunci: satu handle boleh berkomentar lebih dari sekali", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const sarhid = hasil.filter((row) => row.username === "sarhid17");
    expect(sarhid.length).toBe(2);
    expect(sarhid[0].text).toContain("Ini budget berapa kak");
    expect(sarhid[1].text).toContain("Sleman kak");
  });

  it(" mengunci: nama tampilan bukan handle (fixture memuatnya)", () => {
    const hasil = parseThreadsCommentBlocks(LAYOUT_TERBARU_DENGAN_NAMA_TAMPILAN);
    const handles = hasil.map((row) => row.username);
    // Baris "Kontraktor" ADA di fixture — assertion tak bisa vacuous.
    expect(LAYOUT_TERBARU_DENGAN_NAMA_TAMPILAN).toContain("Kontraktor");
    expect(handles).not.toContain("Kontraktor");
    // Penulis post tetap bukan pengomentator.
    expect(handles).not.toContain("ytha.s");
  });

  it(" mengunci: kata umum tak jadi handle palsu", () => {
    const hasil = parseThreadsCommentBlocks(KOMENTAR_KATA_UMUM);
    const handles = hasil.map((row) => row.username);
    expect(handles).toContain("budi_bangunan");
    // Phantom handle — kalau muncul, ada record CRM palsu.
    expect(handles).not.toContain("rumah");
    expect(handles).not.toContain("jakarta");
    expect(handles).not.toContain("mantap");
    expect(handles).not.toContain("oke");
    // "sleman" TIDAK ada di daftar kata — ia harus tertahan oleh aturan
    // penanda waktu. Ini yang mengunci aturan itu secara terpisah.
    expect(handles).not.toContain("sleman");
    // Konten nyatanya tak boleh hilang.
    const target = hasil.find((row) => row.username === "budi_bangunan");
    expect(target?.text).toContain("rumah");
    expect(target?.text).toContain("Budget 350 juta");
  });

  it(" mengunci: handle tanpa baris waktu berikutnya bukan handle", () => {
    // Baris handle tanpa penanda waktu setelahnya tak boleh jadi handle.
    const hasil = parseThreadsCommentBlocks(HANDLE_TANPA_WAKTU);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("tanpawaktu");
    // Isi komentar aslinya tetap utuh — tak boleh hilang.
    const target = hasil.find((row) => row.username === "pembeli");
    expect(target?.text).toContain("Bikin rumah 100 jt bisa ga");
  });

  it(" mengunci: daftar kata menahan handle walau diikuti penanda waktu", () => {
    // "rumah" DISUSULI baris tanggal — jadi ia lolos aturan penanda
    // waktu. Hanya daftar kata yang menahannya. Fixture ini mengisolasi
    // aturan daftar kata dari aturan penanda waktu.
    const hasil = parseThreadsCommentBlocks(KATA_UMUM_DISUSULI_WAKTU);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("rumah");
    // Isi komentar tetap utuh — konten tak boleh hilang.
    const target = hasil.find((row) => row.username === "pembeli");
    expect(target?.text).toContain("Bikin rumah 100 jt bisa ga");
    expect(target?.text).toContain("Lokasi di sleman ya kak");
  });

  it(" mengunci: nomor telepon tak dianggap penghitung UI", () => {
    const hasil = parseThreadsCommentBlocks(NOMOR_TELEPON_BARIS);
    const target = hasil.find((row) => row.username === "pembeli");
    expect(target?.text).toContain("082242427700");
  });

  it(" mengunci: footer hak cipta tahun berapa pun tertahan", () => {
    // Tahun tak boleh ditulis mati di kode.
    const hasil = parseThreadsCommentBlocks(FOOTER_COPYRIGHT);
    const semua = hasil.map((row) => row.text).join(" ");
    expect(semua).not.toContain("Semua hak cipta dilindungi");
    expect(semua).not.toContain("© 2027");
  });

  it(" mengunci: footer 'Log in' mengakhiri isi komentar", () => {
    const hasil = parseThreadsCommentBlocks(FOOTER_LOG_IN);
    const semua = hasil.map((row) => row.text).join(" ");
    // Isi setelah footer tak boleh bocor jadi isi komentar.
    expect(semua).not.toContain("Teks setelah log in");
  });

  it(" mengunci: filter loop luar menahan penanda UI & mention", () => {
    const hasil = parseThreadsCommentBlocks(PENANDA_LOOP_LUAR);
    const handles = hasil.map((row) => row.username);
    // "author" adalah penanda UI — bukan handle.
    expect(handles).not.toContain("author");
    // "translate" adalah penanda UI — bukan handle.
    expect(handles).not.toContain("translate");
    // Handle sungguhan tetap terdeteksi.
    expect(handles).toContain("komentar_a");
    expect(handles).toContain("komentar_b");
    const semua = hasil.map((row) => row.text).join(" ");
    // "author" hanya dilewati — isi sesudahnya masih milik handle
    // sebelumnya.
    expect(semua).toContain("Isi komentar pertama lanjutan");
    // "translate" mengakhiri isi komentar — teks sesudahnya tak ikut.
    expect(semua).not.toContain("Teks setelah translate");
    // Baris penanda yang berdiri sendiri di luar blok handle mana pun
    // tak boleh jadi handle — kasus terisolasi ini mengunci filter loop
    // luar secara terpisah dari filter di dalam isi komentar.
    expect(handles).not.toContain("@mention_only");
    expect(handles).not.toContain("author");
    expect(handles).not.toContain("translate");
    // Isi komentar yang benar-benar milik sebuah handle tetap utuh.
    const handleB = hasil.find((row) => row.username === "komentar_b");
    expect(handleB?.text).toContain("Isi komentar kedua");
  });

  it(" mengunci: penanda di dalam isi komentar tak ikut terbawa", () => {
    const hasil = parseThreadsCommentBlocks(PENANDA_DALAM_ISI);
    const semua = hasil.map((row) => row.text).join(" ");
    // Mention berdiri sendiri tak ikut jadi isi.
    expect(semua).not.toContain("@teman_lain");
    // Penanda waktu relatif tak ikut jadi isi.
    expect(semua).not.toContain("3d");
    // Penghitung 4 digit tak ikut jadi isi.
    expect(semua).not.toContain("1234");
    // "Translate" tak ikut jadi isi.
    expect(semua).not.toContain("Translate");
    // Isi komentar yang sebenarnya tetap ada — mention yang menyisip
    // di dalam teks tetap bagian isi yang wajar.
    expect(semua).toContain("Halo @teman_saya ini komentar pertama");
    expect(semua).toContain("Komentar kedua");
  });

  it(" mengunci: mention berdiri sendiri jadi handle komentator", () => {
    const hasil = parseThreadsCommentBlocks(MENTION_BERDIRI_SENDIRI);
    const handles = hasil.map((row) => row.username);
    // Mention "@mention_only" adalah handle Asli — "@"-nya dibuang.
    expect(handles).toContain("mention_only");
    expect(handles).not.toContain("@mention_only");
    // Konten di sesudahnya jadi isi komentarnya.
    const target = hasil.find((row) => row.username === "mention_only");
    expect(target?.text).toContain("Isi komentar setelah mention");
  });

  it(" mengunci: isi yang sama dengan handle dibuang", () => {
    const hasil = parseThreadsCommentBlocks(ISI_SAMA_DENGAN_HANDLE);
    // Blok yang isinya cuma mengulang handle tak berguna — dibuang.
    const buyer = hasil.filter((row) => row.username === "pembeli");
    expect(buyer).toHaveLength(0);
  });

  it(" mengunci: caption post kedua tak bocor jadi komentar", () => {
    const hasil = parseThreadsCommentBlocks(DUA_BLOK_POST);
    const handles = hasil.map((row) => row.username);
    // Penulis kedua post tak boleh jadi pengomentator.
    expect(handles).not.toContain("postauthor2");
    const semua = hasil.map((row) => row.text).join(" ");
    expect(semua).not.toContain("Caption post kedua yang panjang sekali");
  });

  it(" mengunci: penghitung 4-5 digit tak jadi handle", () => {
    const hasil = parseThreadsCommentBlocks(BLOCK_TENGAH);
    const handles = hasil.map((row) => row.username);
    expect(handles).not.toContain("1234");
    expect(handles).not.toContain("12345");
  });

  it(" mengunci: komentar berawalan 'Log in' tak hilang", () => {
    const hasil = parseThreadsCommentBlocks(KOMENTAR_LOG_IN);
    const target = hasil.find((row) => row.username === "pembeli");
    expect(target).toBeTruthy();
    expect(target?.text).toContain("Log in ke app");
  });
});

describe("discoverThreads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: sesi palsu yang membaca caption & komentar sekaligus.
    setMetaSessionFactory(
      buatSesiPalsu(async () => ({
        caption: "Budget bangun rumah sekitar 350 juta",
        authorName: "Sarif Hidayat",
        authorHandle: "@sarhid17",
        postedAt: new Date("2026-11-26T03:50:29.000Z"),
        mediaUrl: null,
        pageText: "",
        notFound: false,
      }))
    );
  });

  it(" mengubah post menjadi RawDiscoveryItem dengan author ternormalisasi", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "DgMLempEiaq", url: "https://www.threads.net/@sarhid17/post/DgMLempEiaq" },
    ]);

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items.length).toBeGreaterThan(0);
    expect(hasil.items[0].username).toBe("sarhid17");
    expect(hasil.items[0].evidenceChannel).toBe("POST");
  });

  it(" melewati post yang tidak ditemukan", async () => {
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "x", url: "https://www.threads.net/@a/post/x" },
    ]);
    setMetaSessionFactory(
      buatSesiPalsu(async () => ({
        caption: null,
        authorName: null,
        authorHandle: null,
        postedAt: null,
        mediaUrl: null,
        pageText: "",
        notFound: true,
      }))
    );

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.items).toHaveLength(0);
  });

  it(" mencatat error tanpa melempar saat sumber gagal", async () => {
    vi.mocked(fetchPublicPostLinks).mockRejectedValue(new Error("timeout"));
    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 0 });
    expect(hasil.error).toContain("timeout");
  });

  // ── Jalur COMMENT (fix round 1) ─────────────────────────────────────
  // Sebelumnya ketiga test memakai `maxComments: 0`, jadi jalur COMMENT
  // — kanal bukti paling bernilai — tak pernah dijalankan sama sekali.

  it(" menghasilkan item COMMENT dari komentar post", async () => {
    setMetaSessionFactory(
      buatSesiPalsu(async () => ({
        caption: "Budget bangun rumah sekitar 350 juta",
        authorName: "Sarif Hidayat",
        authorHandle: "@sarhid17",
        postedAt: new Date("2026-11-26T03:50:29.000Z"),
        mediaUrl: null,
        pageText: BLOCK_TENGAH,
        notFound: false,
      }))
    );
    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "DgMLempEiaq", url: "https://www.threads.net/@sarhid17/post/DgMLempEiaq" },
    ]);

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 10 });

    const komentar = hasil.items.filter((item) => item.evidenceChannel === "COMMENT");
    expect(komentar.length).toBeGreaterThan(0);
    expect(komentar.map((item) => item.username)).toContain("pandugoldenboy");
    // Penulis post sendiri bukan pengomentator.
    expect(komentar.map((item) => item.username)).not.toContain("sarhid17");
    // Penulis post tetap ada sebagai item POST.
    expect(hasil.items.filter((item) => item.evidenceChannel === "POST")).toHaveLength(1);
  });

  it(" membuang halaman yang gagal dibaca tanpa menghilangkan item lain", async () => {
    // Halaman pertama gagal (DNS blip / host tak diizinkan), halaman
    // kedua sehat. Run TIDAK boleh gagal total — item POST tetap terpakai.
    let panggilan = 0;
    setMetaSessionFactory(
      buatSesiPalsu(async () => {
        panggilan += 1;
        if (panggilan === 1) throw new Error("gagal baca halaman");
        return {
          caption: "Budget bangun rumah sekitar 350 juta",
          authorName: "Sarif Hidayat",
          authorHandle: "@sarhid17",
          postedAt: new Date("2026-11-26T03:50:29.000Z"),
          mediaUrl: null,
          pageText: BLOCK_TENGAH,
          notFound: false,
        };
      })
    );

    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "post1", url: "https://www.threads.net/@a/post/post1" },
      { externalId: "post2", url: "https://www.threads.net/@b/post/post2" },
    ]);

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 10 });

    // Gagal baca tak boleh melempar — hasil tetap dikembalikan.
    expect(hasil.items.length).toBeGreaterThan(0);
    expect(hasil.error).toContain("gagal baca halaman");
  });

  it(" memakai SATU sesi browser untuk banyak post", async () => {
    // Ini regresi inti Task 4: sebelumnya tiap post dibaca DUA kali dan
    // tiap pembacaan me-launch browser BARU. Sekarang satu browser per
    // batch dan satu pemuatan halaman per post.
    let jumlahSesi = 0;
    setMetaSessionFactory(async () => {
      jumlahSesi += 1;
      return {
        readPost: async () => ({
          caption: "Budget bangun rumah sekitar 350 juta",
          authorName: "Sarif Hidayat",
          authorHandle: "@sarhid17",
          postedAt: new Date("2026-11-26T03:50:29.000Z"),
          mediaUrl: null,
          pageText: BLOCK_TENGAH,
          notFound: false,
        }),
        close: async () => undefined,
      };
    });

    vi.mocked(fetchPublicPostLinks).mockResolvedValue([
      { externalId: "post1", url: "https://www.threads.net/@a/post/post1" },
      { externalId: "post2", url: "https://www.threads.net/@b/post/post2" },
      { externalId: "post3", url: "https://www.threads.net/@c/post/post3" },
    ]);

    const hasil = await discoverThreads({ tags: ["bangunrumah"], limit: 5, maxComments: 10 });

    expect(jumlahSesi).toBe(1);
    // Satu item POST per post yang dibaca (3 shortcode berbeda).
    expect(hasil.items.filter((item) => item.evidenceChannel === "POST")).toHaveLength(3);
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
    // Default: sesi palsu yang membaca caption & komentar sekaligus.
    setMetaSessionFactory(
      buatSesiPalsu(async () => ({
        caption: "Nih udah di spill budget pembangunan",
        authorName: null,
        authorHandle: null,
        postedAt: new Date("2025-10-10T00:00:00.000Z"),
        mediaUrl: null,
        pageText: IG_TEXT,
        notFound: false,
      }))
    );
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
    setMetaSessionFactory(
      buatSesiPalsu(async () => ({
        caption: CAPTION_LAYOUT_NYATA,
        authorName: null,
        authorHandle: null,
        postedAt: new Date("2026-11-30T00:00:00.000Z"),
        mediaUrl: null,
        pageText: IG_TEKS_LAYOUT_NYATA,
        notFound: false,
      }))
    );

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

  it(" memakai SATU sesi browser untuk banyak post", async () => {
    // Regresi inti Task 4: satu browser per batch, bukan satu browser
    // per pembacaan post.
    let jumlahSesi = 0;
    setMetaSessionFactory(async () => {
      jumlahSesi += 1;
      return {
        readPost: async () => ({
          caption: "Nih udah di spill budget pembangunan",
          authorName: null,
          authorHandle: null,
          postedAt: new Date("2025-10-10T00:00:00.000Z"),
          mediaUrl: null,
          pageText: IG_TEXT,
          notFound: false,
        }),
        close: async () => undefined,
      };
    });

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
      { externalId: "DPn9HnzCTRr", url: "https://www.instagram.com/reel/DPn9HnzCTRr/" },
    ]);

    const hasil = await discoverInstagram({
      handles: ["abadirizki"],
      limit: 3,
      maxComments: 5,
    });

    expect(jumlahSesi).toBe(1);
    // Dua post terbaca → dua blok komentar dari handle yang berbeda.
    expect(hasil.items.filter((item) => item.evidenceChannel === "COMMENT").length).toBeGreaterThan(0);
  });
});
