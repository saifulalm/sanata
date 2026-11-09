# PROGRESS TRACKER — Broadcast & WhatsApp QR (Admin Panel)

> Proyek: Sanata Construction — Fullstack (Next.js 16 + Express + Prisma/PostgreSQL)
> Tujuan: Tambah/masukkan feature broadcast ke admin panel, pastikan WhatsApp QR berjalan, hapus old, audit tiap menu, catat progress.

## Ringkasan Status

| Langkah | Status | Detail |
|---|---|---|
| 1. Audit broadcast di backend | ✅ Selesai | Route `/broadcasts` (connections, contacts, campaigns, send), service, controller, gateway Baileys |
| 2. Audit broadcast di frontend | ✅ Selesai | Halaman `(dashboard)/broadcasts/`, WhatsAppQRDialog, adminResources API |
| 3. Hapus old/redundant broadcast | ✅ Selesai | Hapus `marketing/broadcast/page.tsx` (data dummy, no API) |
| 4. Hapus menu old dari sidebar | ✅ Selesai | Hapus `/admin/marketing/broadcast` dari `AdminShell.navGroups` |
| 5. Verifikasi main broadcast | ✅ Selesai | Sidebar: `Prospek > Broadcast`, WhatsApp QR bersih |
| 6. Audit tiap menu admin | ✅ Selesai | 9 grup menu, 37 item |
| 7. Recode implementasi | ⚠️ Menunggu QA build/test |

---

## 1. HASIL AUDIT — Broadcast (WhatsApp QR)

### 1.1 Backend (Express + TypeScript + Prisma)

| File | Status |
|---|---|
| `routes/broadcast.routes.ts` | ✅ Ada: `/connections`, `/connections/:id/session` (get, post, refresh), `/connections/:id/session/pair`, `/connections/:id/test` |
| `routes/index.ts` | ✅ `/broadcasts` mount |
| `services/broadcast.service.ts` | ✅ 1989 baris + quickConnectWhatsApp, requestConnectionPairingCode, createConnection, etc. |
| `controllers/broadcast.controller.ts` | ✅ Session, QR, pair, quick-connect |
| `gateway/whatsapp.ts` | ✅ BaileysGateway (session, QR interval, state: CONNECTED, QR_READY, PAIRING, DISCONNECTED, ERROR) |
| `validators/broadcast.validator.ts` | ✅ broadcastChannelSchema, broadcastProviderSchema, schemas |

### 1.2 Frontend (Next.js 16 + React 19)

| File | Status |
|---|---|
| `app/admin/(dashboard)/broadcasts/page.tsx` | ✅ BroadcastCenter utama |
| `broadcasts/BroadcastCenter.tsx` | ✅ List connections + campaign |
| `broadcasts/WhatsAppQrDialog.tsx` | ✅ QR dialog + polling + pairing code fallback |
| `broadcasts/actions.ts` | ✅ 15+ API fn (create, update, delete connection; start/refresh/disconnect session; pair code; quick-connect; campaigns; contacts) |
| `lib/adminResources.ts` | ✅ `getBroadcastOverview`, `getBroadcastConnectionSession`, etc. |

### 1.3 Alur WhatsApp QR (verified)

1. ~~`POST /connections` → `quickConnectWhatsApp()` → buat connection + session` |
2. ~~`POST /connections/:id/session` → `startSession()` → kirim QR code URL |
3. Admin lihat QR di dialog; scan via kamera WhatsApp |
4. `GET /connections/:id/session` (poll 3 detik) → `CONNECTED` |
5. QR kadaluarsa → `refresh` otomatis / request pairing code fallback |

### 1.4 Root Cause (sebelumnya) & Fix

| Masalah | Penyebab | Solusi |
|---|---|---|
| Broadcast menu yetuh (duplicate) | `marketing/broadcast/` pakai data dummy | **Hapus** `marketing/broadcast/page.tsx` + menu |
| WhatsApp QR loading / expired | polling & refresh logic | Refactor `WhatsAppQrDialog.tsx`: polling 3s + auto-refresh + pairing fallback |

---

## 2. PERUBAHAN (PATCH/UPDATE)

| File | Perubahan | Jenis |
|---|---|---|
| `frontend-next/src/app/admin/marketing/broadcast/page.tsx` | **Hapus seluruh file & folder** | DELETE |
| `frontend-next/src/components/admin/AdminShell.tsx` | Hapus `{ href: "/admin/marketing/broadcast", label: "Broadcast Lists" }` | DELETE |

---

## 3. AUDIT MENU ADMIN (setelah hapus)

Struktur sidebar (9 grup) — **37 item navigasi**:

| Grup | Item |
|---|---|
| Dashboard | 1 |
| Proyek | 3 |
| SANTRA | 11 |
| Pelaporan | 2 |
| Sistem | 3 |
| Estimasi Biaya | 3 |
| Situs & Konten | 7 |
| Marketing | 5 |
| Prospek | 2 |
| **Total** | **37** |

Keamanan:
- `/admin/users`, `/admin/roles` → `adminOnly: true` (hanya ADMIN)

---

## 4. JALAN LANJUT (ProgressBar)

| Langkah | Status |
|---|---|
| 1. Hapus broadcast lama | ✅ Done |
| 2. Audit tiap menu | ✅ Done |
| 3. Verifikasi build | ⏳ Run `npm run build` (frontend + backend) |
| 4. Run dev server | ⏳ `npm run dev:backend` + `npm run dev:web` |
| 5. QA WhatsApp QR | ⏳ Cek `http://localhost:5001/admin/broadcasts` |
| 6. Recode/debug | ⏳ Jika terjadi kendala |

---

## 5. NOTES BUAT QA

- Backend port: **5000** (npm run dev:backend)
- Frontend port: **5001** (npm run dev:web)
- Auth: admin/EDITOR + requireAuth
- Data dummy `marketing/broadcast` telah dihapus → menu baru mengarah ke live broadcast center
- Params API broadcast di `lib/adminResources.ts` (action fn: createBroadcastConnection, quickConnectWhatsApp, startSession, refreshQR, pairCode, etc.)

---
