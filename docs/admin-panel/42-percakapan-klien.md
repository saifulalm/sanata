# 42. Percakapan Klien

**URL**: `/admin/conversations`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Percakapan Klien

---

## Gambaran Umum

Panel dua kolom untuk membaca dan membalas pesan klien yang masuk lewat portal
klien (`/client/project/[id]?tab=chat`). Satu percakapan per proyek RAB.

Kolom kiri berisi daftar percakapan (nama klien, nomor RAB, cuplikan pesan
terakhir, lencana belum dibaca). Kolom kanan berisi thread pesan lengkap plus
kotak kirim.

---

## Endpoint Backend

Base: `/api/admin/conversations` — router terpisah
(`backend/src/routes/conversation-admin.routes.ts`), **dipasang satu kali**.

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/admin/conversations` | Daftar percakapan (`limit`, `offset`, `status`) |
| `GET` | `/api/admin/conversations/:convId` | Detail satu percakapan + proyek + pesan terakhir |
| `GET` | `/api/admin/conversations/:convId/messages` | Pesan (`limit`, `cursor`) |
| `POST` | `/api/admin/conversations/:convId/messages` | Kirim balasan |
| `PATCH` | `/api/admin/conversations/:convId/read` | Tandai pesan klien sebagai dibaca |

### Mengapa router admin dipisah

Router `conversation.routes.ts` berisi route klien **dan** route admin. Kalau
file yang sama di-mount dua kali (`/client` dan `/admin/conversations`), route
admin ikut terpasang di bawah `/api/client/admin/...` **tanpa middleware** —
siapa pun tanpa token bisa membaca seluruh percakapan klien. Karena itu route
admin dipisah ke file sendiri dan di-mount sekali.

### `convId` = ID conversation, bukan ID RAB

`GET /:convId` mencari conversation berdasarkan `id`. Jangan pakai
`getOrCreateConversation(clientId, rabId)` — fungsi itu memvalidasi
`ClientProjectAccess` (hak akses **klien**), sehingga untuk admin selalu gagal
dan bisa membuat conversation baru untuk RAB yang tidak diminta. Service
khususnya: `getConversationForAdmin(convId)` di
`backend/src/services/conversation.service.ts`.

---

## Perilaku

| Aksi | Perilaku |
|---|---|
| Klik percakapan di kiri | Membuka thread di kanan, URL diperbarui ke `?conv=<id>` |
| Membuka percakapan | Pesan dari klien otomatis ditandai sudah dibaca (`PATCH .../read`) |
| Enter | Kirim pesan |
| Shift+Enter | Baris baru |
| Kirim balasan | Klien menerima notifikasi + event realtime (`message:new`) |

Pesan yang belum dibaca klien diberi penanda "dibaca klien" di bawah balasan.

---

## Client Frontend

| Berkas | Peran |
|---|---|
| `frontend-next/src/lib/conversationAdminApi.ts` | Server-side fetch (`adminApi`, cookie JWT) |
| `frontend-next/src/lib/conversationAdminClient.ts` | Client-side fetch (`adminApi.client`) |
| `frontend-next/src/lib/conversationAdminResources.ts` | Tipe domain |
| `frontend-next/src/app/admin/(dashboard)/conversations/page.tsx` | Server Component |
| `.../conversations/AdminConversationsBoard.tsx` | Client Component (daftar + thread + kirim) |

**Catatan:** `sendAdminMessage()` mengembalikan **satu objek pesan**, bukan
daftar pesan — backend membalas pesan yang baru dibuat.
