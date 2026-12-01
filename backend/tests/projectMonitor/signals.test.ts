import { describe, expect, it } from "vitest";
import { normalizeHandle, deriveTags, extractLocation, analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

describe("normalizeHandle", () => {
  it(" membuang tanda @ di depan", () => {
    expect(normalizeHandle("@sudutsipil")).toBe("sudutsipil");
  });

  it(" menggabungkan handle yang ditulis dua kali (@a@a)", () => {
    expect(normalizeHandle("@dony@architecture")).toBe("donyarchitecture");
  });

  it(" membuang sufiks /post/<id> dari URL profil", () => {
    expect(normalizeHandle("@sarhid17/post/DgMLempEiaq")).toBe("sarhid17");
  });

  it(" mengembalikan null untuk handle kosong", () => {
    expect(normalizeHandle("@")).toBeNull();
    expect(normalizeHandle(null)).toBeNull();
  });
});

describe("deriveTags", () => {
  it(" mengubah frasa ber-spasi menjadi tag tanpa spasi", () => {
    expect(deriveTags("bangun rumah")).toContain("bangunrumah");
  });

  it(" mengembalikan tag lowercase", () => {
    expect(deriveTags("BangunRumah")).toContain("bangunrumah");
  });

  it(" membuang karakter yang tak sah untuk URL tag", () => {
    for (const tag of deriveTags("renovasi & gambar!")) {
      expect(tag).toMatch(/^[a-z0-9_]+$/);
    }
  });
});

describe("analyzeSignal", () => {
  it(" memberi HOT_LEAD untuk orang yang mengunggah progres renovasi", () => {
    const hasil = analyzeSignal("Progress renovasi kamar sudah jadi, sekarang ganti atap");
    expect(hasil.intentLabel).toBe("HOT_LEAD");
    expect(hasil.intentScore).toBeGreaterThanOrEqual(60);
  });

  it(" mendeteksi peran PEMILIK_PROYEK", () => {
    const hasil = analyzeSignal("Renovasi rumah saya, budget 350 juta");
    expect(hasil.role).toBe("PEMILIK_PROYEK");
  });

  it(" mendeteksi peran KONTRAKTOR", () => {
    const hasil = analyzeSignal("Jasa bangun rumah borongan, kami terima bangun se-Indonesia");
    expect(hasil.role).toBe("KONTRAKTOR");
  });

  it(" mendeteksi peran MATERIAL", () => {
    const hasil = analyzeSignal("Distributor material, harga semen ready stok");
    expect(hasil.role).toBe("MATERIAL");
  });

  it(" memberi ASKING_INFO untuk orang yang minta estimasi biaya", () => {
    const hasil = analyzeSignal("Mau bangun 2 rumah, biayanya berapa ya?");
    expect(hasil.intentLabel).toBe("ASKING_INFO");
  });

  it(" mengekstrak lokasi", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di Sleman, budget 400 juta");
    expect(hasil.locationText).toBe("sleman");
  });

  it(" tidak memberi lokasi untuk frasa umum", () => {
    const hasil = analyzeSignal("Sedang bangun rumah di rumah");
    expect(hasil.locationText).toBeNull();
  });
});

describe("isProjectSignal", () => {
  it(" menolak artikel berita umum", () => {
    expect(isProjectSignal("10 tips bangun rumah murah untuk pemula")).toBe(false);
  });

  it(" menerima orang yang sedang mengerjakan proyek", () => {
    expect(isProjectSignal("Sudah pondasi nih, minggu depan ngecor")).toBe(true);
  });

  it(" menerima orang yang punya rencana konkret", () => {
    expect(isProjectSignal("Rencana renovasi dapur, budget 50 juta")).toBe(true);
  });
});

/**
 * REGRESI FALSE-POSITIVE (Tahap A).
 *
 * Teks-teks di bawah ini SEHARUSNYA bukan signal proyek: tidak ada orang
 * yang sedang membangun, merencanakan bangunan, atau meminta bantuan
 * konstruksi. Sebagian besar dulu dianggap signal karena frasa umum
 * ("budget", "topping", "pindah ke", "gimana ya", "finishing", "sudah jadi")
 * tanpa konteks konstruksi ikut cocok.
 */
