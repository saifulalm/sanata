# Design: Perbaikan Modul Percakapan WhatsApp, Konsistensi Status Perangkat, Pembersihan Data Dummy & Dokumentasi

**Tanggal:** 2026-11-16
**Status:** Menunggu approval
**Cakupan:** Panel `/admin/marketing/chat` (percakapan real-time), konsistensi status
perangkat tertaut di semua menu, pembersihan data dummy/lama, dan konsolidasi
dokumentasi admin.

---

## 1. Intent & Mengapa

Permintaan asli:

> *"ketika buka page percakapan whatsapp: Belum ada percakapan … Realtime aktif …
> padahal perangkat sudah teraut dan pastikan tertaut sudah terubung ke semua menu
> termasuk ke campaigns karena saya cek masih ada data dummy coba cek detail dan
> pastikan tidak ada kendala dan hapus data data yang tidak diperlukan untuk
> kerperluan push dan folderkan documentasi"*

Empatランスの yang diminta:

1. Panel percakapan WhatsApp harus menampilkan percakapan **nyata**.
2. Status perangkat tertaut harus konsisten dan terlihat di **semua** menu,
   termasuk Kampanye.
3. Data dummy harus dihapus (repo/database) sehingga push ke produksi bersih.
4. Dokumentasi harus di-folderkan/dirapikan.

Audit terhadap **kode yang berjalan** (bukan hanya membaca kode) menemukan
8 temuan terverifikasi. Semua direproduksi dengan perintah nyata.

---

## 2. Temuan Terverifikasi

### RC-1 — Pesan inbound nyata pernah dibuang diam-diam (penyebab panel kosong)

| Bukti | Nilai |
|---|---|
| `WhatsAppInboundEvent` dengan `event = "message.received"` | 7 event, semua `status = HANDLED` |
| `MarketingChatThread` sebelum perbaikan | **0** |
| Pesan di thread | **0** |
| Pengirim pada 7 event | `230528410251287@lid` (identitas LID, bukan nomor telepon) |

Kode lama memangkas `@lid` lalu menganggap digitnya nomor telepon
(`jidToPhone()`), sehingga tidak cocok dengan kontak mana pun dan pesan
dibuang — event tetap `HANDLED` sehingga tidak ada jejak kegagalan.

Perbaikan kode (`waIdentity.service.ts` + `recordInboundMessage()`) sudah ditulis
pada **2026-11-16 01:50–01:54**, sedangkan pesan masuk terjadi
**2026-11-15 18:28 UTC (01:28 lokal)** — jadi 7 pesan itu masuk ke backend yang
**masih memakai kode lama**. Tidak ada backfill otomatis, sehingga panel tetap
kosong sampai `backend/scripts/backfill-marketing-chat-lid.ts` dijalankan manual.

**Status:** dipulihkan (7 pesan, 1 thread, 1 kontak). Yang tersisa: (a) tidak ada
pencegahan regresi, (b) thread hasil backfill terikat ke kontak tanpa nomor.

### RC-2 — Thread "Saiful" tanpa nomor + kontak duplikat

Setelah backfill:

```
thread cmwiyzfrg0002uf4u1n0g1knz | waChatId=230528410251287@lid | phone=null | contact.phone=null
kontak cmwiyzfma0000uf4u2m22i2kv "Saiful" | phone=null
kontak cmwi755sf00078ohwpalxqx5e "Saiful" | phone=6282298287723
```

Akar masalah: saat backfill berjalan, resolusi LID gagal
(`400 — Session is not started`, session lama sudah mati), sehingga kontak
Dibuat tanpa nomor. Sekarang session `wa-master-sanata` aktif dan gateway
**berhasil** memetakan:

```
GET /api/sessions/440e…/contacts/230528410251287@lid/phone
  → 200 {"contactId":"230528410251287@lid","phone":"6282298287723"}
```

Tapi `recordInboundMessage()` mencari thread **lebih dulu** lewat `waChatId`,
lalu memakai kontak thread itu apa adanya — nomor yang sudah bisa dipetakan
**tidak pernah** ditulis ke thread/kontak. Akibatnya admin melihat thread
tanpa identitas nomor, dan ada dua kontak bernama "Saiful".

### RC-3 — `session.status` dari webhook tidak pernah menyinkronkan status koneksi

`backend/src/services/openwaWebhook.service.ts` → `syncConnectionStatus()`:

```ts
const found = await sessions.findSessionByName(openwaSessionId); // cari by NAMA
const accountKey = found[0]?.name ?? openwaSessionId;
const connection = await prisma.broadcastChannelConnection.findFirst({
  where: { channel: "WHATSAPP", accountKey },
});
if (!connection) return; // ← no-op
```

