# Konsolidasi Kredensial — Status & Rencana

## ✅ Done (terverifikasi)

| Lapis | Artefak | Status |
|---|---|---|
| Schema | `ApiCredential.key` (unique, nullable) + enum `META_WEBHOOK`, `TELEGRAM_WEBHOOK` | ✅ |
| Migration | `20261116120000_add_credential_key` — sudah ter-apply (`migrate status`: up to date) | ✅ |
| Resolver | `services/credentialResolver.service.ts` — 7 slot, prioritas panel → environment, cache 60s | ✅ |
| Service | `apiCredential.service.ts` — CRUD + proteksi slot ganda + provider turunan dari slot | ✅ |
| Controller | `apiCredential.controller.ts` — `GET /api-credentials/status` | ✅ |
| Routes | `/status` didaftarkan SEBELUM `/:id` | ✅ |
| Validator | `apiCredentialKeySchema` (7 slot) | ✅ |
| Konsumen | ai.service, seo-ai.service, mailer, openwaClient, openwaWebhook.routes, socialWebhook.routes, callbackRegistry | ✅ |
| Frontend | `CredentialsPanel` — panel Status Kredensial Aktif + pemilih slot + lencana slot | ✅ |
| Frontend | `page.tsx` → `DevicesCenter` → `CredentialsPanel` menerima `slotStatus` | ✅ |
| Frontend | `actions.ts` — tabel pemetaan slot→provider dihapus (server menurunkan) | ✅ |

## ✅ Duplikasi sumber kebenaran dihapus

| Lokasi | Sebelum | Sesudah |
|---|---|---|
| `env.ts` | `openwa.webhookSecret`, `social.*` (3 field), `smtp.pass` | dihapus — semua lewat resolver |
| `mailer.ts` | resolver + `env.smtp.pass` (dua sumber) | hanya resolver |
| `openwaWebhook.service.ts` | `env.openwa.webhookSecret` untuk hash idempotensi | resolver (slot `openwa.webhook_secret`) |
| `actions.ts` (frontend) | `SLOT_PROVIDER` (tabel manual) | provider diturunkan server dari slot |

## ✅ Bug ditemukan & diperbaiki

- **URL callback WhatsApp ganda** — `OPENWA_WEBHOOK_URL` berisi URL LENGKAP,
  tapi `callbackRegistry` memperlakukannya sebagai base lalu menambahkan path
  lagi → `.../api/webhooks/openwa/api/webhooks/openwa`.
  Fix: ambil `origin` saja, plus fallback aman bila env bukan URL valid.

## ✅ Verifikasi (HTTP nyata + browser)

- `backend/scripts/verify-credential-slots.py` → 8/8 lolos, 0 error server
- Browser (UI sungguhan): simpan kredensial dengan slot `smtp.password` +
  kategori sengaja salah `OTHER` → tersimpan kategori **Email / SMTP**;
  status slot berubah **Dari Panel**; slot terpakai otomatis `disabled` di dropdown
- `tsc --noEmit` backend + frontend: exit 0
- `next build`: exit 0, 97/97 halaman
- Data uji sudah dibersihkan; DB hanya menyisakan kredensial asli (Postiz)

## ⏳ Blocked

(none)
