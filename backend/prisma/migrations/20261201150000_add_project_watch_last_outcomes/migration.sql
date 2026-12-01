-- Migration: simpan outcome tiap sumber pada ProjectWatch.lastOutcomes.
--
-- LATAR BELAKANG
-- Panel admin "Pantau Proyek" menampilkan panel "Status Sumber". Spec §10.2
-- mewajibkan kartu per sumber — termasuk sumber yang hidup, misalnya
-- `Threads #bangunrumah ✅ 20`.
--
--_endpoint lama `GET /sources/status` hanya mengembalikan sumber yang
-- DITOLAK robots.txt (Facebook, Pinterest, Reddit, TikTok, IG hashtag).
-- Sumber AKTIF — Threads & Instagram, yang justru sumber utama modul ini —
-- tak pernah tampil, sehingga admin tak bisa membedakan "sumber sehat
-- tapi belum dijalankan" dari "sumber mati".
--
-- SOLUSI
-- Kolom JSON `lastOutcomes` pada `project_watches` menyimpan outcome tiap
-- sumber dari run terakhir. Endpoint status membaca kolom ini dan
-- menggabungkannya dengan daftar sumber yang diblokir.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

DO $$ BEGIN
    ALTER TABLE "project_watches"
        ADD COLUMN "lastOutcomes" JSONB;
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;
