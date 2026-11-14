# Progress — Jadwal Scraping Topik Media Sosial (13 November 2026)

Sesi ini melanjutkan `local-d7a07ae4…` (migrasi domain + scraping IG/Threads).
Fokus: menutup celah yang **konsisten ditandai terbuka** di tiga progress file
sebelumnya — *jadwal scraping topik media sosial*:

| Progress file | Status lama |
|---|---|
| `progress-admin-integration-2026-11-12.md` | ❌ Belum diimplementasikan |
| `progress-referensi-harga-2026-11-12.md` | ❌ Belum diimplementasikan |
| `progress-referensi-harga-2026-11-13.md` | ❌ Belum diimplementasikan |
| `progress-social-media.md` | ❌ Belum diimplementasikan |

Semua Areanya sudah ditutup: migrasi domain `@sanata.id` → `@sanatagroup.id`
sudah jalan, password default `admin123`/`admin123` sudah aktif, scraping
Instagram/Threads per-handle sudah terverifikasi end-to-end.

---

## 📋 Rencana Implementasi

### Arsitektur

Meniru pola **jadwal scraping harga** yang sudah terbukti jalan
(`ScrapeSchedule` + `ScrapeRun` + `scrapeScheduler.service`), tapi untuk topik:

| Komponen | Harga (existing) | Topik (baru) |
|---|---|---|
| Tabel config | `ScrapeSchedule` | `SocialTopicSchedule` |
| Tabel log | `ScrapeRun` | `SocialTopicScheduleRun` |
| Service data | `scrapeSchedule.service.ts` | `socialTopicSchedule.service.ts` |
| Service runtime | `scrapeScheduler.service.ts` | `socialTopicScheduler.service.ts` |
| Controller | `hargaReferensi.controller.ts` | `socialTopic.controller.ts` (tambah) |
| Route | `/api/harga-referensi/schedules*` | `/api/social-topics/schedules*` |
| UI | `referensi-harga/jadwal/` | `social-topics/jadwal/` |

### Isi Scheduler Topik

Jadwal_topik = (keyword, sumber[], limit, cron, timezone, simpanOtomatis).

Eksekusi:
1. Ambil config dari DB.
2. Panggil `topicService.searchTopics()` (sudah ada — dipakai panel Riset Topik).
3. Simpan hasilnya ke `SocialTopic` via `topicService.persistTopics()`.
4. Update `lastStatus`/`lastMessage`/`lastRunAt`/`nextRunAt` + tulis log `SocialTopicScheduleRun`.

### Keputusan Desain

| Keputusan | Alasan |
|---|---|
| Jadwal **tidak** memakai tabel `ScrapeSchedule` | Tabel itu terikat `regionId` (harga daerah) — tak relevan untuk topik. Model terpisah lebih bersih. |
| Cron reuse `node-cron` | Sudah terpasang & dipakai `scrapeScheduler.service.ts`. |
| `computeNextRun` duplikat sebagai helper lokal | Helper harga sudah ada tapi tidak diekspor; topik butuh Calculation sendiri dengan timezone sama. |
| Scheduler topik **terpisah** dari scheduler harga | Failure satu tidak boleh mematikan yang lain. |
| Topik tersimpan **opsional** per jadwal | Ada admin yang mau lihat hasil tanpa mengotori database. |

---

## ✅ Done — Celah yang Ditutup

### 1. Lapisan Database

| Objek | Detail |
|---|---|
| Migration | `backend/prisma/migrations/20261116090000_add_social_topic_schedules/migration.sql` |
| Tabel config | `SocialTopicSchedule` — name, description, keyword, sources (`Json`), limitPerSource, cronExpression, timezone, saveTopics, isActive, lastRunAt, lastStatus, lastMessage, lastTopicCount, nextRunAt, createdById |
| Tabel log | `SocialTopicScheduleRun` — scheduleId, status, message, topicCount, startedAt, finishedAt, durationMs |
| Index | `SocialTopicSchedule.nextRunAt`, `SocialTopicSchedule.isActive`, `SocialTopicScheduleRun.scheduleId` |

### 2. Backend (MVC)

| Layer | File | Isi |
|---|---|---|
| Route | `src/routes/socialTopic.routes.ts` | 8 endpoint di bawah `/api/social-topics/schedules` |
| Controller | `src/controllers/socialTopic.controller.ts` | `listSchedules`, `listScheduleRuns`, `createSchedule`, `getSchedule`, `updateSchedule`, `runSchedule`, `deleteSchedule` |
| Service data | `src/services/socialTopicSchedule.service.ts` | CRUD jadwal + ringkasan + hitung `nextRunAt` (timezone-aware) |
| Service runtime | `src/services/socialTopicScheduler.service.ts` | Task `node-cron` per jadwal aktif, gap minimum antar eksekusi, start/stop bersih |
| Validator | `src/validators/socialTopic.validator.ts` | Skema Zod create/update/list/run |
| Config | `src/config/cors.ts` | Resolver origin CORS terpusat (HTTP + Socket.IO) |
| Hook | `src/index.ts` | Scheduler topik di-start/stop bareng lifecycle backend |

### 3. Frontend

| Objek | File |
|---|---|
| Halaman | `frontend-next/src/app/admin/(dashboard)/social-topics/jadwal/page.tsx` |
| Panel | `frontend-next/src/app/admin/(dashboard)/social-topics/jadwal/JadwalTopikPanel.tsx` |
| Client API | `frontend-next/src/lib/socialTopicClient.ts` |
| Server API | `frontend-next/src/lib/socialTopicApi.ts` |
| Tipe & query | `frontend-next/src/lib/socialTopicResources.ts` |

