# Registry Akun, Bridging Riset→Prospek, Panel Admin Mobile — Indeks Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement these plans task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu registry akun terpadu yang dilihat admin, hasil riset konstruksi yang berubah jadi prospek CRM, dan seluruh 50 halaman bertabel panel admin yang nyaman di 375px.

**Architecture:** Tiga subsurface independen yang saling menyentuh tapi tak saling bergantung runtime. (1) `ChannelAccount` = lapisan identitas baru di atas `SocialAccount` / `SocialAutomationAccount` / `BroadcastChannelConnection` — data spesifik tetap di tabelnya masing-masing, registry hanya memegang FK + status gabungan yang **dihitung saat baca**. (2) `leadBridge.service.ts` = jalur kedua-born prospek: `ResearchItem` → `ScrapedLeadProfile` → `MarketingContact`, dengan tulisan non-destruktif. (3) `ResponsiveTable` jadi satu-satunya pola tabel admin; file bertabel yang Server Component dipecah jadi anak client.

**Tech Stack:** Node 18+ / Express 4 (CommonJS) / Prisma 5.22 / PostgreSQL 18 · React 19 / Next.js 16 App Router / Tailwind v4 · Vitest 4.1.12

**Spec:** `docs/superpowers/specs/2026-11-26-registry-akun-bridging-mobile-design.md` · **Builder check:** `docs/superpowers/specs/_builder-check-registry.md`

---

## Plan yang Tersedia

| Plan | Cakupan | Deliverable |
|---|---|---|
| `2026-11-27-registry-akun-terpadu.md` | Tabel `ChannelAccount`, service status/kapabilitas, API `/api/accounts`, backfill, tab registry di Growth Engine | Admin melihat satu akun terpadu + status `DEGRADED` yang sebelumnya tak terlihat |
| `2026-11-27-bridging-riset-prospek.md` | `sourceKind` di `ResearchItem`, `leadBridge.service.ts`, handoff ke `MarketingContact`, endpoint promote-leads, tombol di panel Riset | Hasil riset menjadi prospek CRM yang ter-segmentasi (perlu persetujuan admin sebelum kampanye) |
| `2026-11-27-panel-admin-mobile.md` | 6 batch konversi 50 file bertabel ke `ResponsiveTable` + perluasan primitive | Semua halaman admin nyaman di 375px |

**Urutan eksekusi:** Plan 1 → Plan 2 → Plan 3. Alasannya: Plan 3 batch M1 menyentuh `growth-engine/` (tempat tab registry ada), jadi Plan 1 harus selesai lebih dulu supaya M1 mengonversi `AccountManager` yang sudah berada di halaman yang sama dengan panel registry.

---

## Global Constraints

- **Bahasa komentar & penjelasan logika bisnis: Bahasa Indonesia.** Inhiben bahasa Inggris pada identifier.
- Backend **CommonJS** — `import.meta` tidak valid; pakai `__dirname`. ES Modules + `async/await` di seluruh kode baru.
- Backend strict TypeScript, alias `@` → `backend/src` (`backend/vitest.config.mts`). Frontend strict TypeScript, alias `@` → `frontend-next/src` (`frontend-next/vitest.config.mts`).
- **Semua komentar & penjelasan logika bisnis dalam Bahasa Indonesia.**
- Route Express: route statis/prefix **wajib** didaftarkan **di atas** route ber-parameter (`/:id`).
- Prisma: enum & kolom baru lewat `backend/prisma/migrations/<timestamp>_nama/migration.sql` — SQL idempoten (`DO $$ ... EXCEPTION WHEN duplicate_object`) seperti migrasi `20261126120000_add_research_sources`.
- Skema Prisma: `backend/prisma/schema.prisma`. Migrasi: `npm run prisma:migrate --workspace backend` (= `prisma migrate deploy`).
- Tak ada agregator berbayar (Apify/ScraperAPI), tak ada proxy residensial.
- Tabel lama **tidak** dihapus dan **tidak** dipindahkan datanya. Registry bersifat additive & reversible (`DROP TABLE channel_accounts` + `DROP COLUMN` FK).
- `navRegistry.ts` **tidak** berubah untuk registry — tab Growth Engine sudah ada di sana.
- Prinsip **entity resolution**: identitas terpusat, data spesifik tetap di tabel hilir, *survivorship rule* saat status berbeda.
- Halaman `admin/print/*` **tidak** disentuh.

---

## Keputusan Builder (menutup 15 pertanyaan builder-check)

Spec §5 sudah direvisi (lihat diff di `git diff docs/superpowers/specs/2026-11-26-registry-akun-bridging-mobile-design.md`). Keputusan final yang mengikat ketiga plan:

