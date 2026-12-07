/**
 * verify-assets-binary.js — memastikan file biner yang ter-track Git beneran
 * tersimpan sebagai biner, BUKAN sebagai pointer Git LFS.
 *
 * Kenapa skrip ini perlu ada:
 *
 *   `.gitattributes` pernah memuat `*.png filter=lfs ...`. Git LFS repo ini
 *   sudah kehabisan budget, jadi `git lfs push` ditolak GitHub dengan:
 *     "This repository exceeded its LFS budget."
 *   Akibatnya isi PNG yang ter-push ke remote hanya *pointer* LFS (teks
 *   ~130 byte: "version https://git-lfs.github.com/spec/v1 ..."), bukan
 *   gambarnya. Server produksi lalu me-deploy pointer itu sebagai file biasa.
 *
 *   Gejalanya di produksi:
 *     - `GET /brand/sanata-logo-main.png` balas teks pointer, bukan PNG.
 *     - Image optimizer Next.js menolak dengan:
 *       "The requested resource isn't a valid image for
 *        /brand/sanata-logo-main.png received null".
 *
 * Cara kerja (non-destruktif, tanpa menyentuh index):
 *   1. Ambil daftar file biner yang ter-track (ekstensi gambar + `.ico`).
 *   2. Untuk tiap file, baca 4 byte pertama dari INDEKS Git.
 *   3. Kalau isinya diawali baris "version https://git-lfs.github.com/spec",
 *      file itu pointer LFS → gagal.
 *
 * Pointer LFS bisa diperbaiki dengan `git add --renormalize <path>` setelah
 * `.gitattributes` diubah supaya ekstensinya tidak lagi memakai filter LFS.
 */

const { execFileSync } = require("child_process");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

/** Ekstensi yang isinya harus benar-benar biner di repo. */
const EKSTENSI_BINER = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico"]);

/** Awalan teks yang menandai file sebagai pointer Git LFS. */
const PENANDA_LFS = "version https://git-lfs.github.com/spec";

/** Jalankan git dan kembalikan stdout sebagai teks. */
function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

const daftar = git(["ls-files"])
  .split(/\r?\n/)
  .map((b) => b.trim())
  .filter(Boolean)
  .filter((f) => EKSTENSI_BINER.has(path.extname(f).toLowerCase()));

const pointerLfs = [];
const gagalDibaca = [];

for (const file of daftar) {
  let isi;
  try {
    // `:path` = isi di index (apa yang akan ter-commit/ter-push).
    isi = git(["cat-file", "-p", `:${file}`]);
  } catch (err) {
    gagalDibaca.push({ file, pesan: err.message.split("\n")[0] });
    continue;
  }

  if (isi.startsWith(PENANDA_LFS)) {
    pointerLfs.push({ file, ukuran: isi.length });
  }
}

if (gagalDibaca.length > 0) {
  console.error("GAGAL: sebagian file biner tak bisa dibaca dari index Git:");
  for (const g of gagalDibaca) console.error(`  - ${g.file} (${g.pesan})`);
  process.exit(1);
}

if (pointerLfs.length > 0) {
  console.error(
    "GAGAL: file biner berikut tersimpan sebagai pointer Git LFS, bukan isi aslinya."
  );
  console.error("      Isinya tak akan ter-deploy — frontend akan menampilkan gambar rusak.");
  for (const p of pointerLfs) {
    console.error(`  - ${p.file} (${p.ukuran} byte pointer)`);
  }
  console.error("");
  console.error("Perbaikan:");
  console.error("  1. Ubah .gitattributes supaya ekstensi file itu tidak lagi memakai LFS.");
  console.error("  2. Jalankan: git add --renormalize <path>");
  console.error("  3. Commit & push ulang.");
  process.exit(1);
}

console.log(`Aset biner OK — ${daftar.length} file, tak ada pointer Git LFS.`);
