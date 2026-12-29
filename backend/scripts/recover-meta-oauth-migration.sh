#!/usr/bin/env bash
#
# Recovery migrasi Meta OAuth yang gagal di produksi.
#
# KONDISI YANG DIPULIHKAN SKRIP INI:
#
#   Riwayat migrasi (tabel `_prisma_migrations`) bilang:
#     - 20261229133542_add_meta_oauth_state        -> sudah "applied"
#     - 20261229134219_add_meta_oauth_connection    -> "failed"
#
#   Tapi skema database DALAMNYA bilang:
#     - tabel "SocialOauthState" TIDAK ADA
#
#   Dua fakta itu bertentangan: migrasi dicatat selesai, tapi objeknya tak
#   pernah ada. Akibatnya `migrate deploy` melewati 133542 lalu gagal di
#   134219 dengan SQLSTATE 42P01 "relation SocialOauthState does not exist".
#
# YANG DILAKUKAN SKRIP INI (sesuai alur resmi Prisma untuk migrasi gagal):
#
#   1) Diagnosa — tampilkan isi riwayat migrasi & keberadaan tabel.
#   2) Jalankan SQL migrasi secara MANUAL lewat `prisma db execute`.
#      Kedua file migrasi sudah ditulis idempotent (IF NOT EXISTS), jadi
#      aman dijalankan walau objeknya sudah ada.
#   3) Samakan riwayat migrasi dengan `prisma migrate resolve --applied`
#      untuk kedua migrasi.
#   4) Verifikasi — tabel harus ada, 9 kolom, 3 index, dan `migrate status`
#      harus melaporkan "Database schema is up to date!".
#
# SKRIP INI IDEMPOTEN: boleh dijalankan berulang kali.
#
# PEMAKAIAN:
#   cd backend
#   bash scripts/recover-meta-oauth-migration.sh
#
#   Untuk menguji di database lain (override):
#   DATABASE_URL="postgresql://..." bash scripts/recover-meta-oauth-migration.sh

set -euo pipefail

cd "$(dirname "$0")/.."

# Prisma CLI membaca .env sendiri, tapi kita ekspor eksplisit. Override
# dari environment (mis. untuk uji di database lain) harus MENANG, jadi
# override disimpan dulu lalu dipasang ulang setelah .env di-source.
CALLER_DATABASE_URL="${DATABASE_URL:-}"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

if [[ -n "$CALLER_DATABASE_URL" ]]; then
  export DATABASE_URL="$CALLER_DATABASE_URL"
fi

M1="20261229133542_add_meta_oauth_state"
M2="20261229134219_add_meta_oauth_connection"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL belum di-set." >&2
  exit 1
fi

# psql tak bisa parse query param Prisma (?schema=public) — dibuang.
PSQL_URL="${DATABASE_URL%%\?*}"

echo "=============================================="
echo " 1) DIAGNOSA"
echo "=============================================="

echo "-- status migrasi:"
npx prisma migrate status --schema prisma/schema.prisma || true

echo
echo "-- riwayat migrasi (2 terakhir):"
psql "$PSQL_URL" -tAc "
  SELECT migration_name,
         COALESCE(to_char(finished_at, 'YYYY-MM-DD HH24:MI:SS'), 'NULL') AS finished_at,
         COALESCE(to_char(rolled_back_at, 'YYYY-MM-DD HH24:MI:SS'), 'NULL') AS rolled_back_at,
         COALESCE(logs, '') AS logs
  FROM _prisma_migrations
  WHERE migration_name IN ('$M1', '$M2')
  ORDER BY started_at;
"

