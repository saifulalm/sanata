# Recovery: migrasi Meta OAuth gagal di produksi (SQLSTATE 42704)

## Gejala

```
Error: P3018
A migration failed to apply. New migrations cannot be applied before the error is recovered from.
Migration name: 20261229133542_add_meta_oauth_state
Database error code: 42704
ERROR: index "scraped_lead_profiles_sourcePostId_idx" does not exist
```

## Penyebab

Migrasi itu dibuat dengan `prisma migrate dev`, yang menulis SELURUH drift
historis yang ia temukan di DB dev — termasuk yang tak ada hubungannya
dengan fitur Meta OAuth:

- `DROP INDEX` untuk dua index yang tak pernah ada (di DB dev maupun DB
  produksi) → inilah yang memicu error 42704;
- `ALTER COLUMN "updatedAt" DROP DEFAULT` untuk sebelas tabel;
- `RENAME CONSTRAINT` untuk tiga foreign key yang sudah bernama lowercase.

Perbaikan sudah ada di commit `069ef71`: kedua migrasi sekarang hanya
melakukan perubahan Meta OAuth dan ditulis idempotent
(`IF NOT EXISTS` / `IF EXISTS`).

## Langkah recovery

### 1. Tarik kode terbaru

```bash
cd /path/ke/sanata
git pull origin master
git log --oneline -1     # harus 069ef71 atau lebih baru
```

### 2. Tandai migrasi yang gagal sebagai rolled-back

```bash
cd backend
set -a; . ./.env; set +a
npx prisma migrate resolve --rolled-back "20261229133542_add_meta_oauth_state"
```

Output yang diharapkan:
```
Migration 20261229133542_add_meta_oauth_state marked as rolled back.
```

### 3. Jalankan ulang migrasi

```bash
npx prisma migrate deploy --schema prisma/schema.prisma
```

Sekarang migrasinya bersih dan idempotent, jadi aman dijalankan.

### 4. Kalau tabel SocialOauthState sudah terlanjur dibuat

Kalau langkah 2 gagal dengan "table already exists", berarti tabel sudah
terpasang dari percobaan pertama. Dans itu, jangan jalankan `deploy` — tandai
saja sebagai applied:

```bash
npx prisma migrate resolve --applied "20261229133542_add_meta_oauth_state"
npx prisma migrate resolve --applied "20261229134219_add_meta_oauth_connection"
npx prisma migrate status --schema prisma/schema.prisma
```

`20261229134219` memakai `ADD COLUMN IF NOT EXISTS`, jadi aman di mana pun.

### 5. Regenerate Prisma Client & restart

```bash
npx prisma generate --schema prisma/schema.prisma
npm run dev:up     # atau cara start produksi Anda
```

### 6. Verifikasi

```bash
npx prisma migrate status --schema prisma/schema.prisma
```

Harus keluar:
```
Database schema is up to date!
```

Lalu cek tabelnya:

```bash
psql "$DATABASE_URL" -c '\d "SocialOauthState"'
```

Harus ada kolom: `id, userId, provider, redirectUri, createdAt, consumedAt,
attachedAt, connectionId, payload`.

## Kalau migrasi tetap gagal

Tambah dump detail:

```bash
npx prisma migrate deploy --schema prisma/schema.prisma 2>&1 | tee /tmp/migrate.log
```

Dan periksa apa yang sudah terpasang:

```bash
psql "$DATABASE_URL" -c '\d "SocialOauthState"'
psql "$DATABASE_URL" -c 'SELECT migration_name, finished_at, rolled_back_at, logs FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;'
```

## Catatan

Jangan pakai `prisma migrate dev` di produksi — perintah itu bisa menulis
drift ke riwayat migrasi. Untuk produksi selalu `migrate deploy`.
