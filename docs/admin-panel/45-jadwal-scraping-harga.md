# 45. Jadwal Scraping Harga

**URL**: `/admin/referensi-harga/jadwal`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Halaman ini membuat scraping harga berjalan **otomatis**. Setiap jadwal
menentukan sumber online, item yang dicari, daerah tujuan, dan ekspresi cron
yang mengatur kapan scraping dijalankan. Hasil scraping disimpan ke tabel
`HargaReferensi` pada daerah tujuan — sama seperti scraping manual, hanya
dipicu oleh penjadwalan.

Tersedia tombol **"Jalankan sekarang"** untuk mengeksekusi jadwal di luar
jadwal cron — berguna untuk menguji konfigurasi sebelum menunggu jadwal
berikutnya.

---

## Model Data

| Tabel | Peran | Relasi |
|-------|-------|--------|
| `ScrapeSchedule` | Konfigurasi jadwal (sumber, item, daerah, cron) | → `Region` |
| `ScrapeRun` | Log satu eksekusi (berhasil/gagal, harga, pesan error) | → `ScrapeSchedule?` |
| `HargaReferensi` | Hasil scraping yang tersimpan | → `Region`, → `PriceItem?` |
| `HargaHistory` | Jejak perubahan harga | → `HargaReferensi?` |

Kolom penting `ScrapeSchedule`:

| Kolom | Keterangan |
|-------|------------|
| `sourceKey` | Kunci sumber, mis. `tokopedia`, `centralbaja` |
| `itemName` / `itemCode` | Item yang dicari; `itemCode` dipakai untuk menautkan ke `PriceItem` |
| `regionId` | Daerah tujuan penyimpanan |
| `url` | URL kustom (opsional). Kosong = cari di katalog sumber |
| `priceSelector` / `unitSelector` | CSS selector (opsional), untuk situs dengan class obfuscated |
| `cronExpression` | Ekspresi cron 5 field |
| `timezone` | Default `Asia/Jakarta` |
| `lastStatus` | `SUCCESS` / `FAILED` — hasil eksekusi terakhir |
| `nextRunAt` | Waktu eksekusi berikutnya (dihitung backend) |

---

## Form Ekspresi Cron

5 field: **menit jam hari-bulan hari-minggu**.

| Preset | Ekspresi | Arti |
|--------|----------|------|
| Setiap hari 06:00 | `0 6 * * *` | Pagi, sebelum jam kerja |
| Setiap hari 12:00 | `0 12 * * *` | Siang hari |
| Setiap hari 18:00 | `0 18 * * *` | Sore hari |
| Setiap 6 jam | `0 */6 * * *` | 4 kali sehari |
| Setiap hari kerja | `0 7 * * 1-5` | Senin–Jumat |
| Setiap minggu | `0 6 * * 1` | Awal minggu |
| Setiap bulan | `0 6 1 * *` | Tanggal 1 |

---

## Endpoint

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| GET | `/api/harga-referensi/schedules` | List jadwal (`?includeInactive=1`) |
| GET | `/api/harga-referensi/schedules/status` | Status runtime scheduler |
| GET | `/api/harga-referensi/schedules/runs` | Log eksekusi (`?scheduleId=&limit=`) |
| GET | `/api/harga-referensi/schedules/:id` | Detail + 20 log terakhir |
| POST | `/api/harga-referensi/schedules` | Buat jadwal |
| PUT | `/api/harga-referensi/schedules/:id` | Ubah jadwal |
| POST | `/api/harga-referensi/schedules/:id/run` | Jalankan sekarang |
| DELETE | `/api/harga-referensi/schedules/:id` | Hapus jadwal (ADMIN) |

---

## Siklus Hidup Scheduler

Task cron **tidak disimpan di memori saja** — status jadwal ada di database.
Saat backend start, `reloadAllScheduleTasks()` membaca ulang seluruh jadwal
aktif dari `ScrapeSchedule` dan mendaftarkan task cron-nya. Jadi jadwal
tetap berjalan setelah restart server.

When jadwal diubah, task cron-nya dilepas dan didaftarkan ulang — kalau
tidak, perubahan ekspresi cron/item/daerah tidak akan berlaku dan task lama
tetap berjalan dengan konfigurasi lama.

