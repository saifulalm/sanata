-- Konsolidasi kredensial: satu slot kredensial = satu baris ApiCredential.
--
-- LATAR BELAKANG
-- --------------
-- Sebelumnya tiap rahasia punya sumbernya sendiri yang tersebar:
--   - AI             -> env (BLUEPACK_API_KEY / AI_API_KEY) ATAU baris ApiCredential
--   - OpenWA API key -> env (OPENWA_API_KEY) ATAU baris ApiCredential
--                       (tapi resolver-nya tak pernah didaftarkan, jadi
--                        kredensial dari panel praktis tidak pernah dipakai)
--   - SMTP           -> env saja
--   - Meta/Telegram  -> env saja
--
-- Akibatnya ada dua sumber kebenaran untuk nilai yang sama dan tidak ada
-- aturan tegas mana yang menang. Panel admin pun tak bisa mengelola
-- sebagian kredensial sama sekali.
--
-- SOLUSI
-- ------
-- Kolom `key` memberi setiap baris ApiCredential identitas slot yang stabil
-- (mis. `ai.primary`, `openwa.api_key`, `smtp.password`, `meta.app_secret`).
-- Resolver pusat (`services/credentialResolver.service.ts`) mencari berdasarkan
-- key itu; kalau slot belum diisi di panel, ia jatuh ke variabel environment
-- sebagai cadangan. Jadi admin bisa memindahkan kredensial ke panel tanpa
-- mengubah kode, dan environment tetap berfungsi sebagai fallback.
--
-- Kolom ini opsional (NULL) supaya baris lama — termasuk yang diisi lewat
-- skrip seed — tetap valid. Baris tanpa `key` hanya bisa dibaca lewat
-- pencarian berbasis provider, bukan lewat slot.

-- Enum baru: callback Meta dan webhook Telegram kini punya provider sendiri.
--
-- CATATAN URUTAN: `ALTER TYPE ... ADD VALUE` harus dieksekusi sebelum baris
-- baru memakai nilai enum tersebut.
ALTER TYPE "ApiCredentialProvider" ADD VALUE IF NOT EXISTS 'META_WEBHOOK';
ALTER TYPE "ApiCredentialProvider" ADD VALUE IF NOT EXISTS 'TELEGRAM_WEBHOOK';

-- Slot kredensial yang stabil.
ALTER TABLE "ApiCredential" ADD COLUMN IF NOT EXISTS "key" TEXT;

-- Unik tapi mengizinkan banyak NULL (PostgreSQL memperlakukan NULL berbeda
-- dalam unique index), jadi baris tanpa slot tetap boleh banyak.
CREATE UNIQUE INDEX IF NOT EXISTS "ApiCredential_key_key" ON "ApiCredential"("key");
