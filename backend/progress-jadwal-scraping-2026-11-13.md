# Progress — Integrasi Referensi Harga AHSP (13 November 2026, sesi lanjutan)

Sesi ini melanjutkan `progress-referensi-harga-2026-11-13.md`. Fokus: menutup
satu-satunya celah yang masih tersisa di laporan sebelumnya — **zadwal scraping
otomatis** — plus memperbaiki bug ekstraksi satuan yang ditemukan saat
menguji fitur tersebut.

---

## ✅ Done — Fitur Baru: Jadwal Scraping Otomatis

| # | Celah | Gejala | Perbaikan | Verifikasi |
|---|---|---|---|---|
| 1 | Tidak ada penjadwalan scraping | Harga daerah hanya bisa diperbarui manual | Tabel `ScrapeSchedule` + `ScrapeRun`, service, controller, routes | Jadwal terdaftar, jalan, persist setelah restart |
| 2 | Scheduler mati setelah restart backend | Task cron hanya ada di memori | `reloadAllScheduleTasks()` membaca ulang dari DB saat boot | Restart backend → `registeredTasks: 1` |
| 3 | Perubahan jadwal tidak berlaku | Task cron lama tetap jalan dengan konfigurasi lama | Task dilepas & didaftarkan ulang pada setiap create/update | Ubah cron → `nextRunAt` dihitung ulang |
| 4 | Route `/schedules` balas **404** | Handler ada tapi tak terjangkau | Route didaftarkan SEBELUM `/:id` | `GET /schedules` → 200 |
| 5 | Satuan hasil scraping berisi noise halaman | Tersimpan `"a897fe39b1053632books£51.77…"` | `detectUnitFromContext` hanya terima satuan di `KNOWN_UNITS`; `normalizeScrapedUnit` jadi jaring pengaman | Run sukses → satuan `"unit"` |
| 6 | Mode URL kustom tak bisa menemukan harga | Selector bawaan terlalu sempit | Fallback selector diperluas + heuristik `[class*="price"]` | Run → `SUCCESS`, harga 5177 |
| 7 | Marketplace besar tak bisa di-scrape | Class obfuscated + blokir robots.txt | Kolom `priceSelector`/`unitSelector` per jadwal | Field tersedia di form |
| 8 | Zona waktu hilang saat update parsial | `.transform(v => v ?? default)` berjalan juga saat field tak dikirim | Default dipindah ke service | `timezone` tetap `Asia/Jakarta` |
| 9 | `nextRunAt` bergeser saat edit nama | Dihitung ulang setiap update | Hanya dihitung ulang bila cron/timezone berubah | Edit nama → `nextRunAt` tetap |

---

## ✅ Done — File Baru

| Layer | File |
|-------|------|
| Migration | `backend/prisma/migrations/20261114000000_add_scrape_schedules/` |
| Migration | `backend/prisma/migrations/20261114010000_add_scrape_schedule_selectors/` |
| Schema | `ScrapeSchedule`, `ScrapeRun` + `Region.scrapeSchedules` |
| Service | `backend/src/services/scrapeSchedule.service.ts` (CRUD + log) |
| Service | `backend/src/services/scrapeScheduler.service.ts` (runtime cron) |
| Controller | `hargaReferensi.controller.ts` — 7 handler jadwal |
| Route | `GET/POST/PUT/DELETE /api/harga-referensi/schedules*` |
| Bootstrap | `backend/src/index.ts` — start/stop scheduler |
| Client | `frontend-next/src/lib/hargaClient.ts` — 7 fungsi + tipe |
| Halaman | `frontend-next/src/app/admin/(dashboard)/referensi-harga/jadwal/` |
| Dokumen | `docs/admin-panel/45-jadwal-scraping-harga.md` |

---

## 🔧 Verifikasi yang Dijalankan

| Gerbang | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses |
| `frontend: npx tsc --noEmit` | exit 0 |
| `frontend: npx next build` | EXIT=0 |
| `prisma migrate deploy` | 2 migration terpasang |
| Uji API — create | `POST /schedules` → **201**, `nextRunAt` terhitung |
| Uji API — validasi | `sourceKey` ngawur → 422 "Sumber tidak dikenal: …" |
| Uji API — update parsial | `timezone` tetap `Asia/Jakarta` |
| Uji API — toggle | Nonaktif → `registeredTasks` 1→0; aktif → 0→1 |
| Uji API — run manual | SUCCESS → harga 5177 tersimpan ke DPS, `HargaHistory` `SCRAPED` tercatat |
| Uji API — run gagal | `lastStatus: FAILED`, pesan "Tidak ada hasil untuk …" |
| Uji persistensi | Restart backend → jadwal aktif terdaftar ulang otomatis |
| Uji browser — CRUD | Buat → Jalankan → Ubah → Nonaktifkan → Aktifkan → Hapus, semua berhasil |
| Uji browser — form | Dropdown sumber 7 opsi, daerah terisi, preset cron bekerja |
| Uji browser — halaman lain | AHSP / online / wilayah / price-items / trend / compare semua normal |
| Kebersihan data uji | Jadwal uji dihapus; `HargaReferensi` kembali ke 12 baris seed |

---

## ⚠️ Catatan & Batasan

| Item | Status | Catatan |
|---|---|---|
| Selector bawaan Tokopedia/Shopee/Blibli | ⚠️ | Situs render di sisi klien dengan class obfuscated + blokir `robots.txt`. Perlu `priceSelector` manual per jadwal. |
| Bukalapak / Central Baja / AXI | ⚠️ | `404` / DNS tidak ada. Ketersediaan sumber eksternal di luar kendali aplikasi. |
| Harga satuan master per daerah | ℹ️ | `PriceItem.region` masih kolom teks (bukan FK ke `Region`) — belum disentuh. |
| Multi-instance deployment | ℹ️ | Task cron berjalan per instance. Untuk deployment multi-instance perlu lock terdistribusi (node-cron `distributed`/Redis). |

---

## 🔧 Pitfall yang Ditemukan

- **Route `/schedules` → 404** — sama seperti kasus `/trend` sebelumnya.
  Express mencocokkan path berurutan; `/:id` menangkap `"schedules"` kalau
  route yang lebih spesifik didaftarkan belakangan.
- **Satuan garbage dari scraping** — selector `[class*="per"]` menangkap
  paragraf. Perbaikan: validasi terhadap daftar satuan yang dikenal + guard
  panjang string di scheduler.
- **`prisma generate` EPERM** — backend yang jalan memegang query engine.
  Hentikan → hapus `query_engine-windows.dll.node` → generate → build → restart.
- **`.transform()` di validator merusak update parsial** — transformasi jalan
  juga saat field tidak dikirim. Default harus di service.

---

*Terakhir diperbarui: 13 November 2026*
