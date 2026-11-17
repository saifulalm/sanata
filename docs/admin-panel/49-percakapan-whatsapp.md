# 49. Percakapan WhatsApp (Marketing Chat)

**URL**: `/admin/marketing/chat`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole("ADMIN","EDITOR")` di router backend
**Menu**: Marketing → Percakapan WhatsApp

---

## Gambaran Umum

Panel percakapan WhatsApp dua arah. Kolom kiri berisi daftar percakapan
(nama kontak, nomor, cuplikan pesan terakhir, lencana belum dibaca). Kolom
kanan berisi thread pesan lengkap plus kotak kirim.

Panel ini **realtime**: pesan masuk dari gateway OpenWA langsung muncul
tanpa perlu refresh, begitu juga pesan yang terkirim admin.

---

## Daftar Percakapan

| Kolom | Keterangan |
|-------|------------|
| **Kontak** | Nama yang tampil di WhatsApp (`pushName`) |
| **Nomor** | Nomor telepon bila LID berhasil dipetakan ke nomor |
| **Cuplikan** | 140 karakter terakhir dari pesan |
| **Waktu** | Waktu pesan terakhir masuk/keluar |
| **Belum dibaca** | Jumlah pesan masuk yang belum dibaca admin |

Percakapan yang belum pernah terjadi **tidak** otomatis dibuat. Thread baru
muncul saat ada pesan masuk dari nomor atau LID yang dikenal.

---

## Identitas LID (Privacy ID)

WhatsApp modern tidak mengirim nomor telepon sebagai identitas pengirim.
Identitasnya berupa **LID** (privacy id), contoh `230528410251287@lid`.

Artinya:

- Digit LID **bukan** nomor telepon — tidak boleh diperlakukan sebagai nomor.
- Nomor asli hanya diperoleh lewat gateway:
  `GET /api/sessions/:sessionId/contacts/:contactId/phone`.
- Bila pemetaan belum tersedia, percakapan tetap muncul dengan alamat chat
  LID — admin tetap bisa membalas.
- Nomor yang berhasil dipetakan kemudian **diisi otomatis** ke kontak dan
  thread, jadi identitasnya tidak lagi kosong.

---

## Status Perangkat

Kolom status di panel mengikuti kondisi akun WhatsApp yang tertaut:

| Status | Arti |
|--------|------|
| **Tersambung** | Engine berjalan, pesan bisa dikirim |
| **Menyambung** | Sedang dinyalakan |
| **Siap-taut QR** | Menunggu QR di-pindai dari ponsel |
| **Terputus** | Perangkat tidak terhubung |
| **Perlu perhatian** | Gagal boot atau error lain |

Status ini berasal dari gateway dan disegarkan otomatis lewat webhook
`session.status` — admin tidak perlu menekan tombol polling.

---

## Endpoint API

| Method | Endpoint | Fungsi |
|--------|----------|--------|
| GET | `/api/admin/marketing/chat/summary` | Lencana belum dibaca di sidebar |
| GET | `/api/admin/marketing/chat/threads?page&limit&search` | Daftar percakapan |
| POST | `/api/admin/marketing/chat/threads/read-all` | Tandai semua dibaca |
| GET | `/api/admin/marketing/chat/threads/:id/messages?limit&markAsRead` | Isi thread |
| POST | `/api/admin/marketing/chat/threads/:id/messages` | Kirim balasan |

Semua endpoint memakai `requireRole("ADMIN", "EDITOR")`.

---

## Realtime (Socket.IO)

| Event | Arah | Fungsi |
|-------|------|--------|
| `marketing-chat:join` | klien → server | Bergabung ke room percakapan |
| `marketing-chat:leave` | klien → server | Keluar dari room |
| `marketing-chat:message` | server → room | Pesan baru masuk/keluar |
| `marketing-chat:read-all` | server → room | Semua percakapan ditandai dibaca |

Room `marketing-chat` **hanya boleh dimasuki ADMIN dan EDITOR**. Token portal
klien yang mencoba bergabung akan ditolak — percakapan prospek marketing
bukan data yang boleh dilihat klien.

---

## Troubleshooting

| Gejala | Penyebab & Solusi |
|--------|------------------|
| Panel kosong padahal ada pesan masuk | Pesan masuk dengan identitas LID yang pemetaannya gagal — cek log `wa-identity`; percakapan tetap muncul tanpa nomor |
| Nomor kontak kosong | Pemetaan LID belum berhasil; akan terisi otomatis saat gateway berhasil memetakan |
| Two thread untuk satu orang | Hubungi admin — skrip `backend/scripts/reconcile-marketing-chat-identity.ts` menggabungkan thread kembar |
| Balasan tidak sampai | Periksa status perangkat di panel Broadcast; akun harus "Tersambung" |
| Realtime mati | Indikator koneksi di panel; logout/login bila cookie access token kedaluwarsa |

---

## Tips Penggunaan

1. Buka tab Broadcast → Perangkat lebih dulu untuk memastikan akun tersambung.
2. Percakapan dengan nomor tidak dikenal otomatis dibuat sebagai kontak baru
   bertag `whatsapp-inbound` — agar mudah dikelompokkan dan ditindaklanjuti.
3. Gunakan pencarian pada kolom kiri untuk menemukan percakapan lama.
4. Semua pesan inbound tersimpan di database — riwayat tidak hilang saat
   perangkat dilepas tautan.
