# Analisis & Rencana — Widget, Asisten Virtual, API Key, Device Linking

## 1. Error yang dilaporkan (Console)

```
Event handlers cannot be passed to Client Component props.
  <... label=... onDelete={function onDelete}>
```

### Akar cause (terverifikasi lewat Context7 / docs Next.js 16)

Halaman **Server Component** meneruskan *arrow function closure* ke Client Component.
Closure **tidak serializable**, sehingga tidak bisa melintasi batas server→client.

Bentuk yang rusak (2 halaman):

| File | Baris | Kode |
|------|-------|------|
| `src/app/admin/(dashboard)/marketing/templates/page.tsx` | 92 | `onDelete={() => deleteMarketingTemplateAction(template.id)}` |
| `src/app/admin/(dashboard)/marketing/offers/page.tsx` | 89 | `onDelete={() => deleteMarketingOfferAction(offer.id)}` |

Component yang menerima: `DeleteRowButton` di
`src/app/admin/(dashboard)/marketing/components/MarketingActions.tsx:146`.

Bentuk yang **aman** (server action langsung, tanpa closure) — sudah dipakai di
`marketing/campaigns/page.tsx:226` dan `marketing/contacts/page.tsx:159`:
`onDelete={deleteMarketingCampaignAction}`.

### Fix
Ubah `DeleteRowButton` agar menerima `id` + `action` terpisah, lalu panggil
`action(id)` **di dalam** Client Component. Signature jadi:

```tsx
<DeleteRowButton id={template.id} label={...} action={deleteMarketingTemplateAction} />
```

## 2. Widget WhatsApp — apa yang ada

| File | Peran |
|------|-------|
| `src/components/layout/WhatsAppWidget.tsx` | Widget klien (panel mengambang) |
| `src/components/layout/WhatsAppFloat.tsx` | Server wrapper — baca config dari CMS |
| `src/lib/whatsappAssistant.ts` | Pencocokan FAQ (tanpa LLM eksternal) |
| `src/components/layout/BlueprintChatWidget.tsx` | Widget asisten AI (Blueprint) |
| `src/components/layout/BlueprintChatWrapper.tsx` | Gate: CMS flag + `/api/ai/status` |

Konfigurasi CMS (group "Kontak") sudah ada di
`backend/src/config/siteContent.ts` → `contact.whatsapp_*` + `blueprint_chat_*`.

### Status asisten virtual (terverifikasi via HTTP)
```
GET /api/ai/status
→ {"success":true,"data":{"enabled":true,"model":"bluepack-coding","provider":"sanata-ai"}}

POST /api/ai/chat  → 200, jawaban lengkap Bahasa Indonesia ✅
```
Jadi **asisten virtual sudah berjalan** — yang belum ada adalah management API key-nya.

### Catatan "hapus WhatsApp-nya"
Permintaan user ambigu (hapus widget WhatsApp, atau hapus tombol wa.me saja).
Yang aman & konsisten: **pertahankan widget** (sudah jadi pipeline prospek
`Inquiry`), tapi **hapus tombol WhatsApp mengambang ganda** dari situs publik
agar tidak ada dua widget bertumpuk (`WhatsAppFloat` + `BlueprintChatWrapper`
keduanya fixed bottom-right).

## 3. Pencarian yang tidak sama theme

Modul `referensi-harga` memakai `focus:border-blue-500 focus:ring-blue-500`
(11 file) sementara standar admin = aksen desert
`focus:border-desert-400/40 focus:ring-2 focus:ring-desert-400/10`.

Juga ada kelas Tailwind **rusak** hasil `sed` global `slate-` → `charcoal-`:
`-trancharcoal-y-1/2` dan `-trancharcoal-x-1/2` (5 file). Kelas itu tidak ada
di Tailwind, jadi ikon tidak ter-center.

## 4. Menu tautan perangkat + API key

### Yang sudah ada (dipakai ulang, tidak dibuat ulang)
- **WhatsApp**: `BroadcastChannelConnection` + gateway Baileys, QR pairing.
  `POST /api/broadcasts/connections/whatsapp/quick-connect`.
- **Instagram / Facebook / Threads**: `SocialAccount`, login via sesi,
  kredensial terenkripsi (`encryptSecret`).

### Yang belum ada
- **Tabel API key terenkripsi** yang dikelola admin.
- **Halaman "Perangkat Tertaut"** yang menyatukan WhatsApp + IG + FB + API key.