1. **Status registry** — kolom `status` **disimpan** (untuk filter/indeks) tapi **nilainya tak pernah dipercaya**: selalu dihitung ulang saat baca dari status child. Fungsi murni `computeChannelAccountStatus` + `computeCapabilities`. Hook tulis (`syncChannelAccountStatus`) hanya menulis cache kolom, dan **best-effort** (try/catch) — kegagalan hook tak boleh menggagalkan login/publish.
2. **Sisi FK** — FK `socialAccountId` / `automationAccountId` ada di `ChannelAccount` (satu registry row = satu legacy row, `@unique`). FK `channelAccountId` ada di `BroadcastChannelConnection` (sisi-many, tanpa `@unique`). Model lama hanya dapat back-relation tanpa `fields`.
3. **Platform lead** — field baru `sourceKind` di `ResearchItem`, diisi kelima fetcher. `platform` lead = `sourceKind` yang dinormalisasi (`MASTODON_TAG`→`MASTODON`, `RSS_FEED`→`RSS`, dst). `ResearchItem.source` tetap label tampilan.
4. **Promotion dibatasi** — hanya `MASTODON_TAG` (author = akun orang) dan `RSS_FEED` **bila** `creator`/`author` ada. `BING_NEWS`, `TELEGRAM_CHANNEL`, `YOUTUBE_CHANNEL` **tidak** dipromosikan; item dilewati **dan dilaporkan**.
5. **Ekstraksi kontak dibatasi** — `enrichLeadProfile` dapat parameter `contactSources?: ("bio" | "snippet" | "externalUrl")[]` (default: ketiganya, perilaku lama tak berubah). `leadBridge` memakai `["bio", "externalUrl"]`. `contextSnippet` **tidak pernah** jadi sumber ekstraksi kontak pada jalur riset.
6. **`marketingContactId` bukan `@unique`** — many-to-one + `@@index([marketingContactId])`. Idempotensi dijamin logika service.
7. **Consent** — `consentMarketing = false` untuk kontak hasil riset; kontak masuk panel Marketing **ter-segmentasi**, tapi **tak bisa** masuk kampanye sampai admin menyetujui. Ditambah aksi persetujuan (`PATCH /admin/marketing/contacts/:id` dengan `isSubscribed: true` → `consentMarketing = true` + `consentDate`). Klaim tujuan dikoreksi menjadi "ter-segmentasi, perlu persetujuan admin sebelum bisa kampanye".
8. **Tulis non-destruktif ke kontak** — `tags` digabung (Set lama + baru), `notes` di-append (baris baru di bawah), `leadScore = max(existing, intentScore)`, `name` tak diubah bila kontak sudah ada, `source` diisi hanya bila null, `consentMarketing` & `status` tak diubah.
9. **Lookup kontak** — cocokkan **10 digit terakhir** (pola `findContactByPhone` di `marketingChat.service.ts`), bukan `findUnique` persis. Email dicocokkan `lowercase` + `trim`.
10. **Nomor kanonik** — `normalizeIndonesianPhone` (dari `LeadProfileEnricher`), **bukan** `cleanPhone`. `cleanPhone` pada `createContact`/`updateContact` kontak manual **tidak diubah**.
11. **`name` kontak hasil riset** — `"Riset: {author tanpa @/#}"`. `author` null → item dilewati.
12. **Attach/detach** — `PATCH /api/accounts/:id` menerima opsional `socialAccountId` / `automationAccountId`. Validasi: platform registry harus cocok platform target; target tak boleh sudah tertaut ke registry lain; keduanya tak boleh menunjuk baris yang sama; `null` = lepas (baris legacy tak dihapus).
13. **Halaman UI registry** — tab baru `"akun-terpadu"` di `GrowthEngineCenter.tsx` + `ChannelAccountPanel.tsx` (client). `navRegistry.ts` tak berubah.
14. **Server Component** — 9 file server tak bisa mengoper `render` sebagai prop; dipecah jadi anak client `XxxTable.tsx` (`"use client"`). Hitungan batch dikoreksi: `rab`=10, `marketing`=5, `sisanya`=13, total 50.
15. **Upsert lead non-destruktif** — `leadBridge` **tak** memakai `persistLead`. `intentScore` disimpan di baris `notes` (`Skor intensi: N`), tak ada kolom skor baru.

---

## Review Focus

Lima kelas input/kondisi yang paling mungkin menggigit pengguna nyata. Setiap baris di sini dipin oleh satu test di plan pemiliknya.

1. **Satu akun ada di dua tabel legacy** (mis. `SocialAccount` + `SocialAutomationAccount` dengan username sama) → harus jadi **satu** baris registry, bukan dua; tak ada duplikat `(platform, username)`. → Plan 1, Task 2.
2. **Backfill dijalankan dua kali** (admin klik "Sinkronkan" lagi) → jumlah baris registry tak berubah, tak ada error P2002. → Plan 1, Task 3.
3. **Item riset tanpa penulis** (author/creator null) → item **dilewati** dengan laporan jumlah per kategori, bukan disimpan sebagai lead tanpa identitas. → Plan 2, Task 3.
4. **Nomor WA ditulis beda format** (`+62 812-3456-7890` vs `081234567890` vs `81234567890`) → ketiganya jadi **satu** kontak `MarketingContact`, bukan tiga. → Plan 2, Task 4.
5. **Halaman admin di 375px** → tabel 9 kolom (mis. `AccountManager`) jadi kartu dengan tombol aksi yang bisa diklik, tanpa scroll horizontal halaman. → Plan 3, Task 1 + tiap batch.

---

## Verifikasi Akhir (wajib, setelah ketiga plan selesai)

```bash
# 1. Backend — typecheck + test
cd backend && npx tsc -p tsconfig.json --noEmit && npx vitest run

# 2. Backend — build produksi
npm run build --workspace backend

# 3. Frontend — test (JANGAN jalankan `next build` paralel dengan proses lain)
cd frontend-next && npx vitest run

# 4. Frontend — build (satu per satu, log ditulis ke file)
npm run build --workspace frontend-next > ../frontend-build.log 2>&1; tail -40 ../frontend-build.log

# 5. Migrasi terpasang
npm run prisma:migrate --workspace backend
```

> **Peringatan build Next.js:** jangan menjalankan `next build` paralel (2+ proses) — muncul "⨯ Another next build process is already running". Jalankan satu per satu dan tulis log ke file, jangan pipe `tail` saat proses masih berjalan.
