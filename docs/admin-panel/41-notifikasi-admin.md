# 41. Notifikasi Admin

**URL**: `/admin/admin-notifications`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Notifikasi Admin

---

## Gambaran Umum

Notifikasi internal untuk staf admin panel. Berbeda dari **Pesan Masuk**
(`/admin/inquiries`, pesan dari calon klien lewat situs), menu ini menampilkan
aktivitas **internal** — pesan WhatsApp masuk lewat gateway OpenWA, progres RAB,
hasil QC, publish media sosial, dan sistem.

Notifikasi dibuat otomatis oleh backend saat terjadi aktivitas; admin tidak
perlu menambahkannya manual.

---

## Jenis Notifikasi

| Jenis | Label | Pemicu |
|---|---|---|
| `INQUIRY` | Inquiry | Pesan baru dari form kontak / WhatsApp |
| `QC` | QC | Temuan atau laporan quality control |
| `PROGRESS` | Progress | Pembaruan progres proyek |
| `CONTENT` | Content | Konten situs diperbarui |
| `BROADCAST` | Broadcast | Pesan WhatsApp masuk via OpenWA |
| `SOCIAL` | Social | Sinkronisasi/publish media sosial |
| `SYSTEM` | System | Peristiwa sistem (mis.igatek webhook) |

---

## Endpoint Backend

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/admin-notifications` | Daftar notifikasi + `meta.unreadCount` (filter `type`, `unreadOnly`, `limit`) |
| `GET` | `/api/admin-notifications/unread-count` | Jumlah belum dibaca (untuk lencana sidebar) |
| `POST` | `/api/admin-notifications/read-all` | Tandai semua dibaca, balas jumlah yang diubah |
| `PATCH` | `/api/admin-notifications/:id/read` | Tandai satu sebagai dibaca |
| `DELETE` | `/api/admin-notifications/:id` | Hapus satu notifikasi |

Router berada di `backend/src/routes/adminNotification.routes.ts`; service di
`backend/src/services/adminNotification.service.ts`.

---

## Lencana Sidebar

`frontend-next/src/app/admin/(dashboard)/layout.tsx` memanggil
`getUnreadAdminNotificationCount()` dan meneruskan hasilnya ke `AdminShell`
lewat prop `badges`. Lencana disembunyikan bila jumlah = 0, dan kegagalan
permintaan tidak menjatuhkan panel (di-`catch` → `0`).

---

## Struktur Frontend

| Berkas | Peran |
|---|---|
| `page.tsx` | **Server Component** — ambil data via `socialTopicApi`, teruskan ke tabel client |
| `AdminNotificationTable.tsx` | Client Component — tandai dibaca, tandai semua, hapus |

**Aturan:** `page.tsx` **tidak boleh** ber-directive `"use client"` sambil
memuat `async function PageContent()`. React tidak mendukung async client
component; pemanggilan API-nya akan berjalan di browser dan gagal.

---

## Interaksi

| Aksi | Perilaku |
|---|---|
| Klik judul pesan | Membuka baris detail berisi isi pesan penuh + tautan menu terkait |
| Ikon centang hijau | Tandai satu notifikasi sebagai dibaca |
| Tombol "Tandai Semua Dibaca" | Tandai seluruh notifikasi sebagai dibaca |
| Ikon tong sampah | Hapus notifikasi (dengan dialog konfirmasi) |
| Dropdown jenis | Filter per jenis — dikirim ke server lewat query string |

Notifikasi yang belum dibaca ditandai dengan titik emas di kiri judul dan baris
latar sedikit lebih terang.
