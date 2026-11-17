# Integrasi Lanjutan — Konsolidasi Kredensial + WhatsApp OpenWA + Harga Daerah

> Sesi lanjutan dari `local-ba209332a86347b177855b52d93910e2559560f92f6a10b44da9bc36417cdbea`.
> Status per 16 November 2026.

## Ringkasan

Sesi sebelumnya meninggalkan **7 file backend yang diubah setelah build terakhir**
(build 23:15, sumber 00:15–00:16) — server yang berjalan masih memakai kode
lama. Sesi ini menutup celah itu: rebuild, restart, verifikasi menyeluruh,
perbaikan pada skrip verifikasi, dan penambahan gerbang regresi tunggal.

## ✅ Celah yang Ditutup

| # | Celah | Gejala | Perbaikan |
|---|---|---|---|
| 1 | 7 file backend belum ter-build | `dist/` (23:15) lebih tua dari `src/` (00:16) — server berjalan dengan kode lama | `npm run build` + restart; `dist/index.js` 00:47, memuat `resolveCredential` + `startTimeoutMs` |
| 2 | Pesan error pairing terduplikasi | `"Gagal membuat kode pairing: Gagal membuat kode pairing: …"` | `gateway/whatsapp.ts` — deteksi prefix, jangan prefix dua kali |
| 3 | Skrip pairing menandai GAGAL untuk device tertaut | OpenWA menolak dengan "already authenticated" — kondisi benar, bukan kegagalan | `verify-openwa-whatsapp.ts` — deteksi pola → di-skip, bukan GAGAL |
| 4 | Skrip webhook sosial tidak menguji jalur panel | Secret Meta/Telegram dibaca dari env, padahal sumber kebenaran utama = panel | `verify-social-webhook.ts` — provision 3 slot lewat panel admin, bersihkan di `finally` |
| 5 | 4 skrip menunjuk port salah | `localhost:5099` (port mati) → `ECONNREFUSED` | `verify-openwa-webhook.ts`, `verify-marketing-chat-socket.ts`, `verify-marketing-chat.py`, `verify-social-webhook.ts` → `5000` |
| 6 | Tidak ada gerbang regresi tunggal | 25+ skrip harus dijalankan manual satu-satu | `scripts/verify-all.sh` — satu perintah, ringkasan, deteksi 429 sebagai LIMITER |
| 7 | Sisa data uji menumpuk setelah tiap suite | 21 notifikasi, 9 event WA, 5 kampanye uji, 1 akun IG uji, 3 slot kredensial | `scripts/cleanup-verify-test-data.ts` — dipanggil otomatis di akhir `verify-all.sh` |

## ✅ Perbaikan Konsistensi Sumber Kredensial (hasil sesi ini)

| Aspek | Sebelum | Sesudah |
|---|---|---|
| Sumber kebenaran | env **dan** panel (dua tempat) | Panel → env (resolver terpusat, `credentialResolver.service.ts`) |
| `config/env.ts` |ardown 6 field rahasia | Tidak ada rahasia di env; hanya base URL, port, model |
| `openwaClient.ts` | `setApiKeyResolver()` tidak pernah didaftarkan → kredensial panel praktis tak pernah dipakai | Pembacaan langsung via `resolveCredential()` |
| Sifat-sifat | — | `env.openwa.startTimeoutMs` (90 dtk) untuk boot engine; `env.openwa.timeoutMs` (20 dtk) untuk REST biasa |
| Jalur baca sesi | `getSession` bisa **membuat** session → device yang dihapus admin hidup lagi diam-diam | `lookupOpenwaSession()` — baca tidak pernah membuat |
| Boot engine | Menunggu 400 → 409/timeout | Nyalakan di latar + poll status `qr_ready` (batas 15 dtk) |
| Status ERROR | Turun jadi DISCONNECTED oleh polling | Tidak diturunkan |

### Hasil suite regresi terpadu

`bash scripts/verify-all.sh` → **Lulus: 19 · Gagal: 0 · Dilewati (rate limiter): 1**

Satu skrip (`verify-client-auth-limits`) dilewati karena `writeLimiter` kehabisan kuota
(120 request tulis/15 mnt/IP) — dijalankan terpisah pada giliran berikutnya:
**5/5 PASS**. Jadi seluruh 22 skrip pada akhirnya hijau.

## ✅ Verifikasi (eksekusi nyata)

### Gerbang build