`event.sessionId` berisi **UUID** session OpenWA
(`440e700e-129e-40f5-8bbc-aa5cbfb355d3`), sedangkan `findSessionByName()`
mencari berdasarkan **nama**. Reproduksi:

```
findSessionByName("440e700e-…")  → 0 hasil
accountKey yang dipakai          = 440e700e-129e-40f5-8bbc-aa5cbfb355d3
koneksi ditemukan                = TIDAK ADA (sync jadi no-op)
```

Dampak: status di menu manapun hanya berubah karena polling manual atau tombol
"Uji koneksi" — `lastCheckedAt` tertinggal **7 jam** (`07:44Z` vs `15:03Z`).

### RC-4 — Room Socket.IO `marketing-chat` bocor ke token klien

`backend/src/lib/socket.ts`:

```ts
socket.on("marketing-chat:join", () => {
  // UJI SEMENTARA: penjagaan role dinonaktifkan untuk membuktikan uji
  // guard benar-benar menangkap kebocoran. Segere dikembalikan.
  void socket.join(MARKETING_CHAT_ROOM);
});
```

Skrip verifikasi yang sudah ada gagal:

```
[PASS] Admin boleh join room marketing-chat
[FAIL] Klien DITOLAK join room marketing-chat — klien menerima event terlarang
=== 5 PASS / 1 FAIL ===
```

Dampak: token portal klien bisa membaca **seluruh percakapan prospek marketing**
(nama, nomor, isi pesan) — kebocoran data pelanggan.

### RC-5 — Menu Kampanye tidak menampilkan status koneksi

`frontend-next/src/lib/marketing.ts` → `MarketingConnection` hanya punya
`isEnabled`/`isPrimary`; kolom `status`/`statusMessage` yang dikirim API
`/broadcasts/connections` dibuang di tipe. Akibatnya:

- Formulir kampanye baru tidak tahu akun mana yang benar-benar terhubung.
- `getMarketingConnections()` memfilter `isEnabled`; 4 dari 5 koneksi di DB
  (`EMAIL`, `TELEGRAM`, `INSTAGRAM`, `FACEBOOK`) punya `isEnabled=false` +
  status `ERROR`/`DISCONNECTED`, jadi admin melihat "Belum ada akun pengirim
  aktif" walau akun WhatsApp-nya `CONNECTED`.
- `listCampaigns()` tidak menyertakan relasi `connection`, jadi daftar kampanye
  tidak bisa menampilkan akun pengirim yang dipakai.

### RC-6 — Data dummy masih ada (database + repo)

| Lokasi | Jumlah | Contoh |
|---|---|---|
| `MarketingCampaign` | 5 | "Q3 2026 Newsletter", "Summer Promo WhatsApp Blast" (status `SENT`, `statsSent` palsu) |
| `BroadcastList` | 4 | "Hot Leads", "Warm Leads", "Corporate Clients", "All Active Contacts" |
| `MarketingContact` | 14 | "Dr. Andika Pratama" … `6281234567001`–`6281234567005` |
| `MarketingTemplate` | 8 | "WhatsApp Welcome Message", "Email Newsletter" |
| `BroadcastContact` | 9 | "Kontak Demo Telegram", "Verify IG Contact" ×4, "Uji Normalisasi" |
| `BroadcastCampaign` | 1 | DRAFT EMAIL |
| `WhatsAppInboundEvent` (`event="test"`) | 3 | uji delivery 2026-11-12/13 |
| `AdminNotification` (`entity="WhatsAppInboundEvent"`) | 10 | notifikasi uji |

Semua berasal dari `backend/prisma/seed.ts` dan
`backend/scripts/seed-marketing-chat-demo.ts`.

Repo juga menyimpan sampah yang tidak diperlukan untuk push:

- 4 berkas `.xlsx` di root (±19 MB): `1_RAB_FINAL_v3-…`, `RAB Rumah THE AWA 2-2.xlsx`,
  `RAB STR-ARS Renov Pondok Indah_RAP_v1-2.xlsx`, `TIME LINE (…)-PASEBAN.xlsx`.
- 13 skrip sekali pakai di root (`parse_*.js|py` ×9, `dbquick.js`, `fix_auth.py`,
  `startDatabase.js`, `import_timeline.py`, `api-import-ready.json`,
  `tahfiz_import_payload.json`, `test_import_payload.json`).
- `nul` (51 byte, berisi pesan error shell) dan `frontend-next/write_file.ps1`,
  `frontend-next/src/components/admin/ImageAnnotator.tsx.new`.