describe("isProjectSignal — regresi false-positive", () => {
  const FALSE_POSITIVES: ReadonlyArray<[string, string]> = [
    ["Budget Kluadi 30 juta", "menyebut budget tanpa objek bangunan"],
    ["budget makan 20 juta", "anggaran bertopik makan, bukan konstruksi"],
    [
      "10 tips bangun rumah murah untuk pemula dengan budget 5 juta",
      "artikel tips, bukan orang yang membangun",
    ],
    ["Topping up game ini", "topping up game, bukan topping up pekerjaan"],
    ["Pindah ke SERVER linux", "pindah ke server, bukan pindah ke lokasi proyek"],
    ["gimana ya guys", "sapaan umum, bukan minta bantuan konstruksi"],
    ["Sudah jadi langganan premium", "langganan, bukan proyek jadi selesai"],
    ["skincare finishing product", "finishing produk skincare, bukan finishing bangunan"],
  ];

  for (const [teks, alasan] of FALSE_POSITIVES) {
    it(`menolak: ${teks} (${alasan})`, () => {
      expect(isProjectSignal(teks)).toBe(false);
    });
  }
});

/**
 * REGRESI SKOR PER-GRUP.
 *
 * Aturan: satu kategori bukti dihitung SATU KALI, bukan per frasa.
 * Contoh: "progress" + "sudah jadi" + "ganti atap" semuanya kategori
 * SEDANG_DIKERJAKAN → bobot 40, bukan 120.
 */
describe("analyzeSignal — skor per-grup kategori", () => {
  it("tidak menjumlahkan bobot per frasa dalam satu kategori", () => {
    // Tiga frasa SEDANG_DIKERJAKAN ("sudah pondasi", "sudah ngecor", "sudah cat").
    const hasil = analyzeSignal("Sudah pondasi, sudah ngecor, sudah cat");
    expect(hasil.intentScore).toBe(40);
  });

  it("memberi 65 untuk contoh progres renovasi (dua kategori)", () => {
    // "progress" (SEDANG_DIKERJAKAN) 40 + "renovasi kamar" (RENCANA_KONKRET)
    // 25 = 65. Tidak ada MENYEBUT_ANGKA karena teksnya tak menyebut angka,
    // dan "sudah jadi"/"ganti atap" tetap satu kategori SEDANG_DIKERJAKAN.
    const hasil = analyzeSignal("Progress renovasi kamar sudah jadi, sekarang ganti atap");
    expect(hasil.intentScore).toBe(65);
  });

  it("memberi 80 untuk tiga kategori yang cocok sekali masing-masing", () => {
    // SEDANG_DIKERJAKAN 40 ("progres") + RENCANA_KONKRET 25 ("renovasi kamar",
    // "budget") + MENYEBUT_ANGKA 15 ("juta") = 80.
    const hasil = analyzeSignal("Renovasi kamar budget 50 juta, progres renovasi sudah jadi");
    expect(hasil.intentScore).toBe(80);
  });

  it("tidak menambah 2x bobot untuk frasa ganda dari kategori yang sama", () => {
    // "topping up" sekaligus mengandung "topping up" & "topping" (dan
    // "sudah jadi" pernah ikut terhitung) — tetap satu kategori = 40.
    const hasil = analyzeSignal("Sudah pondasi minggu depan topping up");
    expect(hasil.intentScore).toBe(40);
  });

  it("memberi label GENERAL_DISCUSSION untuk teks lemah tanpa frasa evidence", () => {
    const hasil = analyzeSignal("Halo semua, apa kabar hari ini?");
    expect(hasil.intentScore).toBeLessThan(30);
    expect(hasil.intentLabel).toBe("GENERAL_DISCUSSION");
  });

  it("menurunkan skor dengan penanda negatif", () => {
    const negatif = analyzeSignal("rencana tahun depan bangun rumah");
    const biasa = analyzeSignal("bangun rumah");
    expect(negatif.intentScore).toBeLessThan(30);
    expect(negatif.intentScore).toBeLessThanOrEqual(biasa.intentScore);
    expect(negatif.intentLabel).toBe("GENERAL_DISCUSSION");
  });
});

/**
 * REGRESI FIX ROUND 2 (Tahap B2).
 *
 * Dua masalah ditemukan setelah fix round 1:
 * (1) RECALL REGRESSION — "Budget bangun rumah 300 juta" adalah lead
 *     proyek nyata, tapi tidak lolos gerbang karena "bangun rumah" dan
 *     "budget" sama-sama kategori non-gerbang.
 * (2) FALSE-POSITIVE — teks instruksional (tips/cara/panduan) ikut
 *     terbaca sebagai signal, dan token konstruksi terlalu longgar
 *     ("bangun"/"renovasi" adalah kata kerja, bukan objek bangunan).
 */