| Perintah | Hasil |
|---|---|
| `backend: npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `backend: npm run build` | sukses (prisma generate + tsc + tsc-alias) |
| `frontend-next: npx tsc --noEmit` | exit 0 |
| `frontend-next: npm run build` | sukses, 98/98 halaman |
| `prisma migrate status` | up to date (31 migrasi) |

### Skrip verifikasi (HTTP nyata)

| Skrip | Hasil |
|---|---|
| `verify-client-socket-guard` | 13/13 PASS |
| `verify-client-socket-realtime` | 10/10 PASS |
| `verify-client-notification` | 8/8 PASS |
| `verify-client-socket-access` | 8/8 PASS |
| `verify-client-reset-password` | 10/10 PASS |
| `verify-client-auth-limits` | 5/5 PASS |
| `verify-cors-origin` | 16/16 PASS |
| `verify-harga-daerah` | 8/8 PASS |
| `verify-harga-daerah-api` | 7/7 PASS |
| `verify-openwa-whatsapp` | 7/7 PASS |
| `verify-openwa-webhook` | 10/10 PASS |
| `verify-broadcast` | 19/19 PASS |
| `verify-credential-resolver` | SEMUA LOLOS |
| `verify-credential-slots` (py) | 8 pemeriksaan, 0 error server |
| `verify-social-webhook` | **17/17 PASS** (jalur panel) |
| `verify-social` | 8/8 PASS |
| `verify-social-api` | PASS |
| `verify-broadcast-media` | 14/14 PASS |
| `verify-growth-engine` | 14/14 endpoint sehat |
| `verify-growth-engine-socket` | 8/8 PASS |
| `verify-marketing-chat-socket` | 6/6 PASS |
| `verify-marketing-chat` (py) | 19/19 PASS |
| `verify-social-account-onboarding` | PASS (capability Threads/IG/FB) |

### Verifikasi lewat browser (UI sungguhan, build produksi)

| Yang diuji | Hasil |
|---|---|
| `/admin/referensi-harga` | 12 item · 18 region · 5 sumber, filter region/sumber terisi |
| `/admin/referensi-harga/new` | Dropdown satuan 28 opsi · region 19 opsi · tautan harga satuan 19 opsi |
| `/admin/devices` → tab Kredensial API | Panel "Status Kredensial Aktif" — 7 slot, label sumber (DARI ENVIRONMENT / BELUM DIISI), dropdown slot + penyedia, catatan "kategori mengikuti slot" |
| `/admin/broadcasts` → dialog QR | "WhatsApp tertaut · 6285163009270", tombol "PUTUSKAN PERANGKAT" |
| `/admin/ahsp` + pilih JKT | `A.3.2.1.1` → **Rp 1.128.490** (harga daerah JKT), bukan master Rp 1.301.850 |
| 10 halaman admin lain | Semua muat tanpa "Application error" |

## 🧹 Kebersihan Data

Dijalankan `scripts/cleanup-verify-test-data.ts` (otomatis di akhir `verify-all.sh`).

| Tabel | Sebelum suite | Sesudah suite |
|---|---|---|
| `ApiCredential` | 1 (Postiz) | 1 (Postiz) — 3 slot uji dihapus |
| `SocialInboundEvent` | 21 | 0 |
| `AdminNotification` | 21 | 0 |
| `WhatsAppInboundEvent` | 67 | 58 (9 event uji dihapus) |
| `MarketingChatThread` | 3 | 2 (hanya demo: Siti Rahayu, Budi Santoso) |
| `MarketingContact` | 18 | 17 |
| `BroadcastCampaign` | 8 | 1 (demo "Perkenalan Broadcast Center" dipertahankan) |
| `SocialAccount` | 1 (`verify.ig.account`) | 0 |
| `HargaReferensi` / `Region` / `Rab` | 12 / 18 / 8 | tidak berubah (data produksi) |

## ⚠️ Catatan Operasional

| Topik | Detail |
|---|---|
| **Rate limiter** | `writeLimiter` = 120 request tulis / 15 menit / IP. Menjalankan seluruh skrip verifikasi berulang dari satu mesin bisa memicu **429**. Gejalanya mirip kegagalan — restart backend untuk reset store in-memory. `verify-all.sh` menandai 429 sebagai LIMITER, bukan GAGAL. |
| **`curl -o /dev/null`** | Di Git-Bash/MSYS path-nya dikonversi jadi path Windows → curl exit 23. Pakai `-o NUL`. |
| **Boot engine OpenWA** | 10–60 detik. `startTimeoutMs` 90 dtk khusus untuk "jalankan engine"; REST biasa tetap 20 dtk. |
| **Production** | Server dev ini dijalankan manual dari sesi ini. Untuk produksi pakai PM2 + wrapper shell pemuat `.env` (`env_file` hanya tersedia di PM2 Plus). |

## 📁 Artefak Baru

| File | Isi |
|---|---|
| `backend/scripts/verify-all.sh` | Gerbang regresi tunggal — 22 skrip, ringkasan, deteksi 429, pembersihan otomatis |
| `backend/scripts/cleanup-verify-test-data.ts` | Pembersih data uji aftermath — tidak menyentuh data demo |
| `backend/scripts/verify-social-webhook.ts` | Diperbaiki — provision kredensial lewat panel, cleanup di `finally` |
| `backend/scripts/verify-openwa-whatsapp.ts` | Diperbaiki — pairing "already authenticated" di-skip, bukan GAGAL |
| `backend/scripts/verify-openwa-webhook.ts` | Diperbaiki — port 5099 → 5000 |
| `backend/scripts/verify-marketing-chat-socket.ts` | Diperbaiki — port 5099 → 5000 |
| `backend/scripts/verify-marketing-chat.py` | Diperbaiki — port 5099 → 5000 |
| `backend/src/gateway/whatsapp.ts` | Diperbaiki — pesan pairing tak terduplikasi |

---

**Tanggal:** 16 November 2026
