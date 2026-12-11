-- Migration: metrik search share untuk SocialPost.
--
-- LATAR BELAKANG
--Tim ingin mengukur "search share" — berapa persen tayangan post yang
-- datang dari pencarian. Sumber angkanya adalah analytics native platform,
-- diisi manual oleh admin (modul opensource tidak punya akses ke Search
-- Console/Insights API secara andal).
--
-- CATATAN PENTING
-- 1) Tidak ada kolom `totalViews` yang baru. Kolom `viewCount` yang sudah
--    ada tetap menjadi sumber total views; API hanya mengekspos alias
--    `totalViews` supaya klien tidak perlu tahu nama kolom aslinya.
-- 2) `searchShare` SELALU dihitung di server dari `searchViews / viewCount`.
--    Nilai dari klien tidak pernah dipercaya maupun disimpan apa adanya.
-- 3) Tidak ada backfill: post lama tidak punya asal Search yang dapat
--    dipercaya, jadi nilainya dibiarkan NULL.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

ALTER TABLE "SocialPost" ADD COLUMN IF NOT EXISTS "searchViews" INTEGER;
ALTER TABLE "SocialPost" ADD COLUMN IF NOT EXISTS "searchQueries" JSONB;
ALTER TABLE "SocialPost" ADD COLUMN IF NOT EXISTS "searchShare" DOUBLE PRECISION;
