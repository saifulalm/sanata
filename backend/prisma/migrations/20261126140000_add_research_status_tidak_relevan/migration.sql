-- Migration: tambah status `TIDAK_RELEVAN` untuk sumber riset konstruksi.
--
-- LATAR BELAKANG
-- Enum `ResearchSourceStatus` sebelumnya hanya punya lima nilai, dan
-- `GAGAL_SUNYI` dipakai untuk dua kondisi berbeda yang tak sama:
--
-- 1. Sumber merespons tapi feed-nya memang kosong (sumber bermasalah).
-- 2. Sumber merespons, isi feed-nya ada, tapi SEMUA item-nya dibuang
--    filter relevansi konstruksi untuk kata kunci tersebut (sumber sehat,
--    kata kuncinya yang tak cocok).
--
-- Kondisi (2) sering terjadi pada feed situs konstruksi umum. Menandainya
-- "Kosong" membuat admin menduga sumbernya mati lalu menonaktifkannya —
-- padahal sumbernya baik-baik saja.
--
-- Nilai baru ini hanya enum; kolom `ResearchSource.lastStatus` bertipe
-- String, jadi tidak ada data yang perlu dimigrasikan.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    ALTER TYPE "ResearchSourceStatus" ADD VALUE IF NOT EXISTS 'TIDAK_RELEVAN';
EXCEPTION
    WHEN others THEN NULL;
END $$;