Entry point: `/admin/social-topics/jadwal` — ditautkan dari halaman Riset Topik.

---

## 🔧 Verifikasi yang Dijalankan

| Verifikasi | Hasil |
|---|---|
| `python3 scripts/verify-topic-schedule-api.py` | **38/38 pemeriksaan LOLOS** (login, list, runs, create, detail, update parsial, run manual, cron ngawur → 400, sumber kosong → 422, id ngawur → 404, tanpa token → 401, delete → 200 + 404) |
| `tsc --noEmit -p frontend-next/tsconfig.json` | Bersih (0 error) |
| `npm run build` (frontend-next) | Sukses |
| `npm run build` (backend) | Sukses |
| Uji browser end-to-end (localhost:5001) | Buat jadwal → submit OK; Jalankan → "3 topik ditemukan — 3 tersimpan"; Nonaktifkan → status NONAKTIF + `nextRunAt` kosong; Hapus → baris hilang, total turun |
| Uji clamp `limitPerSource` | Input `999` → terklem ke `50` (sebelumnya terkirim `105`/`10999` → 422) |
| `npx tsx scripts/verify-cors-origin.ts` | **16/16 pemeriksaan LOLOS** (daftar origin, checker, delegate, simulasi kontrak `cors` 2.8.x) |
| Uji CORS end-to-end (`curl` + header `Origin`) | `127.0.0.1:5001` → `Access-Control-Allow-Origin` echoed + `Allow-Credentials: true`; `localhost:5001` → echoed; `https://evil.example.com` → **tanpa** header (ditolak) |
| Panel admin via `http://127.0.0.1:5001` | Render penuh, tabel jadwal terbaca, tanpa pesan "Backend admin tidak dapat dijangkau" |
| `tsc --noEmit -p backend/tsconfig.json` | Bersih (0 error) |
| Sanitasi data uji | Topik uji & jadwal uji dihapus dari DB setelah verifikasi |

---

## 🔧 Pitfall yang Ditemukan

### 1. Kolom JSON `sources` menyimpan string, bukan array

Prisma kolom `Json` menyimpan string sebagai *JSON scalar* (`"GOOGLE_NEWS"`), bukan array
(`["GOOGLE_NEWS"]`). Akibatnya `sources.includes(...)` selalu `false` dan validasi
min-1 gagal. **Fix:** bungkus dengan `Prisma.Json` saat menyimpan, dan normalkan
saat membaca (kalau string → `[value]`).

### 2. Urutan route Express menentukan mana yang tertangkap

`GET /schedules/runs` yang didaftarkan **setelah** `GET /schedules/:id` akan
tertangkap parameter `:id` dan membalas 404. Route literal harus didaftarkan
lebih dulu. Pola yang sama pernah terjadi pada route `/trend` & `/schedules`.

### 3. `limitPerSource` tak terklem di UI → 422 "Validation failed"

`onChange` lama memakai `Number(e.target.value) || 10`, sehingga tidak ada clamp
yang menjaga nilai tetap di dalam batas. Ketik angka besar → state & payload
melebihi batas backend (50) → 422 dengan pesan generik "Validation failed" tanpa
menunjuk field mana yang salah. **Fix dua sisi:**
- UI: clamp nilai ke rentang 1–50 saat onChange (`Math.min/max` + `Math.trunc`).
- Pesan: helper `formatAdminError()` di `adminApi.client.ts` merakit
  `errors: [{ path, message }]` dari 422 jadi pesan yang bisa dibaca admin.

### 4. CORS: `localhost` vs `127.0.0.1` — dua lapis bug

**Gejala:** panel admin menampilkan "Backend admin tidak dapat dijangkau"
padahal backend sehat — permintaan XHR diblokir browser.

**Penyebab lapis 1 — allowlist satu origin.** `cors({ origin: env.clientUrl })`
hanya menerima `http://localhost:5001` persis. Akses via `http://127.0.0.1:5001`
→ diblokir.

**Penyebab lapis 2 — kontrak delegate CORS.** Percobaan pertama memakai
predicate boolean `(origin) => boolean`, padahal paket `cors` 2.8.x memanggil
opsi `origin` sebagai `origin(requestOrigin, callback)`. Akibatnya callback
tak pernah dipanggil → **request menggantung tanpa respons**, gejalanya mirip
backend mati (`curl` timeout, bukan error).

**Fix:** resolver origin terpusat di `src/config/cors.ts`:
- `resolveAllowedOrigins()` — origin eksplisit + varian loopback (port sama).
- `createOriginChecker()` — predicate boolean untuk logika internal.
- `createCorsOriginDelegate()` — delegate `(requestOrigin, callback)` yang
  dipakai Express **dan** Socket.IO (kontraknya sama).

Domain asing tetap ditolak; hanya origin loopback dengan port yang cocok
yang otomatis diizinkan. Origin produksi tambahan diatur lewat env baru
`ADDITIONAL_CLIENT_URLS` (dipisah koma).

**Test regresi:** `backend/scripts/verify-cors-origin.ts` → 16/16 pemeriksaan
lolos (daftar origin, checker, delegate, simulasi kontrak `cors` 2.8.x).

### 5. EPERM saat build backend

`tsx watch` menahan query engine Prisma sehingga `prisma generate` / build
gagal dengan EPERM. **Fix:** hentikan proses dev lebih dulu, baru build.

### 6. `npm run start` di Windows tidak menerima `PORT=5001`

Script `start` dijalankan lewat `cmd.exe`, sehingga `PORT=5001 next start`
dianggap perintah tak dikenal. **Fix:** jalankan `npx next start -p 5001`.

---

*Terakhir diperbarui: 13 November 2026*