- 13 skrip `backend/scripts/tmp-*.ts` (untracked).

### RC-7 — Dokumentasi admin tidak lengkap

`docs/admin-panel/` berisi **48** berkas per-menu (`01-dashboard.md` …
`48-daerah-acuan-alur-rab.md`) **tetapi**:

- `SANATA_ADMIN_PANEL_DOKUMENTASI.md` hanya memuat menu **1–35**; judul menu
  36–48 tidak ditemukan.
- `SANATA_ADMIN_PANEL_DOKUMENTASI.html` (425 KB) punya 36 `section-card` dan
  38 `<h1>`; menu 36–48 hilang dan beberapa mismatch nomor.
- **Menu Percakapan WhatsApp (`/admin/marketing/chat`) tidak punya berkas
  dokumentasi sama sekali** — fitur yang paling dikeluhkan admin justru
  tidak terdokumentasi.
- Tidak ada skrip pembangun; konsolidasi dibuat manual sehingga pasti tertinggal.

### RC-8 — Skrip verifikasi memakai asumsi yang sudah usang

`backend/scripts/verify-marketing-chat.py` gagal pada langkah "Thread dibuat
dari pesan masuk":

```
[FAIL] Thread dibuat dari pesan masuk — 0 thread, thread=None
```

Penyebabnya bukan bug aplikasi: skrip membuat kontak uji dengan nomor **perangkat
sendiri** (`6285163009270`), lalu mengharapkan thread baru untuk kontak itu.
Tapi `recordInboundMessage()` mencocokkan kontak **berdasarkan nomor** lebih
dulu — jadi thread menempel ke kontak lama yang Bernomor sama
(`+62 851-6300-9270`), bukan kontak uji. Assertion harus mencari thread lewat
`waChatId`, bukan `contactId`.

---

## 3. Prinsip Perbaikan

1. **Satu sumber kebenaran.** Nomor telepon pada thread/kontak diisi dari
   resolusi LID gateway whenever bisa dipetakan — bukan disimpan `null` karena
   pemetaan sempat gagal.
2. **Tidak ada kontak kembar.** Satu orang = satu kontak. Rekonsiliasi terjadi
   otomatis saat identitas LID berhasil dipetakan belakangan.
3. **Status perangkat berasal dari gateway.** `session.status` dari webhook
   harus benar-benar menulis ke `BroadcastChannelConnection`.
4. **Realtime seketat REST.** Room Socket.IO memakai penjagaan role yang sama
   dengan `requireRole("ADMIN","EDITOR")`.
5. **Data produksi bersih.** Data seed didemarkan dari database dan tidak
   dibuat ulang oleh `prisma seed`.
6. **Dokumentasi dibangun, bukan ditulis manual.** Satu skrip publisher
   menjadikan 48+ berkas per-menu menjadi satu MD + satu HTML.

---

## 4. Batasan / Anti-Tujuan

- Tidak mengubah arsitektur: Next.js 16 App Router + Express + Prisma + Socket.IO.
- Tidak mengubah protokol OpenWA (`@lid` tetap dipakai apa adanya).
- Tidak menghapus data **nyata** (kontak/percakapan dengan `waChatId`,
  kontak bertag `whatsapp-inbound`, akun WhatsApp tertaut).
- Tidak memindahkan Proyek/RAB/harga ke repo lain; file `.xlsx` root hanya
  **dihapus dari version control**, tetap ada di disk lokal.
- Tidak menambah fitur produk baru di luar daftar di atas.

---

## 5. Rujukan Teknis

| Concern | Lokasi |
|---|---|
| Modul chat marketing | `backend/src/services/marketingChat.service.ts` |
| Resolusi LID → nomor | `backend/src/services/waIdentity.service.ts` |
| Webhook OpenWA | `backend/src/services/openwaWebhook.service.ts` |
| Klien gateway OpenWA | `backend/src/gateway/openwaClient.ts` |
| Room Socket.IO | `backend/src/lib/socket.ts` |
| Model DB | `backend/prisma/schema.prisma` (`MarketingChatThread`, `MarketingChatMessage`) |
| UI panel chat | `frontend-next/src/app/admin/(dashboard)/marketing/chat/MarketingChatPanel.tsx` |
| UI koneksi | `frontend-next/src/lib/marketing.ts`, `.../devices/WhatsAppPanel.tsx` |
| Dokumentasi | `docs/admin-panel/` |
| Skrip verifikasi | `backend/scripts/verify-marketing-chat*.ts`, `verify-marketing-chat.py` |