describe("isProjectSignal — fix round 2", () => {
  it("menerima rencana umum yang menyebut anggaran eksplisit", () => {
    expect(isProjectSignal("Budget bangun rumah 300 juta")).toBe(true);
  });

  it("menolak konten instruksional (tips/cara/panduan)", () => {
    expect(isProjectSignal("10 tips renovasi kamar murah untuk pemula")).toBe(false);
    expect(isProjectSignal("10 tips bangun rumah murah untuk pemula")).toBe(false);
    expect(
      isProjectSignal("10 tips bangun rumah murah untuk pemula dengan budget 5 juta"),
    ).toBe(false);
    expect(isProjectSignal("Panduan lengkap membangun rumah dari pondasi sampai atap")).toBe(
      false,
    );
    expect(isProjectSignal("Cara membangun rumah subscribers")).toBe(false);
  });

  it("tidak menganggap kata kerja sebagai token konstruksi", () => {
    expect(isProjectSignal("Renovasi bridal makeup studio")).toBe(false);
  });

  it("tetap menerima objek bangunan yang eksplisit", () => {
    expect(isProjectSignal("Renovasi kamar")).toBe(true);
    expect(isProjectSignal("Jasa bangun rumah borongan")).toBe(true);
    expect(isProjectSignal("Sedang bangun rumah di Sleman")).toBe(true);
  });
});

/**
 * REGRESI EKSTRAKSI LOKASI.
 *
 * Dulu KOTA_DI_KABUPATEN punya entri ganda ("bandung" 2x, "sleman" 2x,
 * "malang" 2x). Duplikasi tidak mengubah hasil ekstraksi, tapi tetap harus
 * dirapikan supaya daftar kota jadi satu sumber yang bersih.
 */
describe("extractLocation — duplikasi kota sudah dirapikan", () => {
  it("mengenali kota yang pernah terduplikasi", () => {
    expect(extractLocation("Bangun di Sleman")).toBe("sleman");
    expect(extractLocation("Bangun di Bandung")).toBe("bandung");
    expect(extractLocation("Bangun di Malang")).toBe("malang");
  });

  it("tetap membedakan kota yang memang berbeda", () => {
    expect(extractLocation("Bangun di Solo")).toBe("solo");
    expect(extractLocation("Bangun di Surakarta")).toBe("surakarta");
    expect(extractLocation("Bangun di Bantul")).toBe("bantul");
    expect(extractLocation("Bangun di Kulon Progo")).toBe("kulon progo");
  });
});

/**
 * REGRESI FIX ROUND 3 (Tahap B3).
 *
 * Enam masalah yang ditemukan setelah fix round 2:
 * (1) "cara" & "aplikasi" terlalu agresif sebagai penanda instruksional —
 *     padahal "Cara saya bangun rumah" adalah lead orang yang sedang
 *     membangun, bukan artikel.
 * (2) "harga" sebagai penanda anggaran membuat artikel harga bangunan
 *     ("Harga bangun rumah 2025 terbaru") terbaca sebagai signal.
 * (3) "m2" dicocokkan dengan batas kata sehingga "100m2" tak terdeteksi.
 * (4) Token "lantai" ikut nyangkut di "lantai mobil".
 * (5) Token objek bangunan bermakna (kitchen/toilet/ruko/gudang/pabrik)
 *     ikut dibuang sehingga "Renovasi kitchen" tak terbaca.
 * (6) Batas kata token belum diuji nyata ("diameter", "menyatap").
 */
describe("isProjectSignal — fix round 3", () => {
  it("tidak menganggap 'cara' sebagai penanda instruksional", () => {
    expect(isProjectSignal("Cara saya bangun rumah")).toBe(true);
    expect(isProjectSignal("Cara saya renovasi kamar")).toBe(true);
  });

  it("tidak menganggap 'aplikasi' sebagai penanda instruksional", () => {
    expect(isProjectSignal("Aplikasi epoxy lantai untuk renovasi kamar")).toBe(true);
  });

  it("tetap menolak konten instruksional berbasis kata nomina", () => {
    expect(isProjectSignal("10 tips renovasi kamar murah untuk pemula")).toBe(false);
    expect(isProjectSignal("Panduan lengkap membangun rumah dari pondasi sampai atap")).toBe(
      false,
    );
  });

  it("tidak memakai 'harga' sebagai penanda anggaran", () => {
    expect(isProjectSignal("Harga bangun rumah 2025 terbaru")).toBe(false);
    expect(isProjectSignal("Harga rumah baru di Bandung")).toBe(false);
  });

  it("tetap menerima penyebutan anggaran yang sah", () => {
    expect(isProjectSignal("Budget bangun rumah 300 juta")).toBe(true);
    expect(isProjectSignal("Bangun rumah borongan 300 juta")).toBe(true);
  });

  it("mengenali 'm2' tanpa batas kata", () => {
    expect(isProjectSignal("Bangun rumah 100m2")).toBe(true);
    expect(isProjectSignal("Bangun rumah 100 m2")).toBe(true);
    expect(isProjectSignal("Bangun rumah 50m2")).toBe(true);
  });

  it("tidak menghitung 'lantai' yang diikuti kata kendaraan sebagai token", () => {
    expect(isProjectSignal("Renovasi lantai mobil")).toBe(false);
    expect(isProjectSignal("Sedang renovasi lantai mobil")).toBe(false);
  });

  it("tetap menghitung 'lantai' sebagai objek bangunan", () => {
    expect(isProjectSignal("Renovasi lantai atas")).toBe(true);
    expect(isProjectSignal("Renovasi lantai rumah")).toBe(true);
  });

  it("memulihkan token objek bangunan yang terhapus", () => {
    expect(isProjectSignal("Renovasi kitchen")).toBe(true);
    expect(isProjectSignal("Renovasi toilet")).toBe(true);
    expect(isProjectSignal("Bangun ruko dua lantai")).toBe(true);
    expect(isProjectSignal("Renovasi bridal makeup studio")).toBe(false);
  });

  it("menegakkan batas kata token", () => {
    expect(isProjectSignal("Renovasi diameter")).toBe(false);
    expect(isProjectSignal("Diameter 10 meter")).toBe(false);
    expect(isProjectSignal("Sedang menyataplap")).toBe(false);
  });
});

