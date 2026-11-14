# Progress — Audit & Perbaikan Integrasi Media Sosial (OpenWA + IG + Threads + Meta + Telegram)

## ✅ DONE — Audit runtime (2026-11-13)

| Item | Detail | Status |
|---|---|---|
| Gateway OpenWA | Proses **mati** saat audit (port 2785 kosong). Sudah di-restart `node dist/main` di WSL → `Nest application successfully started` | ✅ |
| Jaringan Win→OpenWA | `http://localhost:2785` → 401 (API key dipakai) ✅ | ✅ |
| Jaringan OpenWA→Backend | `http://172.18.112.1:5000/health` → 200 ✅ | ✅ |
| Callback OpenWA | `POST http://172.18.112.1:5000/api/webhooks/openwa` — **terdaftar di 2 session** (`wa-openwa-a`, `wa-openwa-b`), events `["message.received","session.status"]`, retryCount 3 | ✅ |
| Uji delivery nyata OpenWA | `POST /api/sessions/:id/webhooks/:wid/test` → `{"success":true,"statusCode":200}` | ✅ |
| Event masuk di DB | `WhatsAppInboundEvent` naik **10 → 15** setelah delivery nyata | ✅ |
| Uji signature lengkap | `scripts/verify-openwa-webhook.ts` → **SEMUA UJI LULOS** (signature benar 200, salah 401, hilang 401, kembar DUPLICATE, body rusak 400) | ✅ |
| Backend→OpenWA | `GET /gateway/health` → `{"ok":true,"status":"ok","sessions":0}` | ✅ |

## ❌ DITEMUKAN — Yang Rusak

| Item | Detail | Status |
|---|---|---|
| Instagram read | `instagram-private-api@1.46.1` (terbit 2 thn lalu). Semua endpoint → **403 login_required**. `user.usernameinfo`/`user.info` → "something went wrong". Pustaka mati total | ❌ |
| Instagram login | `POST /api/v1/qe/sync/` → 404. Login tidak mungkin | ❌ |
| Threads read | `threads-api@1.6.3` → `getUserProfile` mengembalikan `data.userData = null` (butuh login) | ⚠️ |
| Threads login | Akun `zuck` `sessionStatus=ERROR`: "Password Threads belum disimpan pada akun ini." | ❌ |
| Telegram | `config.botToken = ""` → status ERROR. **Tidak ada route webhook/polling inbound** | ❌ |
| Meta FB/IG | `config.pageId=""`, `config.accessToken=""` → ERROR. **Tidak ada route webhook (hub.challenge) inbound** | ❌ |
| Inbound event | Hanya WhatsApp punya tabel `WhatsAppInboundEvent`. IG/Threads/Meta/Telegram tidak punya jejak inbound | ❌ |
| Panel admin | Tidak ada tempat menampilkan URL callback yang harus didaftarkan | ❌ |

## 🔄 IN PROGRESS — Perbaikan

- [ ] Tambah tabel `SocialInboundEvent` (jejak inbound semua kanal)
- [ ] Tambah route webhook Meta (`hub.challenge` + HMAC `X-Hub-Signature-256`)
- [ ] Tambah route webhook Telegram (`X-Telegram-Bot-Api-Secret-Token`)
- [ ] Fallback baca Instagram → Puppeteer saat private API 403
- [ ] Fallback baca Threads → Puppeteer saat threads-api null
- [ ] Panel admin: panel "Callback Webhook" + log event inbound

## ⏳ Catatan Produksi

- Callback produksi: `https://api.sanatagroup.id/api/webhooks/openwa`
- `SSRF_ALLOWED_HOSTS=172.18.112.1` di `/var/www/OpenWA/.env` (sudah ada, WAJIB bila IP WSL berubah)
