# Recovery: migrasi Meta OAuth gagal di produksi

## Gejala (terobservasi di server produksi)

```
Error: P3018
Migration name: 20261229134219_add_meta_oauth_connection
Database error code: 42P01
ERROR: relation "SocialOauthState" does not exist
```

Dan sebelum itu:

```
Error: P3012
Migration `20261229133542_add_meta_oauth_state` cannot be rolled back
because it is not in a failed state.
```

## Diagnosis

Kondisi database produksi:

| Yang dicek | Hasil |
|---|---|
| `20261229133542_add_meta_oauth_state` di `_prisma_migrations` | tercatat **applied** |
| `20261229134219_add_meta_oauth_connection` di `_prisma_migrations` | tercatat **failed** (logs: relation does not exist) |
| Tabel `SocialOauthState` di skema | **tidak ada** |

Dua fakta pertama dan ketiga bertentangan: migrasi pertama dicatat selesai,
tapi objek yang seharusnya dibuatnya tak pernah ada.

Konsekuensinya:

- `migrate deploy` melewati 133542 (karena dianggap sudah applied) lalu
  gagal di 134219 dengan 42P01;
- `migrate resolve --rolled-back 20261229133542_...` ditolak dengan
  **P3012**, karena migrasi itu bukan dalam keadaan failed;
- `migrate resolve --applied 20261229133542_...` ditolak dengan
  **P3008**, karena migrasi itu sudah tercatat applied.

Jadi perintah `resolve` biasa tak bisa dipakai untuk kedua migrasi.
Yang perlu: jalankan SQL-nya langsung, lalu samakan riwayat migrasi.

## Akar masalah yang sudah diperbaiki

Migrasi asli dibuat dengan `prisma migrate dev`, yang menulis SELURUH drift
historis yang ia temukan di DB dev — termasuk yang tak ada hubungannya
dengan fitur Meta OAuth:

- `DROP INDEX` untuk dua index yang tak pernah ada (di DB dev maupun DB
  produksi) → inilah yang memicu error 42704 di percobaan pertama;
- `ALTER COLUMN "updatedAt" DROP DEFAULT` untuk sebelas tabel;
- `RENAME CONSTRAINT` untuk tiga foreign key yang sudah bernama lowercase.

Perbaikan ada di commit `069ef71`: kedua migrasi sekarang hanya melakukan
perubahan Meta OAuth dan ditulis idempotent (`IF NOT EXISTS`).

## Solusi: skrip recovery (sudah diuji)

```bash
cd /path/ke/sanata && git pull origin master

cd backend
bash scripts/recover-meta-oauth-migration.sh
```

Skrip melakukan:

1. **Diagnosa** — menampilkan isi riwayat migrasi & keberadaan tabel.
2. **Jalankan SQL migrasi manual** lewat `prisma db execute`. Kedua file
   migrasi sudah ditulis idempotent (`IF NOT EXISTS`), jadi aman walau
   objeknya sudah ada.
3. **Samakan riwayat migrasi** dengan `prisma migrate resolve --applied`.
   Error P3008 ("sudah tercatat applied") dan P3012 ("bukan failed")
   diabaikan karena keduanya justru hasil yang diinginkan.
4. **Verifikasi** — tabel harus punya 9 kolom & 3 index, `migrate status`
   harus melaporkan "Database schema is up to date!", dan tak boleh ada
   migrasi menggantung (`finished_at IS NULL` tanpa `rolled_back_at`).

Output sukses:

```
   OK  SocialOauthState punya 9 kolom
   OK  SocialOauthState punya 3 index
   OK  skema database sinkron (tidak ada migrasi tertunda)
   OK  tidak ada migrasi menggantung (failed tanpa rolled_back)
```

Skrip **idempoten** — boleh dijalankan berulang kali, dan exit code-nya
menggambarkan hasil verifikasi (bukan exit code Prisma).

### Setelah skrip berhasil

```bash
npx prisma generate --schema prisma/schema.prisma
npm run dev:up     # atau cara start produksi Anda
```

## Kalau mau manual (tanpa skrip)

```bash
cd backend
set -a; . ./.env; set +a

# 1) jalankan SQL migrasi secara manual
npx prisma db execute --schema prisma/schema.prisma \
  --file prisma/migrations/20261229133542_add_meta_oauth_state/migration.sql
npx prisma db execute --schema prisma/schema.prisma \
  --file prisma/migrations/20261229134219_add_meta_oauth_connection/migration.sql

# 2) samakan riwayat migrasi (P3008/P3012 itu wajar, abaikan)
npx prisma migrate resolve --applied "20261229133542_add_meta_oauth_state" --schema prisma/schema.prisma || true
npx prisma migrate resolve --applied "20261229134219_add_meta_oauth_connection" --schema prisma/schema.prisma || true

# 3) verifikasi
npx prisma migrate status --schema prisma/schema.prisma
```

Harus keluar: `Database schema is up to date!`

## Kalau migrasi tetap gagal

```bash
npx prisma migrate deploy --schema prisma/schema.prisma 2>&1 | tee /tmp/migrate.log
```

Periksa detail:

```bash
psql "$DATABASE_URL" -c '\d "SocialOauthState"'
psql "$DATABASE_URL" -c 'SELECT migration_name, finished_at, rolled_back_at, applied_steps_count, logs FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;'
```

## Menguji sendiri tanpa menyentuh produksi

Skrip `backend/scripts/test-recovery-script.ts` membuat database bersih,
menerapkan 47 migrasi lama, lalu mereplika kondisi produksi persis
(133542 applied tanpa tabel, 134219 failed dengan logs), menjalankan skrip
recovery, dan memanggilnya lagi untuk uji idempotensi.

```bash
cd backend
set -a; . ./.env; set +a
npx tsx scripts/test-recovery-script.ts
```

Database uji (`sanata_recoverytest`) dihapus otomatis di akhir.

## Catatan

- Jangan pakai `prisma migrate dev` di produksi — perintah itu bisa menulis
  drift ke riwayat migrasi. Untuk produksi selalu `migrate deploy`.
- Jangan `prisma migrate reset` di produksi — perintah itu menghapus data.
- Jangan hapus baris di `_prisma_migrations` manual.