---

## Endpoint yang Terdaftar SEBELUM `/:id`

`router.get("/:id", controller.detail)` ada di `hargaReferensi.routes.ts`.
Semua route `/schedules*` **wajib didaftarkan sebelum baris itu** — kalau
tidak, Express menganggap `"schedules"` sebagai `id` dan membalas **404**
padahal handler-nya ada.

---

## Pitfall

### Pitfall: route `/schedules` membalas 404 padahal handler ada

Gejalanya persis seperti route `/trend` yang dulu bermasalah. Penyebabnya
sama: Express mencocokkan path dari atas ke bawah, dan `/:id` lebih dulu
menangkap `"schedules"`.

Perbaikan: daftarkan `router.get("/schedules", ...)` SEBELUM
`router.get("/:id", ...)`.

### Pitfall: `nextRunAt` tidak dihitung ulang saat update

Kalau hanya nama jadwal yang diubah, `nextRunAt` tidak boleh dihitung ulang
— hasil perhitungan cron bisa bergeser. Hitung ulang hanya kalau
`cronExpression` atau `timezone` berubah.

### Pitfall: zona waktu hilang saat update parsial

Kalau validator memakai `.transform(v => v ?? "Asia/Jakarta")`, transformasi
berjalan juga saat field tidak dikirim — sehingga update parsial diam-diam
menimpa zona waktu yang tersimpan. Default diterapkan di **service**, bukan
di validator.

### Pitfall: satuan hasil scraping berisi noise halaman

Tebakan satuan lama memakai selector `[class*="per"]` yang bisa menangkap
paragraf panjang. Hasilnya satuan seperti
`"a897fe39b1053632books£51.77£51.77£0.00in stock (22 available)0"`
tersimpan ke database dan merusak data harga.

Perbaikan dua lapis:

1. `detectUnitFromContext` hanya menerima **satu kata satuan yang dikenal**
   (dicek terhadap `KNOWN_UNITS`), dan hanya menebak dari potongan teks
   pendek di sekitar angka harga.
2. `normalizeScrapedUnit` di scheduler menjadi jaring pengaman terakhir —
   satuan lebih dari 20 karakter dipaksa jadi `"unit"`.

### Pitfall: selector bawaan gagal di marketplace besar

Tokopedia, Shopee, dan Blibli merender halaman di sisi klien dengan class
hasil obfuscation (`css-1kcfkyw`) yang berubah sewaktu-waktu, dan/atau
memblokir `robots.txt`. Selector bawaan **tidak bisa** menangkap harga
di sana.

Solusi: isi kolom **"Selector Harga"** pada jadwal dengan CSS selector yang
benar untuk situs tersebut. Mode "URL Kustom" + selector eksplisit adalah
kombinasi yang andal.

### Pitfall: `prisma generate` EPERM di Windows

Server yang sedang jalan memegang `query_engine-windows.dll.node`. Hentikan
backend, hapus `node_modules/.prisma/client/query_engine-windows.dll.node`,
generate ulang, build, restart.

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|--------|---------|--------|
| Jadwal tidak jalan | Task cron belum terdaftar | Cek `GET /schedules/status` → `registeredTasks` |
| Semua jadwal mati setelah restart | Scheduler belum start | Backend akan mendaftarkan ulang otomatis saat boot |
| Harga tidak ditemukan | Selector tidak cocok / robots.txt | Isi "Selector Harga", atau ganti sumber |
| Row status "Gagal" | scraping error | Buka detail jadwal → lihat `lastMessage` |
| Harga ter-update tiap eksekusi | Harga berubah | `HargaHistory` mencatat `SCRAPED` hanya saat harga berubah |
| Jadwal aktif tapi `registeredTasks` = 0 | Ekspresi cron tidak valid | Perbaiki ekspresi cron (5 field) |

---

*Untuk detail menu Referensi Harga utama, lihat [Harga Daerah pada AHSP](#44-harga-daerah-pada-ahsp)
dan [Wilayah & Sumber Harga](#43-wilayah--sumber-harga).*