### Keputusan desain
`SiteSetting` **tidak boleh** dipakai untuk API key — nilainya ikut terkirim ke
`GET /api/site-content/public` (`siteContent.service.ts:39` → `findMany()`
tanpa filter). Model baru `ApiCredential` dengan `secret` terenkripsi AES-256-GCM.

## 5. Rencana implementasi

| # | Item | File |
|---|------|------|
| 1 | Fix `DeleteRowButton` (id + action) | `marketing/components/MarketingActions.tsx` |
| 2 | Update 2 pemanggil Server Component | `marketing/templates/page.tsx`, `marketing/offers/page.tsx` |
| 3 | Hapus kelas `-trancharcoal-*` | 5 file |
| 4 | Samakan fokus input referensi-harga ke desert | 6 file |
| 5 | Model `ApiCredential` + enum | `backend/prisma/schema.prisma` |
| 6 | Migration | `backend/prisma/migrations/20261109160000_add_api_credentials` |
| 7 | Service + validator + controller + route API key | `backend/src/{services,validators,controllers,routes}/` |
| 8 | Halaman "Perangkat Tertaut" | `frontend-next/src/app/admin/(dashboard)/devices/` |
| 9 | Menu navigasi | `frontend-next/src/components/admin/AdminShell.tsx` |
| 10 | Satu widget mengambang saja di situs publik | `frontend-next/src/app/(public)/layout.tsx` |

## 6. Verifikasi
```bash
cd backend && npx tsc --noEmit
cd frontend-next && npm run build
```

## 7. Status implementasi (selesai)

| # | Item | Status | Bukti |
|---|------|--------|-------|
| 1 | Fix `DeleteRowButton` (id + action) | Selesai | `MarketingActions.tsx:156` |
| 2 | Update 2 pemanggil Server Component | Selesai | templates/offers page.tsx |
| 3 | Hapus kelas `-trancharcoal-*` | Selesai | 0 sisa di repo |
| 4 | Samakan fokus input referensi-harga ke desert | Selesai | 0 kelas `blue-*`/`gray-300`, diverifikasi via DOM |
| 5 | Model `ApiCredential` + enum | Selesai | `schema.prisma` + migration `20261109180000_add_api_credentials` |
| 6 | Migration | Selesai | ter-apply, tabel diverifikasi via `information_schema` |
| 7 | Service + validator + controller + route API key | Selesai | `/api/api-credentials`, `tsc --noEmit` bersih |
| 8 | Halaman "Perangkat Tertaut" | Selesai | `/admin/devices`, muncul di output build |
| 9 | Menu navigasi | Selesai | grup "Sistem" di `AdminShell.tsx` |
| 10 | Satu widget mengambang saja di situs publik | Selesai | `PublicChatWidget.tsx` - AI bila siap, WhatsApp sebagai cadangan |

### Tambahan: AI memakai kredensial dari panel

`ai.service.ts` kini membaca kredensial provider `AI` dari tabel `ApiCredential`
(terenkripsi AES-256-GCM), dengan variabel environment sebagai cadangan.
Cache 60 detik + `aiService.invalidate()` setiap kali kredensial berubah.
`GET /api/ai/status` melaporkan `source: "admin-panel" | "environment"`.

### Tambahan: bug header non-Latin-1 ditemukan saat pengujian

Judul halaman memakai tanda hubung panjang (`—`, U+2014). Nilai header HTTP hanya
boleh ISO-8859-1, sehingga `fetch` melempar:
`Failed to read the 'headers' property from 'RequestInit': String contains non ISO-8859-1 code point.`
Akibatnya widget chat AI **tidak bisa mengirim pesan sama sekali** di situs ini.

Fix: klien mengirim `encodeURIComponent(document.title)` dan
`encodeURIComponent(window.location.href)`; backend `decodeHeader()` memesingkan
keduanya. Header lama yang belum di-encode tetap diparse apa adanya.

### Peringatan operasional

- `prisma migrate dev` tidak bisa dipakai dalam sesi non-interaktif. Tulis SQL
  migration manual lalu jalankan `prisma migrate deploy`.
- Kalau `migrate deploy` gagal di tengah jalan, baris `_prisma_migrations` tetap
  tercatat sebagai *failed*. Perbaiki SQL-nya lalu jalankan
  `npx prisma migrate resolve --applied <nama-migration>` (bukan
  `--rolled-back`, karena migrasi yang gagal tidak bisa di-roll-back).
- `prisma generate` gagal dengan EPERM bila ada proses yang memegang
  `query_engine-windows.dll.node` (backend dev masih jalan). Hentikan proses
  itu, hapus file `.tmp*` yang tertinggal, lalu generate ulang.