echo
echo "-- keberadaan tabel SocialOauthState:"
TABLE_EXISTS=$(psql "$PSQL_URL" -tAc "
  SELECT count(*) FROM information_schema.tables
  WHERE table_schema = 'public' AND table_name = 'SocialOauthState';
")
if [[ "$TABLE_EXISTS" == "1" ]]; then
  echo "   tabel SUDAH ADA (langkah 2 akan melompatin's provided checks)"
else
  echo "   tabel BELUM ADA (akan dibuat di langkah 2)"
fi

echo
echo "=============================================="
echo " 2) JALANKAN SQL MIGRASI SECARA MANUAL"
echo "=============================================="
echo "-- (idempotent: aman walau objeknya sudah ada)"

npx prisma db execute --schema prisma/schema.prisma \
  --file "prisma/migrations/$M1/migration.sql"
echo "   $M1 dieksekusi"

npx prisma db execute --schema prisma/schema.prisma \
  --file "prisma/migrations/$M2/migration.sql"
echo "   $M2 dieksekusi"

echo
echo "=============================================="
echo " 3) SAMAKAN RIWAYAT MIGRASI"
echo "=============================================="

# `resolve --applied` menolak dengan P3008 kalau migrasi sudah tercatat
# applied — itu justru hasil yang kita mau, jadi error itu diabaikan.
# `resolve --rolled-back` menolak dengan P3012 kalau migrasi tidak dalam
# keadaan failed — juga diabaikan, karena artinya migrasi itu dianggap
# selesai dan tak perlu di-rollback.
resolve_apply() {
  local migration="$1"
  if npx prisma migrate resolve --applied "$migration" --schema prisma/schema.prisma; then
    echo "   $migration -> ditandai applied"
  else
    echo "   $migration -> sudah tercatat applied (P3008), dilewati"
  fi
}

resolve_apply "$M1"
resolve_apply "$M2"

echo
echo "=============================================="
echo " 4) VERIFIKASI"
echo "=============================================="

echo "-- kolom SocialOauthState:"
psql "$PSQL_URL" -tAc "
  SELECT string_agg(column_name, ', ' ORDER BY ordinal_position)
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'SocialOauthState';
"

echo "-- index SocialOauthState:"
psql "$PSQL_URL" -tAc "
  SELECT string_agg(indexname, ', ' ORDER BY indexname)
  FROM pg_indexes
  WHERE schemaname = 'public' AND tablename = 'SocialOauthState';
"

# `migrate status` keluar dengan kode != 0 kalau masih ada migrasi yang
# gagal, jadi errornya diabaikan di sini — verifikasi dilakukan manual
# di bawah, bukan lewat exit code.
echo "-- status migrasi:"
npx prisma migrate status --schema prisma/schema.prisma || true

echo
echo "-- verifikasi per-nas:"
FAILED=0

COLS=$(psql "$PSQL_URL" -tAc "
  SELECT count(*) FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'SocialOauthState';
")
if [[ "$COLS" == "9" ]]; then
  echo "   OK  SocialOauthState punya 9 kolom"
else
  echo "   GAGAL  SocialOauthState punya ${COLS} kolom (harus 9)"
  FAILED=1
fi

IDX=$(psql "$PSQL_URL" -tAc "
  SELECT count(*) FROM pg_indexes
  WHERE schemaname = 'public' AND tablename = 'SocialOauthState';
")
if [[ "$IDX" == "3" ]]; then
  echo "   OK  SocialOauthState punya 3 index"
else
  echo "   GAGAL  SocialOauthState punya ${IDX} index (harus 3)"
  FAILED=1
fi

STATUS_OUT=$(npx prisma migrate status --schema prisma/schema.prisma 2>&1 || true)
if echo "$STATUS_OUT" | grep -q "Database schema is up to date"; then
  echo "   OK  skema database sinkron (tidak ada migrasi tertunda)"
else
  echo "   GAGAL  skema belum sinkron:"
  echo "$STATUS_OUT" | sed 's/^/        /'
  FAILED=1
fi

# Migrasi yang tercatat failed tapi belum punya finished_at = sisa yang
# bisa memblokir migrasi berikutnya. Tak boleh ada.
BROKEN=$(psql "$PSQL_URL" -tAc "
  SELECT count(*) FROM _prisma_migrations
  WHERE finished_at IS NULL AND rolled_back_at IS NULL;
")
if [[ "$BROKEN" == "0" ]]; then
  echo "   OK  tidak ada migrasi menggantung (failed tanpa rolled_back)"
else
  echo "   GAGAL  ada ${BROKEN} migrasi menggantung:"
  psql "$PSQL_URL" -tAc "
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NULL AND rolled_back_at IS NULL;
  " | sed 's/^/        /'
  FAILED=1
fi

if [[ "$FAILED" != "0" ]]; then
  echo
  echo "RECOVERY BELUM SEPENUHNYA BERHASIL — periksa output di atas."
  exit 1
fi

echo
echo "=============================================="
echo " SELESAI — regenerasi Prisma Client lalu restart:"
echo "   npx prisma generate --schema prisma/schema.prisma"
echo "   npm run dev:up"
echo "=============================================="
