-- Migration: nominal DBM jadi angka mutlak + entri anggaran per lokasi.
--
-- LATAR BELAKANG
-- dokumen acuan (surat deklarasi uang muka yang dipakai lapangan) menyebut
-- nominal dalam rupiah absolut — "Rp 754.000" — dan TIDAK memuat persentase
-- sama sekali di header, tabel budget, maupun blok RECAP. Modul DBM
-- sebelumnya menganggap persentase sebagai input wajib dan menghitung
-- nominal dari nilai kontrak × persentase, sehingga dokumen yang dihasilkan
-- tak bisa menyerupai acuan.
--
-- Perubahan ini:
--   1. `percent` jadi nullable dan diturunkan server (nominal ÷ nilai
--      kontrak) — catatan turunan untuk laporan, bukan penentu nominal;
--   2. `amount` tetap otoritatif dan kini berasal dari pemohon, dengan batas
--      jumlah DBM pada proyek yang tak melebihi nilai kontrak (pemeriksaan
--      batas ini sudah ada dan tidak berubah);
--   3. tabel budget pada dokumen cetak memuat nilai per lokasi (SITE /
--      OFFICE) yang tidak bisa diturunkan dari `amount` saja —misalnya
--      OFFICE tanpa alokasi perlu dicetak sebagai "Rp -"— maka disimpan
--      sebagai JSON pada `budgetEntries`.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.
-- Tabel lama tidak dihapus dan data yang sudah ada tidak dipindahkan.

-- ------------------------------------------------------------------
-- 1) `percent` jadi nullable
-- ------------------------------------------------------------------
-- Data lama tetap utuh: baris yang sudah punya persentase tidak diubah,
-- dan baris baru boleh menyimpan NULL.

ALTER TABLE "cash_advances" ALTER COLUMN "percent" DROP NOT NULL;

-- Persentase kini catatan turunan (nominal ÷ nilai kontrak), yang bisa
-- sangat kecil: Rp 754.000 dari nilai kontrak Rp 12,5 miliar = 0,006%.
-- Dua desimal akan membulatkannya jadi 0,01% sehingga catatan turunan
-- kehilangan makna, jadi presisi kolom diperbesar ke 4 desimal.
ALTER TABLE "cash_advances" ALTER COLUMN "percent" TYPE NUMERIC(7, 4);

-- ------------------------------------------------------------------
-- 2) Entri anggaran per lokasi
-- ------------------------------------------------------------------
-- JSONB, boleh kosong: DBM yang belum diisi datanya tetap valid.

ALTER TABLE "cash_advances" ADD COLUMN IF NOT EXISTS "budgetEntries" JSONB;