/**
 * REGRESI FIX ROUND 4 (Tahap B4).
 *
 * Dua masalah yang ditemukan setelah fix round 3:
 * (1) RECALL REGRESSION — "lantai" dicabut dari daftar penanda
 *     anggaran/ukuran, sehingga "Bangun rumah 2 lantai" & "Bangun rumah
 *     dua lantai" (lead proyek nyata menurut Spec §6.1 "Menyebutkan
 *     angka") ikut ter-reject. "lantai" dipulihkan sebagai penanda
 *     ukuran, TANPA mengorbankan pengecualian lantai kendaraan.
 * (2) FALSE-POSITIVE — kata generik "proyek" masih jadi token objek
 *     konstruksi, sehingga "Saya bangun proyek software" terbaca signal
 *     (pesan WA ke orang yang salah). Kata "proyek" sendiri tak boleh
 *     jadi token objek; frasa "proyek bangun" tetap sah sebagai evidence.
 */
describe("isProjectSignal — fix round 4", () => {
  it("memulihkan 'lantai' sebagai penanda ukuran", () => {
    expect(isProjectSignal("Bangun rumah 2 lantai")).toBe(true);
    expect(isProjectSignal("Bangun rumah dua lantai")).toBe(true);
  });

  it("tetap mengecualikan lantai kendaraan", () => {
    expect(isProjectSignal("Renovasi lantai mobil")).toBe(false);
    expect(isProjectSignal("Sedang renovasi lantai mobil")).toBe(false);
    expect(isProjectSignal("Renovasi lantai kereta")).toBe(false);
    expect(isProjectSignal("Renovasi lantai sepeda")).toBe(false);
  });

  it("tetap menghitung 'lantai' sebagai objek bangunan", () => {
    expect(isProjectSignal("Renovasi lantai atas")).toBe(true);
    expect(isProjectSignal("Renovasi lantai rumah")).toBe(true);
  });

  it("tidak memakai kata 'proyek' sebagai token objek konstruksi", () => {
    expect(isProjectSignal("Saya bangun proyek software")).toBe(false);
    expect(isProjectSignal("Saya bangun proyek aplikasi")).toBe(false);
  });

  it("tetap menangkap lead proyek nyata yang menyebut 'proyek'", () => {
    expect(isProjectSignal("Proyek bangun rumah saya")).toBe(true);
  });
});

/**
 * Task 6 — frasa "bikin rumah" (sinonim "bangun rumah").
 *
 * Kalimat "Bikin rumah 100 jt bisa ga?" adalah lead ASLI — hasil probe
 * nyata Instagram (spec §3.4, IG @herndump). Sebelumnya tak terbaca
 * karena "bikin rumah" tak ada di daftar frasa, sehingga lead yang
 * paling kaya justru hilang.
 */
describe("isProjectSignal — frasa 'bikin rumah'", () => {
  it(" membaca 'bikin rumah' + angka anggaran sebagai signal", () => {
    expect(isProjectSignal("Bikin rumah 100 jt bisa ga?")).toBe(true);
  });

  it(" classifies 'Bikin rumah 100 jt bisa ga?' sebagai ASKING_INFO", () => {
    const hasil = analyzeSignal("Bikin rumah 100 jt bisa ga?");
    expect(hasil.intentLabel).toBe("ASKING_INFO");
    expect(hasil.intentScore).toBeGreaterThanOrEqual(30);
  });

  it(" tetap menolak 'bikin rumah' tanpa penanda anggaran (judul artikel)", () => {
    expect(isProjectSignal("Cara bikin rumah murah dari nol")).toBe(false);
  });

  it(" tetap menolak 'bikin rumah' pada konten instruksional", () => {
    expect(isProjectSignal("Tips bikin rumah 100 jt")).toBe(false);
  });
});
