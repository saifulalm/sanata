-- Migration: kunci dedup tunggal ProjectSignal via kolom evidenceKey.
--
-- LATAR BELAKANG
-- Unique lama compound ("platform", "username", "evidenceUrl") tidak pernah
-- menegakkan dedup ketika evidenceUrl NULL, karena di Postgres NULL != NULL.
-- Akibatnya jalur dedup (upsert) praktis buntu, dan Prisma 5.22 mengetikkan
-- compound-unique dengan kolom nullable sebagai `evidenceUrl: string`
-- (non-nullable), sehingga `upsert({ where: { platform_username_evidenceUrl } })`
-- secara tipe tidak bisa dipakai saat evidenceUrl null.
--
-- SOLUSI
-- Kolom non-null `evidenceKey` = kunci dedup deterministik dari
-- (platform, username, evidenceChannel, evidenceText), dihitung di APLIKASI.
-- `@@unique([evidenceKey])` menjadi SATU unique tunggal.
-- `evidenceUrl` tetap ada dan nullable (untuk audit/tautan ke sumber), tapi
-- tidak lagi bagian kunci unik.
--
-- Script idempoten supaya aman untuk DB baru maupun DB yang sudah terisi.

-- ------------------------------------------------------------------
-- 1) Tambah kolom evidenceKey (default sementara hanya biar baris lama aman)
-- ------------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE "project_signals"
        ADD COLUMN "evidenceKey" TEXT NOT NULL DEFAULT '';
EXCEPTION
    WHEN duplicate_column THEN null;
END $$;

-- ------------------------------------------------------------------
-- 2) Isi baris lama dengan nilai distinct (based on id) supaya unique
--    index baru bisa dibuat tanpa bentrok. Baris lama tidak pernah punya
--    kunci dedup yang benar, jadi placeholder ini cukup & deterministik.
-- ------------------------------------------------------------------

UPDATE "project_signals"
SET "evidenceKey" = 'legacy:' || "id"
WHERE "evidenceKey" IS NULL OR "evidenceKey" = '';

-- ------------------------------------------------------------------
-- 3) Buang unique compound lama (constraint basi yang tak sesuai schema)
-- ------------------------------------------------------------------

DROP INDEX IF EXISTS "project_signals_platform_username_evidenceUrl_key";

-- ------------------------------------------------------------------
-- 4) Unique tunggal baru
-- ------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS "project_signals_evidenceKey_key"
    ON "project_signals"("evidenceKey");

-- ------------------------------------------------------------------
-- 5) Hapus default sementara.
--    Kolom WAJIB diisi aplikasi (Prisma selalu mengirimnya karena non-null).
--    Default '' berbahaya: dua baris yang lupa mengirim key akan bentrok
--    satu sama lain — lebih baik INSERT gagal cepat daripada diam-diam ambigu.
-- ------------------------------------------------------------------

ALTER TABLE "project_signals" ALTER COLUMN "evidenceKey" DROP DEFAULT;
