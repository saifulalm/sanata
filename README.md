# Sanata Construction

Enterprise construction-company platform: a Next.js public marketing site **and** admin panel, backed by an Express/Prisma/PostgreSQL API.

Tagline: *"Mitra Konstruksi Terpercaya."*

---

## Quick Start — Install & Run (Developer Baru)

> Jalur cepat untuk menjalankan aplikasi di mesin lokal. Untuk panduan lengkap
> PostgreSQL, seeder, client portal, dan deployment produksi, lihat bagian
> **[Setup](#setup)** dan **[Tutorial PostgreSQL](#tutorial-postgresql)** di bawah.

### 1. Prasyarat

| Kebutuhan | Versi | Catatan |
|---|---|---|
| Node.js | **20.9+** | Minimal untuk Next.js 16. Cek: `node -v` |
| npm | 10+ | Sudah ikut Node.js |
| PostgreSQL | **14+** | Laragon sudah membawa PostgreSQL 16 |
| Redis | opsional | Hanya untuk cache; aplikasi jalan tanpanya |

Verifikasi cepat:

```bash
node -v
npm -v
node startDatabase.js status   #-cek PostgreSQL & database "sanata"
```

### 2. Clone & install dependensi

```bash
git clone <url-repo> sanata
cd sanata
npm install
```

`npm install` di root otomatis memasang **kedua workspace** (`backend` dan
`frontend-next`) sekaligus menjalankan `prisma generate` lewat `postinstall`.

### 3. Siapkan file environment

```bash
cp backend/.env.example backend/.env
cp frontend-next/.env.example frontend-next/.env.local
```

Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend-next\.env.example frontend-next\.env.local
```

Lalu isi `backend/.env`. **Tiga variabel ini wajib diganti** (sisanya opsional):

```env
DATABASE_URL="postgresql://postgres:PASSWORD_ANDA@localhost:5432/sanata?schema=public"
JWT_ACCESS_SECRET="<kunci-acak-minimal-32-karakter>"
JWT_REFRESH_SECRET="<kunci-acak-berbeda-minimal-32-karakter>"
```

Buat kunci acak yang kuat:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> Password PostgreSQL dengan karakter khusus (`@`, `:`, `/`, `#`) **wajib
> di-URL-encode**: `@`→`%40`, `:`→`%3A`, `/`→`%2F`, `#`→`%23`.
>
> Daftar lengkap semua variabel dan penjelasan tiap slot kredensial ada di
> `backend/.env.example` (sudah terdokumentasi per blok).

### 4. Siapkan database (migrasi + seeder)

```bash
node startDatabase.js setup
```

Perintah ini mulai PostgreSQL, membuat database `sanata`, menjalankan seluruh
Prisma migration, lalu mengisi data demo. Equivalent manual:

```bash
node startDatabase.js create
node startDatabase.js migrate
node startDatabase.js seed
```

> `backend/.env` **wajib sudah ada** sebelum migrate/seed — Prisma membaca
> `DATABASE_URL` dari sana.

### 5. Jalankan aplikasi

**Otomatis (Linux/macOS/WSL) — satu perintah:**

```bash
npm run dev:up          # PostgreSQL + Redis + migrasi + backend + frontend
npm run dev:up:seed     # sama seperti di atas, plus isi data demo awal
```

Skrip `scripts/dev-up.sh` menyalakan PostgreSQL & Redis bila mati, menjalankan
`prisma migrate deploy`, lalu menyalakan backend (`:5000`) dan frontend
(`:5001`) di latar belakang. Log: `/tmp/sanata-backend.log` dan
`/tmp/sanata-web.log`.

Skrip ini idempoten: menjalankan ulang akan mematikan instance dev lama dulu
lalu start ulang yang baru. Cek cepat setelah start:

```bash
npm run smoke   # login admin + probe 6 endpoint API + 6 halaman frontend
```

**Manual — dua terminal terpisah:**

```bash
# Terminal 1 — API Express
npm run dev:backend        # http://localhost:5000  (Swagger: /api/docs)

# Terminal 2 — Next.js (situs publik + admin + client portal)
npm run dev:web            # http://localhost:5001
```

Buka di browser:

| Layanan | URL |
|---|---|
| Situs publik | http://localhost:5001 |
| Admin panel | http://localhost:5001/admin/login |
| Client portal | http://localhost:5001/client/login |
| Swagger API | http://localhost:5000/api/docs |
| Health check API | http://localhost:5000/health |

### 6. Login

| Role | Email | Password |
|---|---|---|
| Admin | `admin@sanatagroup.id` | `admin123` |
| Editor | `editor@sanatagroup.id` | `admin123` |

> Password di atas hanya untuk mesin lokal. **Ganti di produksi.**

### 7. Build produksi (opsional)

```bash
npm run build:backend      # prisma generate + tsc -> backend/dist
npm run build:web          # next build -> frontend-next/.next
```

Jalankan hasil build:

```bash
# Backend
cd backend && node dist/index.js

# Frontend
cd frontend-next && npx next start -p 5001
```

Panduan deploy lengkap (PM2 + Nginx + HTTPS, CentOS/Ubuntu) ada di bagian
**[Deployment (PM2 + Nginx)](#deployment-pm2--nginx)**.

### 8. Verifikasi (opsional, tapi berguna)

Tiga perintah di bawah sudah dipakai untuk memvalidasi dokumentasi ini:

```bash
npm run verify:env    # file .env.example lengkap? tidak ada rahasia bocor?
npm run lint          # ESLint frontend (Next.js 16)
npm run typecheck     # tsc --noEmit backend
npm run verify:boot   # nyalakan backend + frontend dari hasil build, cek /health & route
```

Hasil pada commit ini:

| Pemeriksaan | Hasil |
|---|---|
| `npm run lint` | 0 error, 447 warning (`no-unused-vars`, `react-hooks/exhaustive-deps`) |
| `npm run typecheck` | 0 error |
| `npm run build:web` | sukses |
| `npm run verify:env` | seluruh variabel wajib & opsional ada, tidak ada rahasia nyata |
| `npm run verify:boot` | backend `/health` → 200; frontend `/`, `/admin/login`, `/client/login` → 200 |
| `npm test --workspace backend` | 904 test / 69 file lulus |
| `npx vitest run` (dari `frontend-next`) | 307 test / 52 file lulus |

> **Catatan lint.** Next.js 16 sudah menghapus `next lint`, jadi ESLint
> dijalankan langsung lewat `eslint` (config: `frontend-next/eslint.config.mjs`).
> Warning yang tersisa bukan error dan tidak memblokir build — tapi
> **`react-hooks/exhaustive-deps`** sebaiknya dibereskan karena bisa
> menyebabkan bug stale-closure. Perintah perbaikan: `npm run lint:fix`.

---

## Architecture

```
sanata/
├── backend/           Express API — Prisma/PostgreSQL, JWT auth, RBAC, CRUD, uploads (src/, prisma/)
├── frontend-next/       Next.js 16 (App Router) — public site AND admin panel AND client portal
├── prisma/             Seed scripts (paseban, project-docs)
├── startDatabase.js    Script untuk manage PostgreSQL dan database
└── package.json         npm workspaces root
```

### Folder Structure

```
sanata/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Database schema (55 tables, enums, relations)
│   │   ├── seed.ts                # Main seeder (admin, categories, products, CMS, broadcasts)
│   │   ├── seed-client.ts         # Client portal demo seeder
│   │   └── migrations/            # Migration files (chronological)
│   │       ├── 20260806000000_init_postgres/
│   │       ├── 20260809202106_add_rab_schedule_progress/
│   │       ├── 20260809211902_add_field_reports_billing_baselines/
│   │       ├── 20260815110928_add_project_document_modules/
│   │       ├── 20260816023613_add_signatory/
│   │       ├── 20260816185518_unify_project_roles/
│   │       └── 20260908164539_recreate_migrations/
│   └── src/
│       ├── index.ts               # Entry point — bootstrap, ensureWorkforceRoles, listen
│       ├── app.ts                 # Express app factory (middleware, routes, error handler)
│       ├── config/
│       │   ├── env.ts             # Environment variable validation (Zod schema)
│       │   └── siteContent.ts     # CMS default values registry
│       ├── controllers/           # Request handlers (parse → call service → respond)
│       │   ├── auth.controller.ts       # Login, register, 2FA, refresh token
│       │   ├── clientPortal.controller.ts  # Client portal endpoints
│       │   ├── cms.controller.ts        # Content, categories, products CRUD
│       │   ├── inquiry.controller.ts    # Contact form submissions
│       │   ├── media.controller.ts      # File upload/list/delete
│       │   ├── users.controller.ts      # User management
│       │   ├── workforce.controller.ts   # Workforce roles
│       │   ├── audit.controller.ts      # Audit log viewer
│       │   ├── price-item.controller.ts # Harga Satuan Dasar
│       │   ├── ahsp.controller.ts       # Analisa Harga Satuan
│       │   ├── rab.controller.ts        # RAB (Rencana Anggaran Biaya)
│       │   ├── quotation.controller.ts   # Surat Penawaran
│       │   ├── daily-report.controller.ts # Laporan harian
│       │   ├── project-letter.controller.ts # Dokumen proyek (SPK/Invoice/Kwitansi/BAPP/BAST)
│       │   ├── progress-billing.controller.ts # Termin tagihan
│       │   ├── broadcast.controller.ts   # Broadcast multi-channel
│       │   ├── social.controller.ts      # Media sosial opensource (IG/Threads/FB)
│       │   ├── santra.controller.ts     # SANTRA (QC, Worker, Tool, KPI)
│       │   ├── site-content.controller.ts # CMS collections & settings
│       │   └── seo.controller.ts        # SEO configuration
│       ├── services/              # Business logic (query, transform, validate)
│       │   ├── auth.service.ts
│       │   ├── clientPortal.service.ts  # Client portal (projects, S-curve, reports, QC)
│       │   ├── cms.service.ts
│       │   ├── inquiry.service.ts
│       │   ├── media.service.ts
│       │   ├── users.service.ts
│       │   ├── workforceRole.service.ts  # Seed & manage project roles
│       │   ├── audit.service.ts
│       │   ├── priceItem.service.ts
│       │   ├── ahsp.service.ts
│       │   ├── rab.service.ts
│       │   ├── quotation.service.ts
│       │   ├── dailyReport.service.ts
│       │   ├── projectLetter.service.ts
│       │   ├── progressBilling.service.ts
│       │   ├── broadcast.service.ts
│       │   ├── social.service.ts         # Modul medsos opensource (threads-api, IG private API, puppeteer)
│       │   ├── santra.service.ts
│       │   ├── siteContent.service.ts
│       │   └── seo.service.ts
│       ├── routes/                # Route definitions (mount controllers)
│       │   ├── index.ts               # Mounts all route groups
│       │   ├── auth.routes.ts
│       │   ├── client.routes.ts       # /api/client/*
│       │   ├── cms.routes.ts
│       │   ├── inquiry.routes.ts
│       │   ├── media.routes.ts
│       │   ├── users.routes.ts
│       │   ├── workforce.routes.ts
│       │   ├── audit.routes.ts
│       │   ├── price-item.routes.ts
│       │   ├── ahsp.routes.ts
│       │   ├── rab.routes.ts
│       │   ├── quotation.routes.ts
│       │   ├── daily-report.routes.ts
│       │   ├── project-letter.routes.ts
│       │   ├── progress-billing.routes.ts
│       │   ├── broadcast.routes.ts
│       │   ├── social.routes.ts           # 13 endpoint /api/social
│       │   ├── santra.routes.ts
│       │   ├── site-content.routes.ts
│       │   └── seo.routes.ts
│       ├── middleware/            # Express middleware
│       │   ├── auth.ts               # JWT verification, role checks
│       │   ├── rbac.ts               # Role-based access control
│       │   ├── rateLimiters.ts      # Global + per-endpoint rate limits
│       │   ├── errorHandler.ts      # Centralized error handler (Zod/Prisma/ApiError aware)
│       │   ├── upload.ts            # Multer file upload config
│       │   ├── audit.ts             # Audit log middleware
│       │   └── validate.ts          # Zod request validation
│       ├── lib/
│       │   ├── prisma.ts           # Prisma client singleton
│       │   ├── jwt.ts              # JWT sign/verify helpers
│       │   ├── logger.ts           # Winston logger
│       │   ├── storage.ts          # Pluggable storage driver (local / S3 / R2)
│       │   ├── mailer.ts          # Nodemailer (inquiry notifications)
│       │   ├── cache.ts           # Redis caching with version-tag invalidation
│       │   ├── broadcast/         # Broadcast channel adapters
│       │   │   ├── index.ts           # Router (dispatches to channel adapter)
│       │   │   ├── email.ts           # SMTP adapter
│       │   │   ├── telegram.ts        # Bot API adapter
│       │   │   ├── instagram.ts        # Meta Messaging API adapter
│       │   │   └── facebook.ts        # Messenger API adapter
│       │   └── whatsapp.ts        # WhatsApp agents & FAQ matcher
│       ├── utils/
│       │   ├── ApiError.ts        # Custom error class (400/401/403/404/409/500)
│       │   ├── ApiResponse.ts     # Consistent JSON response helpers
│       │   ├── helpers.ts        # Decimal math, tanggal formatting, dll.
│       │   └── validators/        # Zod input schemas
│       │       ├── auth.validator.ts
│       │       ├── cms.validator.ts
│       │       ├── rab.validator.ts
│       │       └── ...
│       └── types/                 # TypeScript type augmentations
│
├── frontend-next/
│   ├── src/
│   │   ├── app/                  # Next.js App Router pages
│   │   │   ├── (public)/         # Public marketing site routes
│   │   │   │   ├── page.tsx           # Homepage (Under Construction / FuturisticHomePage)
│   │   │   │   ├── layout.tsx         # Public layout (EnhancedHeader + EnhancedFooter)
│   │   │   │   ├── under-construction/
│   │   │   │   ├── about/
│   │   │   │   ├── services/
│   │   │   │   ├── projects/
│   │   │   │   ├── journal/
│   │   │   │   ├── contact/
│   │   │   │   ├── gallery/
│   │   │   │   ├── testimonials/
│   │   │   │   ├── clients/
│   │   │   │   ├── career/
│   │   │   │   ├── faq/
│   │   │   │   ├── privacy/
│   │   │   │   ├── terms/
│   │   │   │   └── process/
│   │   │   ├── admin/             # Admin panel (protected by middleware + BFF cookie)
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── login/
│   │   │   │   ├── (dashboard)/
│   │   │   │   │   ├── page.tsx       # Dashboard
│   │   │   │   │   ├── products/
│   │   │   │   │   ├── contents/
│   │   │   │   │   ├── categories/
│   │   │   │   │   ├── users/
│   │   │   │   │   ├── inquiries/
│   │   │   │   │   ├── broadcasts/
│   │   │   │   │   ├── media/
│   │   │   │   │   ├── site-content/
│   │   │   │   │   ├── seo/
│   │   │   │   │   ├── price-items/
│   │   │   │   │   ├── ahsp/
│   │   │   │   │   ├── rab/
│   │   │   │   │   │   ├── [id]/
│   │   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   │   ├── schedule/
│   │   │   │   │   │   │   ├── daily-reports/
│   │   │   │   │   │   │   ├── billings/
│   │   │   │   │   │   │   └── print/
│   │   │   │   │   ├── quotations/
│   │   │   │   │   ├── signatories/
│   │   │   │   │   ├── workforce/
│   │   │   │   │   ├── audit-log/
│   │   │   │   │   ├── security/
│   │   │   │   │   ├── settings/
│   │   │   │   │   ├── scraper/
│   │   │   │   │   └── submissions/
│   │   │   │   └── print/
│   │   │   │       ├── rab/[id]/page.tsx
│   │   │   │       ├── quotation/[id]/page.tsx
│   │   │   │       └── daily-report/[id]/page.tsx
│   │   │   ├── client/            # Client Portal (localStorage auth)
│   │   │   │   ├── login/
│   │   │   │   ├── register/
│   │   │   │   ├── page.tsx           # Client dashboard
│   │   │   │   ├── projects/
│   │   │   │   ├── project/[id]/
│   │   │   │   ├── notifications/
│   │   │   │   └── settings/
│   │   │   ├── proxy.ts          # BFF auth proxy (refreshes cookies server-side)
│   │   │   └── globals.css
│   │   ├── components/
│   │   │   ├── home/
│   │   │   │   ├── FuturisticHomePage.tsx  # Public homepage (SSR)
│   │   │   │   ├── HeroScene.tsx           # 3D exploded floor view (three.js)
│   │   │   │   ├── GarisWaktu4D.tsx        # 4D timeline (schedule + model)
│   │   │   │   └── ...
│   │   │   ├── public/
│   │   │   │   ├── Header.tsx
│   │   │   │   ├── Footer.tsx
│   │   │   │   ├── WhatsAppFloat.tsx       # WhatsApp widget (FAQ + agents)
│   │   │   │   └── ...
│   │   │   ├── admin/
│   │   │   │   ├── layout.tsx        # Admin layout (sidebar, header, breadcrumbs)
│   │   │   │   ├── ui.tsx           # Design system primitives (Panel, Badge, TableWrap, btn())
│   │   │   │   ├── CommandPalette.tsx # Ctrl+K menu navigator
│   │   │   │   ├── Sidebar.tsx
│   │   │   │   └── forms/
│   │   │   │       ├── ContentForm.tsx
│   │   │   │       ├── ProductForm.tsx
│   │   │   │       ├── RabForm.tsx
│   │   │   │       └── ...
│   │   │   ├── client/
│   │   │   │   ├── ClientLayout.tsx
│   │   │   │   ├── ProjectCard.tsx
│   │   │   │   ├── SCurveChart.tsx
│   │   │   │   ├── DailyReportList.tsx
│   │   │   │   └── ...
│   │   │   └── ui/                  # Shared UI primitives (shared across admin + client)
│   │   │       ├── Button.tsx
│   │   │       ├── Dialog.tsx
│   │   │       ├── Skeleton.tsx
│   │   │       └── ...
│   │   ├── lib/
│   │   │   ├── api.ts            # Server-side API fetch (SSR/ISR)
│   │   │   ├── auth.ts           # Client-side auth helpers (localStorage)
│   │   │   ├── clientPortal.ts   # Client portal API client (getProjects, getSCurve, dll.)
│   │   │   ├── siteContent.ts    # CMS helpers (setting(), collection())
│   │   │   ├── seo.ts            # SEO config helpers
│   │   │   └── utils.ts
│   │   └── types/
│   │       ├── api.ts            # API response types (generated from OpenAPI)
│   │       └── cms.ts
│   ├── public/
│   │   ├── uploads/             # Uploaded files (generated at runtime)
│   │   └── ...
│   ├── next.config.ts
│   └── tailwind.config.ts
│
├── prisma/                       # Seed scripts (legacy, mostly unused)
│   └── ...
│
├── startDatabase.js             # PostgreSQL manager (cross-platform: Windows + Linux)
├── ecosystem.config.js           # PM2 config (NOT in repo — server-specific)
├── package.json                  # npm workspaces root
└── tsconfig.json
```

> **Catatan**: Berkas-berkas di `ecosystem.config.js` dan `backend/.env` tidak ikut di-repo karena berisi
> detail spesifik server. Setiap deployment membuat salinan lokalnya sendiri.



`frontend-next/src/app/(public)/*` is the public marketing site (Header/Footer chrome).
Homepage (`/`) currently redirects to the Under Construction page. All other public routes
(`/about`, `/services`, `/projects`, `/contact`, etc.) remain fully accessible with normal
Header/Footer/WhatsApp chrome. See **Maintenance Mode** section below for how to revert.

`frontend-next/src/app/under-construction/page.tsx` is a standalone full-page design
(Charcoal `#20282C` + Desert `#C9AD82`, blueprint grid background, animated crane SVG,
contact cards with real CMS data, WhatsApp CTA). It is NOT wrapped by the public layout's
EnhancedHeader + EnhancedFooter — those are conditionally skipped via URL detection in
`src/app/(public)/layout.tsx`.

`frontend-next/src/app/admin/*` is the admin panel: `admin/login` is unauthenticated,
everything under `admin/(dashboard)/*` is protected by Next.js middleware
(`middleware.ts`) which validates the `admin_access` httpOnly cookie (JWT).
A matching `requireAdminRole()`/`getAdminSession()` check inside every Server Component
and Server Action provides defense-in-depth — auth does not depend on middleware alone.

`frontend-next/src/app/client/*` is the **Client Portal** — a separate authenticated area
for construction project clients to monitor their projects. Routes under `/client/login` and
`/client/register` are public; all other `/client/*` routes are protected client-side by
`layout.tsx` which checks for a valid token in localStorage before rendering.

## Stack

> **Maintenance Mode**: The public homepage (`/`) is currently showing the Under Construction page.
> See the **Maintenance Mode** section at the bottom of this README for details and how to revert.

- **Backend**: Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, JWT (access + refresh) auth, Zod validation, Multer uploads, Nodemailer, Winston logging, Helmet/CORS/rate-limiting.
- **Frontend** (`frontend-next`): Next.js 16 (App Router, Turbopack), React 19.2, TypeScript, Tailwind CSS v4, Framer Motion, Recharts, TipTap, Lucide icons.

## Prerequisites

- Node.js 20.9+ (Next.js 16 minimum)
- PostgreSQL 14+ running locally (Laragon ships PostgreSQL 16 under
  `laragon/bin/postgresql/` — see the tutorial below)
- Redis (optional) — the API runs fine without it, just without response caching. Laragon
  ships a Redis binary under `laragon/bin/redis/`; start it with
  `redis-server.exe --port 6379` (on Windows, run it via PowerShell rather than Git Bash —
  the Windows Redis port doesn't bind correctly under Git Bash's socket emulation).

## Setup

1. Install dependencies (installs both workspaces):
   ```bash
   npm install
   ```

2. Configure the backend environment:
   ```bash
   cp backend/.env.example backend/.env
   ```
   (atau sekali jalan: `npm run setup:env` — menyalin kedua file env sekaligus, aman diulang karena file yang sudah ada tidak ditimpa)

   Sesuaikan `DATABASE_URL` dengan kredensial PostgreSQL Anda (lihat tutorial di bawah).
   Replace `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` with strong random values before deploying anywhere beyond local dev.

3. Configure the Next.js frontend environment:
   ```bash
   cp frontend-next/.env.example frontend-next/.env.local
   ```

4. Setup database dan schema — gunakan script otomatis:
   ```bash
   node startDatabase.js setup
   ```
   Ini akan: mulai PostgreSQL, buat database, jalankan migrations, dan seed data demo.

5. Run in development (separate terminals):
   ```bash
   npm run dev:backend     # http://localhost:5000 — API (docs at /api/docs)
   npm run dev:web         # http://localhost:5001 — public site + admin panel (/admin)
   ```
   Frontend lokal memakai:
   ```bash
   NEXT_PUBLIC_API_URL="http://localhost:5000/api"
   ```

### Seeder Guide

**Default login credentials:**
- Admin: `admin@sanatagroup.id` / `admin123`
- Editor: `editor@sanatagroup.id` / `admin123`

- Seeder root command:
  ```bash
  npm run prisma:seed
  ```
- Seeder backend workspace command:
  ```bash
  npm run prisma:seed --workspace backend
  ```
- Run the seeder **after**:
  1. `backend/.env` is configured
  2. database is created
  3. migrations have been applied with `npm run prisma:migrate`
- The seeder is designed to be safe to rerun:
  - admin/editor users are created with `upsert`
  - categories, sample products, articles, price items, and AHSP are refreshed/upserted
  - site settings are upserted, so new CMS keys added by newer code will appear automatically
  - site content collections are only inserted when a collection is still empty, so existing admin-managed content is not overwritten
- If you already have an older local database and want the new CMS collections/settings to appear:
  1. pull the latest code
  2. run `node startDatabase.js migrate` (atau `npm run prisma:migrate`)
  3. run `node startDatabase.js seed` (atau `npm run prisma:seed`)
- If you need a fully clean demo database, recreate the database first, run migrations, then run the seeder once.

### Client Portal Access Guide

The Client Portal allows construction project clients to monitor their projects online. Access is managed through a separate `Client` model in the database.

**Client Portal URL:** `http://localhost:5001/client/login`

#### How Client Access Works

1. **Registration** — Clients register at `/client/register` with email, password, name, phone, and company name
2. **Login** — Clients login at `/client/login` with their credentials
3. **Access Grant** — Admin must grant project access to clients from the RAB details page (`/admin/rab/{id}`)
4. **Project Access** — Once granted, clients can view their assigned projects in the Client Portal

#### Seeding Demo Clients

To create demo client accounts for testing:

```bash
cd backend
npx tsx prisma/seed-client.ts
```

Or add clients manually via Admin panel or database:

```sql
-- Create a client user
INSERT INTO "Client" (id, email, password, name, phone, "companyName", "notifyProgress", "notifyDocuments", "notifyMessages", "createdAt")
VALUES (
  gen_random_uuid(),
  'demo@sanatagroup.id',
  '$2b$10$...', -- hashed password (use bcrypt)
  'Demo Client',
  '081234567890',
  'PT Demo Indonesia',
  true,
  true,
  true,
  NOW()
);

-- Grant project access (link client to RAB)
INSERT INTO "ClientProjectAccess" (id, "clientId", "rabId", "accessLevel", "grantedAt")
VALUES (
  gen_random_uuid(),
  (SELECT id FROM "Client" WHERE email = 'demo@sanatagroup.id'),
  (SELECT id FROM "Rab" LIMIT 1), -- link to first RAB
  'FULL',
  NOW()
);
```

#### Client Portal Features

- **Dashboard** — Overview of all accessible projects with progress stats
- **Projects** — List of all assigned projects with status and progress
- **Project Details** — Detailed view of a specific project including:
  - Project information (title, location, dates, value)
  - Work progress with S-curve visualization
  - Daily reports with photos
  - QC records with pass/fail status
  - Document list
- **Notifications** — Real-time notifications about project updates
- **Settings** — Profile and notification preferences

#### Granting Project Access (Admin)

1. Go to Admin → RAB → Select a project
2. Scroll to "Akses Klien" section
3. Enter client email and select access level:
   - `VIEW_ONLY` — Can only view project details
   - `FULL` — Can view all including financials
4. Click "Berikan Akses"

#### Client Portal Auth Flow

```
Browser                           Frontend                        Backend
   |                                  |                               |
   |-- GET /client/login -----------> |                               |
   |<--------------------------------- |                               |
   |   (form rendered)               |                               |
   |                                  |                               |
   |-- POST /api/client/login ------> | ---- POST /api/client/login -->|
   |   {email, password}             |         {email, password}    |
   |                                  |                               |
   |<--------------------------------- | <-- Set client_refresh cookie |
   |   {accessToken, client}          | ---- Return {accessToken} -->|
   |                                  |                               |
   | (store token in localStorage)    |                               |
   |-- GET /client/dashboard -------->|                               |
   |   (include token in header)      |                               |
   |<--------------------------------- |                               |
   |   (render dashboard)             |                               |
```

#### Troubleshooting

| Issue | Solution |
|-------|---------|
| Login loop | Clear localStorage: `localStorage.clear()` then refresh |
| "Memuat..." forever | Check browser console for API errors |
| No projects shown | Ensure admin has granted access in RAB details |
| Token expired | Re-login to get new token |

---

## Tutorial PostgreSQL

Proyek ini memakai PostgreSQL 14+ (diuji pada 16.1) sebagai satu-satunya database.
Bagian ini memuat pemasangan, pembuatan database, penerapan skema, verifikasi, sampai
backup.

### Script Otomatis startDatabase.js

Untuk kemudahan, gunakan script `startDatabase.js` yang menangani semua operasi
database secara otomatis:

```bash
node startDatabase.js              # cek status saja
node startDatabase.js start        # mulai PostgreSQL
node startDatabase.js stop        # hentikan PostgreSQL
node startDatabase.js restart     # restart PostgreSQL
node startDatabase.js status      # tampilkan status lengkap
node startDatabase.js create      # buat database sanata
node startDatabase.js migrate     # jalankan Prisma migrations
node startDatabase.js seed         # jalankan Prisma seeder
node startDatabase.js setup        # setup lengkap (start + create + migrate + seed)
node startDatabase.js reset        # reset database (hapus + buat + migrate + seed)
node startDatabase.js verify       # verifikasi koneksi database
node startDatabase.js help        # tampilkan bantuan
```

Script ini menangani:
- Pemeriksaan PostgreSQL (install, data directory, running status)
- Pembuatan database jika belum ada
- Eksekusi Prisma migrations
- Eksekusi Prisma seed
- Verifikasi koneksi

### 1. Menyiapkan server

**Laragon (Windows)** — PostgreSQL sudah dibundel, tinggal dijalankan:

```bash
"D:/laragon/bin/postgresql/postgresql-16.1-1-windows-x64-binaries/bin/pg_ctl" -D "D:/laragon/data/postgresql-16" -l "D:/laragon/data/postgresql-16/server.log" start
```

Hentikan dengan `... pg_ctl -D "D:/laragon/data/postgresql-16" stop`. Sesuaikan versi pada
path bila folder di mesin Anda berbeda. Kalau folder data belum ada, inisialisasi dulu:

```bash
"D:/laragon/bin/postgresql/postgresql-16.1-1-windows-x64-binaries/bin/initdb" -D "D:/laragon/data/postgresql-16" -U postgres --encoding=UTF8 --locale=C
```

**Linux / macOS**

```bash
sudo apt install postgresql          # Debian/Ubuntu
brew install postgresql@16 && brew services start postgresql@16   # macOS
```

**Docker** — cara tercepat kalau tak ingin memasang apa pun:

```bash
docker run --name sanata-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=sanata -p 5432:5432 -d postgres:16
```

Pastikan server hidup:

```bash
psql -h 127.0.0.1 -U postgres -c "SELECT version()"
```

### 2. Membuat database

```bash
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE sanata"
```

PostgreSQL memakai UTF-8 secara default, jadi tidak perlu menyetel charset/collation
apa pun saat membuat database. Untuk memakai user khusus (disarankan di server):

```bash
psql -h 127.0.0.1 -U postgres <<'SQL'
CREATE USER sanata_app WITH PASSWORD 'ganti-password-ini';
CREATE DATABASE sanata OWNER sanata_app;
GRANT ALL PRIVILEGES ON DATABASE sanata TO sanata_app;
SQL
```

### 3. Mengisi `DATABASE_URL`

Di `backend/.env`:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/sanata?schema=public"
```

Catatan:
- Format: `postgresql://USER:PASSWORD@HOST:PORT/DATABASE?schema=public`
- Password dengan karakter khusus wajib di-URL-encode — `@` → `%40`, `:` → `%3A`, `/` → `%2F`
- Server yang mewajibkan TLS: tambahkan `&sslmode=require`
- Layanan terkelola (Supabase, Neon, RDS) biasanya sudah memberi connection string siap pakai

### 4. Menerapkan skema

Development (membuat migration baru saat schema berubah):

```bash
npm run prisma:migrate
```

Production / CI (hanya menerapkan migration yang sudah ada, tidak pernah mengubah schema):

```bash
npm run prisma:generate --workspace backend
npx prisma migrate deploy --schema backend/prisma/schema.prisma
```

Cek hasilnya:

```bash
npx prisma migrate status --schema backend/prisma/schema.prisma
```

### 5. Seed & verifikasi

```bash
npm run prisma:seed
psql -h 127.0.0.1 -U postgres -d sanata -c "\dt"
```

Login bawaan: `admin@sanatagroup.id` / `admin123`.

### 6. Backup & restore

```bash
pg_dump -h 127.0.0.1 -U postgres -Fc sanata > sanata.dump          # backup
pg_restore -h 127.0.0.1 -U postgres -d sanata --clean sanata.dump  # restore
```

### 7. Prisma Client wajib digenerate sebelum build

`npm run build --workspace backend` **selalu** menjalankan `prisma generate` lebih dulu, dan
`postinstall` di workspace backend melakukan hal yang sama setelah `npm install`.

Ini bukan hiasan. Tanpa client yang tergenerate, `@prisma/client` tidak mengekspor `Prisma`
maupun tipe model, sehingga TypeScript menolak **seluruh** berkas yang menyentuh database —
gejalanya ratusan error `TS2305: Module '"@prisma/client"' has no exported member 'Prisma'`
dan `TS7006: Parameter implicitly has an 'any' type` di 16 berkas yang tersebar, padahal tak
ada satu pun baris kode yang salah. Bila melihat pola error itu, jalankan:

```bash
npm run prisma:generate --workspace backend
```

`prisma generate` hanya membaca `schema.prisma`; ia tidak menghubungi database, jadi perintah
ini tetap berhasil walau server PostgreSQL sedang mati.

### 8. Catatan perilaku PostgreSQL yang tercermin di kode

| Hal | Perilaku PostgreSQL | Konsekuensi di kode |
| --- | --- | --- |
| Perbandingan teks | case-sensitive | pencarian admin memakai `mode: "insensitive"`; email dinormalkan ke huruf kecil di validator auth, user, dan inquiry |
| Tipe teks | `text` tanpa batas panjang | batas panjang ditegakkan Zod, bukan database |
| Kolom JSON | `JSONB` | mendukung indeks & query JSON |
| Nilai JSON kosong | SQL NULL dan JSON `null` adalah dua nilai berbeda | kode memakai `Prisma.DbNull` supaya tersimpan sebagai SQL NULL |
| Enum | tipe enum native | menambah nilai enum wajib lewat migration |
| Identifier | maksimum 63 karakter | sudah diverifikasi: nama terpanjang 57 karakter (`BroadcastChannelConnection_channel_isPrimary_priority_idx`) |

---

## Deployment (PM2 + Nginx)

Panduan ini memakai satu VPS Linux (Ubuntu 22.04/24.04) dengan **satu domain**: Nginx
menjadi reverse proxy di depan dua proses Node yang dijalankan PM2.

```
                    ┌── / ─────────────► 127.0.0.1:5001  Next.js (public + /admin)
Internet ─► Nginx ──┼── /api ──────────► 127.0.0.1:5000  Express API
           (443)    ├── /uploads ──────► 127.0.0.1:5000  berkas lokal (driver "local")
                    └── /health ───────► 127.0.0.1:5000  health check
```

Kenapa satu domain, bukan `api.domain.com` terpisah:

- Cookie refresh token dipasang `sameSite: "lax"` ([auth.controller.ts:15](backend/src/controllers/auth.controller.ts:15)),
  jadi origin frontend dan API harus satu site.
- `cors({ origin: env.clientUrl })` mencocokkan origin secara **persis** — satu origin
  membuat konfigurasi CORS tidak pernah jadi sumber bug.
- Rewrite `/uploads` di [next.config.ts](frontend-next/next.config.ts) tidak pernah terpakai
  karena Nginx sudah mencegatnya lebih dulu, sehingga gambar tidak melewati dua hop.

Bila Anda tetap ingin memisah API ke subdomain, gunakan subdomain di bawah domain yang sama
(`app.sanatagroup.id` + `api.sanatagroup.id`, keduanya satu registrable domain) supaya cookie `lax`
tetap terkirim, dan set `CLIENT_URL` ke origin frontend.

### 1. Menyiapkan server

```bash
sudo apt update && sudo apt install -y nginx postgresql redis-server git curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

Buat user non-root khusus aplikasi (jangan menjalankan PM2 sebagai root):

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/sanata && sudo chown -R deploy:deploy /var/www/sanata
```

Siapkan database — langkah lengkap ada di **Tutorial PostgreSQL** di atas:

```bash
sudo -u postgres psql -c "CREATE USER sanata WITH PASSWORD 'ganti-password-kuat'"
sudo -u postgres psql -c "CREATE DATABASE sanata OWNER sanata"
```

Buka firewall bila `ufw` aktif — port 5000/5001 **tidak** perlu dibuka karena hanya diakses
Nginx dari localhost:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'    # 80 + 443
sudo ufw enable
```

### 2. Ambil kode dan build

```bash
sudo -iu deploy
git clone <repo-url> /var/www/sanata && cd /var/www/sanata
npm install                 # memasang kedua workspace + prisma generate via postinstall
```

Isi `backend/.env` untuk produksi:

```env
DATABASE_URL="postgresql://sanata:ganti-password-kuat@localhost:5432/sanata?schema=public"
PORT=5000
NODE_ENV=production
CLIENT_URL="https://sanatagroup.id"          # wajib origin publik, bukan localhost
JWT_ACCESS_SECRET="<openssl rand -base64 48>"
JWT_REFRESH_SECRET="<openssl rand -base64 48>"
UPLOAD_DIR="uploads"
REDIS_URL="redis://127.0.0.1:6379"
```

`NODE_ENV=production` juga yang membuat cookie refresh token dikirim dengan flag `secure`,
jadi HTTPS wajib aktif sebelum login dicoba.

Isi `frontend-next/.env.production` (dibaca saat build **dan** saat runtime):

```env
NEXT_PUBLIC_API_URL="https://sanatagroup.id/api"
```

`NEXT_PUBLIC_*` di-inline ke bundle saat `next build`, jadi setiap kali nilai ini berubah
frontend harus di-build ulang — bukan sekadar restart. Karena itu kedua nilai di atas
langsung ditulis dengan `https://` walau sertifikat baru dipasang di langkah 5: situs memang
belum bisa dipakai sampai TLS aktif, tapi Anda tidak perlu build dua kali.

`next build` bisa memakai >1 GB RAM. Pada VPS 1–2 GB, siapkan swap dulu supaya build tidak
dibunuh OOM killer:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Terapkan skema, seed sekali, lalu build keduanya:

```bash
(cd backend && npx prisma migrate deploy)   # bukan `npm run prisma:migrate`
npm run prisma:seed                          # cukup sekali di instalasi baru
npm run build:backend
npm run build:web
```

> Script `npm run prisma:migrate` memanggil `prisma migrate deploy` (lihat
> `backend/package.json`), jadi **boleh** dipakai di produksi: ia hanya menerapkan
> migration yang sudah ada dan tidak pernah mengubah schema atau mereset database.
> Yang **tidak boleh** dipakai di produksi adalah `prisma migrate dev` — perintah itu
> bisa membuat file migration baru. `prisma migrate deploy` juga tidak menerima
> opsi `--name` (itu hanya untuk `migrate dev`).

Setelah deploy pertama, segera ganti password akun seed (`admin@sanatagroup.id` /
`admin123`) lewat panel admin atau hapus akun editor demo bila tidak dipakai.

### 3. Menjalankan dengan PM2

#### 3.1 Instalasi PM2

Ada dua cara instalasi PM2:

**Cara 1 — Global (direkomendasikan untuk server):**
```bash
sudo npm install -g pm2
```

**Cara 2 — Local project (alternatif):**
```bash
npm install --save-dev pm2
```

Untuk production, global install lebih umum karena:
- PM2 tersedia di seluruh sistem tanpa perlu `npx`
- Script startup systemd lebih bersih
- Bisa mengelola banyak aplikasi dari satu install

**Upgrade PM2:**
```bash
sudo npm install -g pm2@latest
pm2 update        # perbarui binary in-memory setelah upgrade
```

**Verifikasi versi:**
```bash
pm2 --version     # cek versi PM2
pm2 list          # cek proses yang berjalan
```

#### 3.2 Ecosystem File

Buat `ecosystem.config.js` di root proyek (file ini tidak ikut di repo karena berisi
detail spesifik server). Lokasi yang direkomendasikan: `/var/www/sanata/ecosystem.config.js`

##### Konfigurasi Lengkap — Mode Fork (default, untuk API dan Next.js single instance)

```js
module.exports = {
  apps: [
    {
      name: "sanata-api",
      cwd: "/var/www/sanata/backend",
      script: "dist/index.js",
      instances: 1,
      exec_mode: "fork",
      env: { NODE_ENV: "production" },
      max_memory_restart: "512M",
      error_file: "/var/log/sanata/api.error.log",
      out_file: "/var/log/sanata/api.out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
      // Opsi tambahan untuk stabilitas
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: "10s",
      restart_delay: 4000,
    },
    {
      name: "sanata-web",
      cwd: "/var/www/sanata/frontend-next",
      script: "/var/www/sanata/node_modules/next/dist/bin/next",
      args: "start -p 5001",
      instances: 1,
      exec_mode: "fork",
      env: { NODE_ENV: "production" },
      max_memory_restart: "1G",
      error_file: "/var/log/sanata/web.error.log",
      out_file: "/var/log/sanata/web.out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: "10s",
      restart_delay: 4000,
    },
  ],
};
```

##### Konfigurasi — Mode Cluster (hanya untuk API, setelah Redis rate limiter aktif)

> ⚠️ **Peringatan**: Mode cluster belum aktif secara default karena `express-rate-limit`
> menyimpan penghitung di memori proses. Dengan cluster, setiap worker punya kuota
> terpisah — sebuah klien bisa mendapat 300 request × N workers request. Aktifkan
> cluster hanya SETELAH rate limiter dikonfigurasi dengan Redis store.

```js
module.exports = {
  apps: [
    {
      name: "sanata-api",
      cwd: "/var/www/sanata/backend",
      script: "dist/index.js",
      instances: "max",            // atau angka spesifik: 2, 4, dll.
      exec_mode: "cluster",
      env_production: {
        NODE_ENV: "production",
      },
      max_memory_restart: "512M",
      error_file: "/var/log/sanata/api.error.log",
      out_file: "/var/log/sanata/api.out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
    },
    // Next.js TIDAK bisa di-cluster via PM2 — gunakan `next start` (satu proses).
    // Untuk scaling Next.js gunakan container/orchestrator lain.
    {
      name: "sanata-web",
      cwd: "/var/www/sanata/frontend-next",
      script: "/var/www/sanata/node_modules/next/dist/bin/next",
      args: "start -p 5001",
      instances: 1,
      exec_mode: "fork",
      env: { NODE_ENV: "production" },
      max_memory_restart: "1G",
      error_file: "/var/log/sanata/web.error.log",
      out_file: "/var/log/sanata/web.out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
    },
  ],
};
```

##### Konfigurasi — Environment Berbeda (staging vs production)

```js
module.exports = {
  apps: [
    {
      name: "sanata-api",
      cwd: "/var/www/sanata/backend",
      script: "dist/index.js",
      instances: 1,
      exec_mode: "fork",
      env: { NODE_ENV: "development" },
      env_staging: { NODE_ENV: "staging" },
      env_production: { NODE_ENV: "production" },
      max_memory_restart: "512M",
      error_file: "/var/log/sanata/api.error.log",
      out_file: "/var/log/sanata/api.out.log",
      time: true,
    },
  ],
};

// Jalankan dengan env tertentu:
pm2 start ecosystem.config.js --env production
pm2 restart sanata-api --env staging
```

##### Konfigurasi — Dengan Variable Environment Ekstra

```js
module.exports = {
  apps: [
    {
      name: "sanata-api",
      cwd: "/var/www/sanata/backend",
      script: "dist/index.js",
      env: {
        NODE_ENV: "production",
        // Variable tambahan yang tidak ada di .env
        // (berguna untuk override sementara tanpa ubah .env)
        PORT: "5000",
      },
      // Atau gunakan env_file untuk load dari berkas
      env_production: {
        NODE_ENV: "production",
      },
    },
  ],
};
```

> ⚠️ **Catatan**: `.env` di-load otomatis oleh `import "dotenv/config"` di backend.
> Konfigurasi `env` di PM2 **ditambahkan** ke environment yang sudah ada, bukan
> menimpanya. Variable di PM2 lebih diutamakan. Pastikan `cwd` menunjuk ke direktori
> tempat `.env` berada, karena dotenv membaca dari `process.cwd()`.

#### 3.3 Perintah PM2 Lengkap

##### Manajemen Proses

```bash
# Menjalankan
pm2 start ecosystem.config.js              # start semua app
pm2 start ecosystem.config.js --only sanata-api   # start satu app saja
pm2 start ecosystem.config.js --env production   # dengan env production
pm2 start dist/index.js --name api         # start satu file langsung

# Me-restart
pm2 restart sanata-api                     # restart (downtime singkat)
pm2 restart sanata-web --update-env        # restart + reload env vars
pm2 reload sanata-api                      # reload (sama dengan restart di mode fork)
pm2 gracefulReload sanata-api              # kirim SIGINT dulu, tunggu graceful shutdown

# Menghentikan
pm2 stop sanata-api                        # berhenti (bisa di-start ulang)
pm2 stop all                              # berhenti semua
pm2 delete sanata-api                      # hapus dari PM2 process list
pm2 delete all                            # hapus semua dari list

# Reload tanpa downtime (zero-downtime, perlu cluster mode)
pm2 reload sanata-api
pm2 gracefulReload sanata-api             # tunggu proses lama selesai dulu

# Periksa status
pm2 status                                 # daftar semua proses
pm2 jlist                                  # JSON
pm2 prettylist                             # tabel rata
pm2 describe sanata-api                    # detail satu proses
pm2 info sanata-api                        # info lebih lengkap
```

##### Monitoring & Observability

```bash
# Log real-time
pm2 logs                           # log semua app
pm2 logs sanata-api                # log satu app
pm2 logs sanata-api --err          # stderr saja
pm2 logs sanata-api --out          # stdout saja
pm2 logs sanata-api --lines 200    # jumlah baris
pm2 logs sanata-api --nostream     # tampilkan lalu exit (untuk scripting)
pm2 logs sanata-api --timestamp    # dengan timestamp

# Monitoring real-time (dashboard terminal interaktif)
pm2 monit                          # monitor CPU/RAM semua proses
pm2 monit sanata-api               # monitor satu proses

# Metrik (PM2 Plus / observability)
pm2 plus                           # buka PM2 Plus dashboard (butuh login)
pm2 link <secret-key>              # hubungkan ke PM2 Plus untuk monitoring cloud

# Metrics real-time via terminal
pm2 describe sanata-api | grep -E "(status|restart|memory|cpu|uptime)")
```

##### Log Management

```bash
# Rotasi log otomatis (sudah di-setup di langkah sebelumnya)
pm2 install pm2-logrotate

# Konfigurasi rotasi
pm2 set pm2-logrotate:max_size 10M         # ukuran maksimal per file
pm2 set pm2-logrotate:retain 14            # simpan 14 file terakhir
pm2 set pm2-logrotate:compress true        # compress file lama
pm2 set pm2-logrotate:rotate_interval "0 2 * * *"  # rotate jam 2 pagi
pm2 set pm2-logrotate:date_format "YYYY-MM-DD"
pm2 set pm2-logrotate:worker_interval 10000    # cek setiap 10 detik
pm2 set pm2-logrotate:max_logs 30              # total file log maksimal

# Verifikasi konfigurasi rotasi
pm2 conf                                 # tampilkan semua konfigurasi PM2

# Flush/bersihkan log manual
pm2 flush sanata-api                     # kosongkan log satu app
pm2 flush all                            # kosongkan semua log

# Rename file log
pm2 restart sanata-api --log /var/log/sanata/api-new.log --log-date-format "YYYY-MM-DD"
```

##### Process Metadata

```bash
# Kelola metadata proses
pm2 rename sanata-api sanata-api-v2     # rename proses
pm2 restart sanata-api --update-env     # reload env tanpa restart
pm2 reset sanata-api                    # reset uptime & restart count

# Dump/restore process list
pm2 save                                # simpan process list ke ~/.pm2/dump.pm2
pm2 resurrect                            # restore proses dari dump (setelah reboot)
pm2 startOrReload ecosystem.config.js   # start kalau belum jalan, reload kalau sudah
pm2 startOrStop ecosystem.config.js    # start kalau belum jalan, stop kalau sudah
```

##### Startup & Autostart

```bash
# Generate script startup untuk init system tertentu
pm2 startup                              # deteksi init system otomatis
pm2 startup systemd                      # secara eksplisit
pm2 startup ubuntu                       # untuk Ubuntu/Debian
pm2 startup centos                       # untuk CentOS/RHEL
pm2 startup docker                       # untuk Docker container

# Perintah output dari `pm2 startup` perlu dijalankan sebagai root:
pm2 startup systemd -u deploy --hp /home/deploy

# Disable startup
pm2 unstartup systemd                    # hapus service autostart

# Contoh output `pm2 startup systemd -u deploy --hp /home/deploy`:
# [PM2] Generating system init script in /etc/systemd/system/pm2-deploy.service
# [PM2] Installing system startup script...
# >>> YOU MUST EXECUTE THE FOLLOWING COMMAND AS ROOT <<<
# systemctl daemon-reload
# systemctl enable pm2-deploy
# systemctl start pm2-deploy
#
# Jalankan perintah systemctl di atas sebagai root.
```

##### Advanced

```bash
# Inspect environment variable saat proses jalan
pm2 env 12345                            # Tampilkan semua env var proses dengan PID 12345
pm2 show sanata-api                      # Tampilkan semua info proses

# Fork mode - start script shell/kustom
pm2 start --name "sanata-scheduler" bash --cwd /var/www/sanata "while true; do node scheduler.js; sleep 60; done"
pm2 start --name "sanata-cron" bash -- "node cron.js 2>&1 | tee /var/log/sanata/cron.log"

# Scaling (hanya cluster mode)
pm2 scale sanata-api +3                 # tambah 3 instance
pm2 scale sanata-api 2                   # set ke 2 instance
pm2 scale sanata-api max                 # scale ke max CPU

# Interact (interactive mode)
pm2 interact <secret-key>                # hubungkan ke PM2 Plus interaktif
```

#### 3.4 Startup Script Lengkap

```bash
# 1. Buat direktori log
sudo mkdir -p /var/log/sanata
sudo chown deploy:deploy /var/log/sanata

# 2. Jalankan aplikasi
pm2 start ecosystem.config.js

# 3. Verifikasi semua proses berjalan
pm2 status
# ┌──────┬──────────────┬──────────┬──────┬───────────┬──────────────┬──────────┐
# │ Name │ Mode        │ status   │ ↺    │ cpu      │ memory       │ uptime  │
# ├──────┼──────────────┼──────────┼──────┼───────────┼──────────────┼──────────┤
# │ api  │ fork         │ online   │ 0    │ 0%       │ 120 MB       │ 3m      │
# │ web  │ fork         │ online   │ 0    │ 0.2%     │ 350 MB       │ 3m      │
# └──────┴──────────────┴──────────┴──────┴───────────┴──────────────┴──────────┘

# 4. Cek log tidak ada error
pm2 logs sanata-api --lines 50
pm2 logs sanata-web --lines 50

# 5. Simpan process list
pm2 save

# 6. Setup autostart systemd
pm2 startup systemd -u deploy --hp /home/deploy
# Salin dan jalankan perintah yang dicetak sebagai root:
# sudo env PATH=$PATH:/usr/bin /usr/lib/node_modules/pm2/bin/pm2 startup systemd
# -u deploy --hp /home/deploy --post-discard -l /var/log/sanata/.pm2-nice-lock

# 7. Verifikasi autostart (opsional: reboot server)
sudo systemctl status pm2-deploy
```

#### 3.5 Healthcheck & Watchdog

PM2 bisa secara otomatis me-restart proses yang crash. Konfigurasi watchdog:

```js
// di ecosystem.config.js
{
  name: "sanata-api",
  script: "dist/index.js",
  cwd: "/var/www/sanata/backend",
  // Restart jika memory melebihi batas
  max_memory_restart: "512M",
  // Minimum waktu proses harus hidup sebelum dianggap stabil
  min_uptime: "10s",
  // Maksimum restart dalam rentang waktu sebelum PM2 berhenti mencoba
  max_restarts: 10,
  // Jeda antar restart
  restart_delay: 4000,
  // Arahkan proses ke crash dump
  dump_delay: 1000,
  // Ignore sinyal tertentu
  ignore_signals: false,
  // Graceful shutdown timeout (ms)
  kill_timeout: 5000,
  // Sinyal yang dikirim untuk graceful shutdown
  signal: "SIGTERM",
  // Autorestart on crash
  autorestart: true,
  // Watch file changes (DEV ONLY - jangan di production)
  watch: false,
}
```

#### 3.6 Troubleshooting PM2

| Gejala | Perintah Diagnosis | Perbaikan |
|--------|-------------------|----------|
| Proses `errored` | `pm2 logs sanata-api --lines 100` | Periksa error log |
| `online` tapi port tidak listen | `pm2 describe sanata-api` cek `env` dan `cwd` | Pastikan `PORT=5000` di `.env` |
| Memory naik terus | `pm2 monit` atau `pm2 report` | Memory leak — proses `restart` atau upgrade memory |
| Restart loop | `pm2 logs` cek restart delay | Cek konfigurasi `min_uptime` dan `max_restarts` |
| CPU 100% terus | `pm2 top` atau `htop` | Proses stuck — `pm2 restart` |
| `ECONNREFUSED` | `pm2 describe` cek port | Port bentrok — ubah PORT di `.env` |
| PM2 mati setelah reboot | `pm2 status` setelah reboot | `pm2 startup` belum dijalankan |
| Env var tidak terbaca | `pm2 env <pid>` | Pastikan `cwd` benar, cek `.env` ada |
| Log terlalu besar | `pm2 conf` | Pasang `pm2-logrotate` + `pm2 flush` |

**Dump diagnostik lengkap:**
```bash
pm2 report           # Generate laporan full system (bisa di-share ke developer)
pm2 jlist            # JSON semua proses
pm2 prettylist       # Tabel detail semua proses
```

#### 3.7 Perintah Harian — Ringkasan

```bash
# Cek status
pm2 status

# Lihat log error terbaru
pm2 logs sanata-api --err --lines 50

# Monitoring real-time
pm2 monit

# Restart satu proses (setelah deploy)
pm2 restart sanata-api

# Reload (setelah ubah .env)
pm2 reload sanata-api --update-env

# Restart semua
pm2 restart all

# Cek kesehatan
curl http://127.0.0.1:5000/health
curl http://127.0.0.1:5001

# Update deployment
cd /var/www/sanata && git pull && npm install
(cd backend && npx prisma migrate deploy)
npm run build:backend && npm run build:web
pm2 reload sanata-api && pm2 reload sanata-web

# Full restart (kalau reload gagal)
pm2 restart all
```

### 4. Konfigurasi Nginx

Pasang konfigurasi **HTTP dulu**, tanpa blok TLS. Sertifikat belum ada di titik ini, dan
`ssl_certificate` yang menunjuk berkas tak ada membuat `nginx -t` gagal total
(`[emerg] cannot load certificate ... BIO_new_file() failed`) sehingga Nginx tidak mau
reload dan certbot pun tak bisa jalan. Certbot yang akan menambahkan blok TLS di langkah 5.

Pertama, buat berkas header proxy bersama di `/etc/nginx/snippets/sanata-proxy.conf`:

```nginx
proxy_http_version 1.1;
proxy_set_header Host              $host;
proxy_set_header X-Real-IP         $remote_addr;
proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header Connection        "";
```

Berkas terpisah ini bukan sekadar kerapian — **wajib**. Di Nginx, `proxy_set_header` adalah
direktif array: begitu sebuah `location` mendeklarasikan satu `proxy_set_header`, seluruh
`proxy_set_header` yang diwarisi dari level `server` **dibuang**, tidak digabung. Meletakkan
header di level `server` lalu menambah satu header di dalam `location /api/` membuat
`X-Forwarded-For` hilang persis di jalur yang paling membutuhkannya. Akibatnya di aplikasi
ini fatal: `app.set("trust proxy", 1)` ([app.ts:18](backend/src/app.ts:18)) jatuh ke IP soket,
semua pengunjung terlihat sebagai `127.0.0.1`, dan `globalApiLimiter` (300 request / 15 menit,
[rateLimiters.ts:3](backend/src/middleware/rateLimiters.ts:3)) memblokir seluruh situs dalam
hitungan menit. Karena itu snippet di atas di-`include` di **setiap** `location`.

`Connection ""` diperlukan agar `keepalive` pada blok `upstream` benar-benar berfungsi
(HTTP/1.1 ke upstream tanpa header `Connection: close`).

Lalu `/etc/nginx/sites-available/sanata.conf`:

```nginx
upstream sanata_api { server 127.0.0.1:5000; keepalive 32; }
upstream sanata_web { server 127.0.0.1:5001; keepalive 32; }

server {
    listen 80;
    listen [::]:80;
    server_name sanatagroup.id www.sanatagroup.id;

    # Unggahan dibatasi 5 MB di multer; beri ruang untuk overhead multipart.
    client_max_body_size 10m;

    gzip on;
    gzip_proxied any;
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;

    # Swagger UI. Blok lebih spesifik daripada /api/ sehingga dipilih lebih dulu.
    # Hapus blok ini bila dokumentasi API memang boleh publik.
    location /api/docs {
        allow 203.0.113.10;          # ganti dengan IP kantor Anda
        deny all;
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_api;
    }

    location /api/ {
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_api;
        proxy_read_timeout 120s;
    }

    location = /health {
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_api;
        access_log off;
    }

    # Berkas unggahan (STORAGE_DRIVER="local"). Pada driver "s3" blok ini
    # tidak terpakai karena berkas dilayani dari CDN.
    location /uploads/ {
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_api;
        # express.static mengirim "public, max-age=0"; buang dulu, jangan
        # ditumpuk — dua header Cache-Control membingungkan cache perantara.
        proxy_hide_header Cache-Control;
        add_header Cache-Control "public, max-age=604800";
    }

    # Aset build Next.js sudah dikirim dengan "public, max-age=31536000,
    # immutable" oleh Next sendiri, jadi cukup diteruskan apa adanya.
    location /_next/static/ {
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_web;
    }

    location / {
        include /etc/nginx/snippets/sanata-proxy.conf;
        proxy_pass http://sanata_web;
    }
}
```

Aktifkan dan uji:

```bash
sudo ln -s /etc/nginx/sites-available/sanata.conf /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

Catatan pemilihan `location`:

- `= /health` memakai pencocokan **persis**. Dengan prefix biasa (`/health`), path seperti
  `/healthcheck` ikut tertangkap.
- `/api/docs`, `/api/`, `/uploads/`, dan `/_next/static/` adalah prefix yang lebih panjang
  daripada `/`, jadi Nginx memilihnya lebih dulu tanpa peduli urutan penulisan. `/` hanya
  menangkap sisanya (halaman publik dan `/admin`).
- Tidak ada `proxy_set_header Upgrade`/`Connection "upgrade"` karena `next start` di produksi
  tidak memakai WebSocket (itu hanya perlu untuk HMR saat `next dev`). Memasang
  `Connection: upgrade` tanpa `map $http_upgrade` justru merusak keepalive ke upstream.

Sampai di sini yang bisa diuji baru jalur proxy-nya, bukan situsnya:

```bash
curl http://sanatagroup.id/health     # {"success":true,...} — Nginx → Express jalan
```

Halaman publik **belum** akan tampil benar. Server Component mengambil data lewat
`NEXT_PUBLIC_API_URL` yang sudah diisi `https://` ([api.ts:1](frontend-next/src/lib/api.ts:1)),
sedangkan TLS baru aktif di langkah berikutnya — jadi fetch SSR masih gagal. Login juga
belum bertahan karena cookie refresh dipasang `secure` saat `NODE_ENV=production`. Keduanya
beres setelah langkah 5, tanpa perlu build ulang.

### 5. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d sanatagroup.id -d www.sanatagroup.id
```

Certbot menyunting `sanata.conf` di tempat: menambahkan blok `listen 443 ssl`, path
sertifikat, dan blok redirect 80 → 443. Semua `location` beserta `include` snippet-nya ikut
terbawa ke blok HTTPS. Timer perpanjangan otomatis dipasang sekaligus:

```bash
sudo certbot renew --dry-run
```

Opsional, aktifkan HTTP/2 setelah certbot selesai. Sintaksnya berbeda antar versi — cek
dengan `nginx -v`:

```nginx
# nginx >= 1.25.1 (Ubuntu 24.04+): direktif terpisah
http2 on;

# nginx < 1.25.1 (Ubuntu 22.04): parameter pada listen
# listen 443 ssl http2;
```

Jalankan `sudo nginx -t && sudo systemctl reload nginx` setelah menyunting.

### 6. Verifikasi

```bash
curl -I https://sanatagroup.id                 # 200, halaman publik dari Next.js
curl  https://sanatagroup.id/health            # {"success":true,"data":{"status":"ok",...}}
curl -I https://sanatagroup.id/api/products    # 200 dari Express
pm2 status                                # kedua proses "online", restart 0
```

Pastikan juga IP klien benar-benar sampai ke Express — ini yang paling sering diam-diam
salah. Jalankan dari **dua mesin berbeda** (mis. server dan laptop Anda):

```bash
curl -sI https://sanatagroup.id/api/products | grep -i ratelimit-remaining
```

Nilai `RateLimit-Remaining` harus turun **terpisah** untuk tiap mesin. Bila dua mesin
berbagi hitungan yang sama, `X-Forwarded-For` tidak sampai dan seluruh pengunjung memakai
satu kuota — periksa `include` snippet proxy di setiap `location`.

Lalu login ke `https://sanatagroup.id/admin` dan pastikan sesi bertahan setelah refresh — bila
gagal, penyebab tersering adalah `CLIENT_URL` masih `localhost` atau `NODE_ENV` belum
`production` (cookie tidak dikirim `secure` di belakang HTTPS).

Bila di depan Nginx masih ada proksi lain (Cloudflare, load balancer), `X-Forwarded-For`
berisi lebih dari satu entri sedangkan `app.set("trust proxy", 1)` hanya memercayai satu
hop, sehingga IP yang terbaca adalah IP proksi perantara. Naikkan angka `trust proxy` sesuai
jumlah hop di [app.ts:18](backend/src/app.ts:18) bila memakai topologi itu.

### 7. Update rilis berikutnya

```bash
cd /var/www/sanata
git pull
npm install
(cd backend && npx prisma migrate deploy)
npm run build:backend && npm run build:web
pm2 reload sanata-api && pm2 reload sanata-web
```

Jalankan `npm run build:web` **sebelum** reload: `next start` menyajikan isi `.next`, jadi
reload tanpa build ulang hanya menghidupkan kembali versi lama.

### 8. Masalah yang sering muncul

| Gejala | Penyebab | Perbaikan |
| --- | --- | --- |
| `502 Bad Gateway` di semua path | proses PM2 mati atau port salah | `pm2 status`, `pm2 logs`, cocokkan `PORT` di `.env` dengan `upstream` |
| Halaman tampil, semua panggilan API gagal CORS | `CLIENT_URL` tidak sama persis dengan origin publik (beda `www`/skema) | samakan nilainya, lalu `pm2 restart sanata-api --update-env` |
| Login berhasil tapi sesi hilang saat refresh | `NODE_ENV` bukan `production` atau situs diakses via HTTP | aktifkan HTTPS dan set `NODE_ENV=production` |
| Frontend masih menembak `localhost:5000` | `NEXT_PUBLIC_API_URL` diubah tanpa build ulang | `npm run build:web`, lalu reload PM2 |
| `413 Request Entity Too Large` saat unggah | `client_max_body_size` default 1 MB | naikkan seperti contoh di atas |
| Rate limit memblokir seluruh pengunjung | sebuah `location` mendeklarasikan `proxy_set_header` sendiri sehingga membuang header warisan; `X-Forwarded-For` hilang | `include /etc/nginx/snippets/sanata-proxy.conf;` di **setiap** `location`, jangan andalkan pewarisan |
| Error TypeScript massal saat build | Prisma Client belum di-generate | `npm run prisma:generate --workspace backend` |
| `nginx -t` gagal: `cannot load certificate` | blok TLS dipasang sebelum certbot membuat sertifikat | pasang konfigurasi HTTP dulu (langkah 4), baru jalankan certbot |
| `next build` mati sendiri / `Killed` | kehabisan RAM di VPS kecil | aktifkan swap seperti di langkah 2 |
| Unggahan tersimpan tapi gambar 404 | `cwd` PM2 salah, `UPLOAD_DIR` teresolusi ke folder lain | pastikan `cwd: "/var/www/sanata/backend"` di ecosystem, lalu `pm2 restart sanata-api` |
| Backend gagal start: `Missing required env var` | `.env` tidak terbaca karena `cwd` proses bukan `backend/` | perbaiki `cwd` di ecosystem file |
| `/var/log` penuh | rotasi log belum dipasang | `pm2 install pm2-logrotate` (langkah 3) |

## Features (current)

**Public site — `frontend-next`** (Next.js, active rewrite)
- Enterprise homepage: fullscreen animated hero, stats counters, services preview, featured
  projects (live from the API), why-choose-us, process timeline, certificates/partner strip,
  testimonials, latest articles (live from the API), contact CTA with embedded map.
- **Widget WhatsApp** — a floating panel rather than a bare `wa.me` link. Opening it shows a
  greeting, quick-reply chips, a message draft box, and the list of teams that can be contacted;
  picking a team opens WhatsApp with the draft already filled in.
  - **Leads stop leaking.** Every other channel in this app records a prospect; the old link
    recorded nothing, so a visitor who tapped it and never sent the message left no trace. The
    panel's "tinggalkan pesan" form posts through the **same Server Action as the contact page**,
    so the lead lands in Admin → Pesan Masuk with `preferredChannel: WHATSAPP` and syncs to
    broadcast contacts when consent is given — one entry path, one set of validation and rate
    limits, nothing to keep in step separately.
  - **Page context travels with the message.** The prefilled text appends the page title and URL,
    so the team can see what the visitor was looking at instead of guessing.
  - **Multiple agents.** Teams come from the `whatsapp_agents` collection (name, role, note,
    photo, own number, own hours). With the collection empty it falls back to the single
    `contact.whatsapp` number, so existing installs keep working untouched.
  - **Honest opening hours.** Online/offline is computed in *office* time (UTC + a configurable
    offset), not the visitor's clock — otherwise someone browsing from abroad during Jakarta
    business hours would be told the team is closed. Outside hours the panel says so rather than
    implying an instant reply. Overnight shifts (close earlier than open) are handled.
  - **Asisten jawab cepat.** Typing a question and pressing Enter answers it straight from the
    **FAQ collection the admin already maintains** — no external language model. That is a
    deliberate choice, not a shortcut: every reply is a sentence the team actually wrote and
    approved, so the widget cannot invent a price, a warranty, or a delivery date. Adding a new
    answer means adding an FAQ entry, not touching code or tuning a prompt.
    - Matching is word overlap with a crude Indonesian stemmer, so "bayar" finds "pembayaran" and
      "bangun" finds "pembangunan". Words in an entry's *question* count double against words in
      its answer, since the question defines the topic. Below a confidence threshold the assistant
      says it does not know and hands over to WhatsApp — a predictable miss beats a confident
      wrong answer.
    - The same matcher suggests which team to contact, using per-agent keywords from the CMS. With
      no clear winner it stays quiet rather than routing to the wrong desk.
    - Verified against the seeded FAQ: 12/12 cases, including "resep rendang padang" correctly
      answered with "I don't know".
  - Escape closes the panel, focus moves in on open and returns to the trigger on close,
    navigation closes it, and the pulse indicator respects `prefers-reduced-motion`. Focus is only
    returned once the panel has actually been opened — without that guard the effect fired on
    mount and every page load stole focus to the floating button.
- **Model 3D — Exploded Floor View** (`#exploded-view`): an interactive three.js section that pulls
  a building apart floor by floor. One slider controls the separation, floors can be picked either
  by clicking the model or from the list beside it, and the selected floor shows its own
  description, plan image, and link.
  - Every floor is a CMS entry with **real dimensions in metres** (height, width, depth) plus a
    colour. The model derives its own scale from the data — from the total height *and* the widest
    footprint — so a single-storey house and a twenty-storey tower both stay framed without any
    hard-coded numbers. Floor order uses the collection's existing reorder buttons.
  - The canvas is `aria-hidden`; every control is an ordinary HTML element beside it (slider,
    floor buttons, rotate toggle), so keyboard and screen-reader users get the same path rather
    than a second-class one.
  - `prefers-reduced-motion` disables auto-rotation and the toggle says so instead of looking
    broken. The slider and floor selection keep working — they are user-initiated, not ambient
    motion. The preference is read with `useSyncExternalStore`, so there is no state-in-effect and
    no hydration mismatch.
  - Without WebGL the component falls back to a stacked diagram that keeps the floors' relative
    widths and heights, so the actual information still lands. Support is probed once and cached.
  - Rendering is gated by `IntersectionObserver` + `visibilitychange`, one static frame is always
    drawn, and every geometry/material/renderer is disposed on unmount — matching the hero canvas.
  - **Garis Waktu 4D** — a second mode on the same model that adds the time dimension, so "4D"
    describes something the page actually does rather than a label. Each floor carries a start
    week and a duration; dragging the week slider (or pressing play) grows the floors from their
    base as their scheduled window passes, and the readout shows overall progress plus which floor
    is currently being worked on — or the next one due, so a week that lands exactly on a handover
    does not read as "nothing in progress" while 90% of the building already stands.
    - Progress is weighted by **volume**, not floor count: a big floor is more work than a small
      one. Project length is derived from the floor data, so adding a floor in the admin extends
      the timeline by itself.
    - Growth is applied as a Y-scale on the existing meshes, not new geometry, so scrubbing the
      timeline rebuilds nothing. Play is suppressed under `prefers-reduced-motion`; the slider
      still works because scrubbing is user-initiated.
- Hero scene carousel: slides come from the CMS, with prev/next controls, autoplay that pauses on
  hover and on keyboard focus, `aria-current` thumbnails, and autoplay suppressed under
  `prefers-reduced-motion` — matching what the 3D canvas already did. The live region only
  announces while autoplay is stopped, so an unattended slideshow does not talk over a screen
  reader.
- Design system: Plus Jakarta Sans / Inter / Manrope, forest-green + gold enterprise palette,
  Framer Motion scroll reveals and counters, fully responsive.
- Server-rendered data fetching straight from the Express API (SEO-friendly, revalidated).
- Full site now live: About (story/values/timeline/leadership/certifications), Services
  (filterable listing + detail page with advantages/timeline/FAQ), Projects/Portfolio
  (filterable listing + case-study detail with related projects), Journal (filterable listing
  + article detail with reading time, share links, related posts), Contact (working inquiry
  form via a Server Action, persisted to the database), Clients, Career, Gallery, Testimonials,
  FAQ (native accordion), Privacy, Terms. Any URL not yet implemented falls back to a branded
  404.

**Admin panel — `frontend-next` (`/admin`)**
- BFF auth: Next.js server owns its own httpOnly cookies (`admin_access`/`admin_refresh`),
  `src/proxy.ts` gates every `/admin/*` route and proactively refreshes via the Express API;
  every Server Component/Action also re-checks the session (`requireAdminRole`) so auth
  doesn't depend on the proxy alone.
- Role-based access: `ADMIN`, `EDITOR`, `USER`.
- 2FA (TOTP): setup/enable/disable from Admin → Keamanan, QR + 6-digit confirm; login enforces
  the code once enabled.
- Dashboard with stat cards, content-status pie chart, top-content bar chart (Recharts).
- CRUD for Content, Products, Categories via Server Actions (`useActionState`/`useFormStatus`),
  search + status filters, pagination.
- Users: role change + active toggle, self-delete protected.
- Inquiries: full lead workflow (Baru → Dihubungi → Selesai) with status tabs showing live
  counts, search, pagination, and one-click mail/WhatsApp links straight to the sender.
- Broadcast Center: multi-channel campaign hub di `/admin/broadcasts` untuk Email, Telegram,
  WhatsApp open source gateway, WhatsApp Official, Instagram, dan Facebook; lengkap dengan
  multi-account sender pool, tes koneksi, draft campaign, auto-route campaign, pengiriman
  broadcast, dan delivery summary.
- **Pustaka Media** — `/admin/media`: seluruh berkas yang pernah diunggah bisa dicari (nama
  berkas, filter gambar/berkas lain), disalin URL-nya satu klik, dan dihapus. Ringkasan jumlah
  berkas serta total ukuran penyimpanan ada di kepala halaman. Sebelumnya unggahan hanya bisa
  dibuat, tidak pernah bisa ditelusuri kembali (`GET /api/media` baru ditambahkan).
- **Buat pengguna dari panel** — pendaftaran publik selalu menghasilkan role `USER`, sehingga
  akun `ADMIN`/`EDITOR` dulu hanya bisa lahir dari seeder. Kini ada `POST /api/users` beserta
  formulirnya di `/admin/users` (nama, email, password awal, role, status aktif), lengkap dengan
  penolakan email ganda.
- **Command palette** (`Ctrl`/`Cmd` + `K`) di header: cari dan lompat ke menu mana pun tanpa
  menggulir sidebar. Daftar entrinya mengikuti hak akses, jadi menu khusus ADMIN tidak muncul
  untuk EDITOR.
- **Lencana pesan masuk** di sidebar menampilkan jumlah inquiry berstatus baru.
- Broadcast: kontak kini bisa **ditambah manual** (klien lama di luar form publik) dan
  dinonaktifkan, serta campaign bisa **dihapus** — sebelumnya kontak hanya bisa masuk lewat form
  kontak publik dan campaign tidak pernah bisa dibersihkan.
- Audit Log: entity filter tabs and pagination — every mutation across
  Content/Product/Category/User/PriceItem/AHSP/RAB/SiteContent/Inquiry is recorded here.
- **Design system panel admin** — `src/components/admin/ui.tsx`: `PageHeader`, `Panel`, `Badge`,
  `EmptyState`, primitif tabel (`TableWrap`/`Th`/`Td`/`Tr`), `ListRow`, serta helper kelas
  `btn()`, `inputClass`, `selectClass`, `textareaClass`.

  Halaman admin awalnya ditulis bertema terang lalu dipaksa gelap oleh selektor `!important` di
  `globals.css` (`.admin-theme [class*="bg-white"]`, `[class*="text-primary-"]`, …). Pendekatan
  itu rapuh: `[class*="bg-white"]` juga mengenai `bg-white/[0.04]`, dan penimpaan `text-primary-*`
  meratakan seluruh hierarki teks jadi satu warna. Primitif baru menulis warna gelapnya sendiri.
  Dashboard, Pengguna, dan Pustaka Media sudah memakainya (dashboard terverifikasi nol simpul
  bertema terang); lapisan CSS lama sengaja dipertahankan sebagai jaring pengaman untuk halaman
  yang belum dimigrasi (RAB, Quotation, AHSP, Harga Satuan, Konten Situs).
- Shared UX across every menu: skeleton loading states, an error boundary with retry, an
  in-panel 404, and a branded confirmation dialog (Esc to dismiss, focus defaults to Cancel)
  instead of native `confirm()`. Destructive actions that the backend refuses — deleting a
  category still in use, an AHSP referenced by a RAB — surface the reason inline rather than
  throwing.
- Sidebar grouped by job to do: Estimasi Biaya, Situs &amp; Konten, Prospek, Sistem.
- **Rich text editor** (TipTap) for article/page bodies — headings, lists, quotes, links, undo —
  replacing the raw HTML textarea. Output is plain HTML, styled to match the public article page.
- **Image upload** with preview for leadership photos, partner logos, and any image field:
  the file goes through a Server Action so the access token never reaches the browser, and is
  validated for type and size on both sides.

**File storage**
- Pluggable driver: local disk (the zero-config default) or S3/Cloudflare R2, selected with
  `STORAGE_DRIVER`. Uploads take one code path — multer buffers the file, the driver decides
  where it lands — so behaviour is identical either way.
- Setting `STORAGE_DRIVER=s3` with incomplete credentials fails loudly at the first upload
  rather than silently writing somewhere unexpected. R2 and other S3-compatible services work
  via `S3_ENDPOINT`.
- Deleting a media record also removes the underlying file; a storage failure there is logged
  and never blocks the delete.

**Email** (optional, all no-ops until SMTP is set)
- Internal notification to the team on every new inquiry.
- Branded auto-reply to the sender confirming receipt, quoting their message back, with contact
  details pulled live from the CMS settings so it never goes stale.
- Both are fire-and-forget — the public contact form cannot fail because of mail.

**Broadcast multi-channel**
- Data model lengkap: `BroadcastContact`, `BroadcastChannelConnection`, `BroadcastCampaign`, dan
  `BroadcastDelivery`, plus consent + preferred channel pada inquiry publik.
- Multi-account sender pool:
  - satu channel dapat memiliki banyak akun/sender
  - setiap akun punya `provider`, `accountKey`, `priority`, `weight`, `dailyLimit`, dan `hourlyLimit`
  - campaign dapat di-pin ke akun tertentu atau dibiarkan `Auto Route`
- Channel adapters siap pakai:
  - Email via SMTP backend
  - Telegram via Bot API
  - WhatsApp via gateway OpenWA (self-hosted)
  - Instagram via Meta Messaging API dan modul opensource `instagram-private-api`
  - Facebook via Messenger API
  - Threads via modul opensource `threads-api`
- Setiap pengiriman disimpan per-recipient sehingga status `SENT`, `FAILED`, dan `PARTIAL`
  bisa diaudit dari admin panel.
- Routing broadcast membagi pengiriman berdasarkan akun aktif dengan prioritas, weight, dan limit
  per akun, sehingga volume kecil/menengah bisa disebar ke beberapa sender WhatsApp.
- Seeder membuat default account untuk Email, Telegram, WhatsApp, Instagram, dan Facebook,
  plus sample campaign agar Broadcast Center langsung punya data awal.

#### WhatsApp via OpenWA (gateway self-hosted)

WhatsApp tidak lagi ditangani socket Baileys di dalam proses backend. Sekarang memakai
**OpenWA** — gateway WhatsApp opensource yang berdiri sendiri (REST API + webhook) dan
dijalankan sebagai service terpisah.

```
Pengguna/Admin  ──►  Backend Sanata  ──REST (X-API-Key)──►  OpenWA  ──►  WhatsApp
                         ▲                                       │
                         └────────────── webhook (HMAC) ───────────┘
```

**Konfigurasi environment** (`backend/.env`,template lengkap ada di `backend/.env.example`):

| Variabel | Wajib | Kegunaan |
|----------|-------|----------|
| `OPENWA_BASE_URL` | ya | Origin OpenWA **tanpa** prefix `/api`. Dev: `http://localhost:2785`. Produksi: `https://wa-gateway.sanatagroup.id` |
| `OPENWA_API_KEY` | ya | Kunci API OpenWA, dikirim sebagai header `X-API-Key`. Wajib role `operator` atau lebih tinggi |
| `OPENWA_WEBHOOK_SECRET` | ya (produksi) | Kunci HMAC-SHA256 penanda tangan delivery webhook. Minimal 16 karakter |
| `OPENWA_WEBHOOK_URL` | ya (produksi) | URL publik backend yang menerima event OpenWA. Wajib HTTPS di produksi (OpenWA menolak host internal) |
| `OPENWA_TIMEOUT_MS` | tidak | Timeout pemanggilan REST ke OpenWA (default `20000`) |

Kunci API bisa diisi lewat environment **atau** lewat menu admin `Perangkat Tertaut` →
`Kredensial API` → provider `Gateway WhatsApp` (disimpan terenkripsi AES-256-GCM di tabel
`ApiCredential`). Kalau keduanya ada, nilai dari panel admin yang dipakai. Lokasi key di sisi
OpenWA: `<folder data OpenWA>/data/.api-key`.

> **Peran API key OpenWA.** OpenWA sendiri punya tingkat akses untuk API key. Backend
> membutuhkan key dengan role **`operator`** atau lebih tinggi — key role `viewer` ditolak
> OpenWA saat membuat/menjalankan session dan saat mendaftarkan webhook. Kalau session
> gagal dibuat dengan error 403 dari gateway, periksa dulu role key-nya.
>
> **Nama session = `accountKey`.** `accountKey` koneksi WhatsApp dipakai apa adanya sebagai
> nama session di OpenWA. Karena itu nama itu **hanya boleh huruf, angka, dan tanda hubung**
> (maks. 50 karakter) — underscore tidak diterima OpenWA. Validator backend sudah menolak
> `accountKey` WhatsApp yang melanggar aturan ini, dan seeder memakai pola
> `wa-openwa-a` / `wa-openwa-b`.

> **OpenWA di WSL + backend di Windows (dev).** `localhost` dari sisi OpenWA berarti
> localhost WSL — backend Windows jadi tidak terjangkau. Pakai IP gateway WSL (= host
> Windows): `wsl.exe -d Ubuntu -- bash -lc 'ip route | grep default'` → mis.
> `172.18.112.1`, lalu `OPENWA_WEBHOOK_URL="http://172.18.112.1:5000/api/webhooks/openwa"`.
> Host itu juga harus di-whitelist di sisi OpenWA (`/var/www/OpenWA/.env`):
> `SSRF_ALLOWED_HOSTS=172.18.112.1` — tanpa itu OpenWA menolak pendaftaran webhook dengan
> *"Destination address is not allowed"*. IP bisa berubah tiap WSL restart; cek ulang
> kalau delivery webhook tiba-tiba 404.

**Route webhook** — penerima event OpenWA. Route ini **tanpa JWT**; autentikasinya murni
HMAC-SHA256, jadi aman terekspos ke internet:

| Method | Path | Auth | Keterangan |
|--------|------|------|------------|
| `POST` | `/api/webhooks/openwa` | HMAC (`X-OpenWA-Signature`) | Menerima event OpenWA (`message.received`, `session.status`, dll). Di-mount SEBELUM `express.json()` agar body mentah bisa diverifikasi |
| `GET` | `/api/webhooks/openwa/events` | JWT + role `ADMIN`/`EDITOR` | Daftar event inbound terakhir (jejak audit pesan masuk) |
| `GET` | `/gateway/health` | JWT + role `ADMIN`/`EDITOR` | Health check koneksi ke OpenWA |
| `POST` | `/gateway/sessions` | JWT + role `ADMIN`/`EDITOR` | Buat session OpenWA |
| `POST` | `/gateway/sessions/:id/start` | JWT + role `ADMIN`/`EDITOR` | Jalankan engine + keluarkan QR |
| `GET` | `/gateway/sessions/:id/qr` | JWT + role `ADMIN`/`EDITOR` | Ambil QR (PNG data URL) |
| `POST` | `/gateway/sessions/:id/pairing-code` | JWT + role `ADMIN`/`EDITOR` | Kode pairing 8 karakter |
| `POST` | `/gateway/sessions/:id/send` | JWT + role `ADMIN`/`EDITOR` | Kirim pesan teks |

Header webhook yang diproses backend:

| Header | Fungsi |
|--------|--------|
| `X-OpenWA-Signature` | `sha256=<hex>` — HMAC-SHA256 atas **body mentah**. Dicek dengan `timingSafeEqual` |
| `X-OpenWA-Idempotency-Key` | Kunci idempotensi, stabil antar retry/replay. Disimpan UNIQUE di tabel `WhatsAppInboundEvent` |
| `X-OpenWA-Delivery-Id` | Id percobaan delivery (baru tiap retry) — dipakai untuk korelasi log |
| `X-OpenWA-Retry-Count` | Nomor percobaan; `0` = pengiriman pertama |
| `X-OpenWA-Event` | Nama event, sama dengan field `event` di body |

Webhook **didaftarkan otomatis** oleh backend setiap kali sesi WhatsApp dibuat — admin tidak
perlu menyetelnya manual di dashboard OpenWA. Event yang ditangani:

- `message.received` → pesan masuk dicatat di `WhatsAppInboundEvent`,last pesan disimpan
  pada kontak broadcast yang cocok, dan admin mendapat notifikasi.
- `session.status` → status koneksi WhatsApp di database ikut diperbarui (TERHUBUNG / TERPUTUS / ERROR).
- Event lain dicatat sebagai jejak audit tanpa aksi lanjutan.

Kalau `OPENWA_WEBHOOK_URL` kosong, backend tetap jalan dan pengiriman pesan tetap bisa dipakai —
hanya event masuk yang tidak diterima.

**Verifikasi route webhook** (butuh backend yang sedang berjalan + `OPENWA_WEBHOOK_SECRET` yang
sama dengan yang dipakai backend):

```bash
cd backend
PORT=5099 OPENWA_WEBHOOK_SECRET='rahasia-uji-webhook-1234567890' npx tsx src/index.ts
# terminal lain:
VERIFY_BASE_URL=http://localhost:5099 \
OPENWA_WEBHOOK_SECRET='rahasia-uji-webhook-1234567890' \
npx tsx scripts/verify-openwa-webhook.ts
```

Skrip di atas menguji: signature benar → 200, signature salah/hilang → 401, delivery kembar →
`DUPLICATE` (idempotensi), body rusak → 400, event tercatat di `WhatsAppInboundEvent`, dan
event `session.status` memperbarui status koneksi. Data uji dibersihkan otomatis.

**QR pairing** untuk akun `WHATSAPP_OPENWA`:
- kartu **Perangkat WhatsApp** di `/admin/broadcasts` › tombol `Hubungkan WhatsApp`
- admin cukup mengisi nama perangkat; `accountKey` dipakai sebagai **nama session OpenWA**
- dialog menampilkan QR besar (PNG data URL langsung dari OpenWA), memantau status tiap 2.5
  detik, dan menampilkan instructions pairing langkah demi langkah
- alternatif tanpa kamera: **kode pairing 8 karakter** dengan memasukkan nomor WhatsApp
- akun pengirim bisa dihapus dari kartu koneksi (riwayat campaign tetap tersimpan)
- backend menyediakan endpoint session:
  - `POST /api/broadcasts/connections/whatsapp/quick-connect`
  - `GET /api/broadcasts/connections/:id/session`
  - `POST /api/broadcasts/connections/:id/session`
  - `POST /api/broadcasts/connections/:id/session/refresh`
  - `POST /api/broadcasts/connections/:id/session/pair`
  - `DELETE /api/broadcasts/connections/:id/session`
  - `DELETE /api/broadcasts/connections/:id`
- 1 akun WhatsApp = 1 `accountKey` = 1 session OpenWA. Multi-account memakai nama unik per akun
  (mis. `sanata-admin-1`, `sanata-sales-1`).


**SEO** — `/admin/seo`
- Skor on-page per konten (judul, meta deskripsi, panjang, slug, gambar sosial, subjudul, dan
  analisis kata kunci utama) dengan pesan perbaikan yang konkret, bukan sekadar angka.
- Pengaturan SEO global bisa diubah langsung dari halaman ini (grup setting `SEO`):
  `seo.site_url`, `seo.default_title`, `seo.title_template`, `seo.default_description`,
  `seo.keywords`, `seo.default_og_image`, `seo.allow_indexing`, `seo.google_site_verification`,
  `seo.bing_site_verification`, `seo.organization_type`, `seo.area_served`.
- Metadata root layout (title template, deskripsi, Open Graph, Twitter card, tag verifikasi)
  dibangun dari setelan tersebut — tidak ada lagi nilai hardcoded.
- `seo.allow_indexing=false` memblokir seluruh crawler lewat `robots.txt` sekaligus mengosongkan
  `sitemap.xml`; berguna untuk staging.
- `sitemap.xml` mencakup halaman statis, artikel jurnal, **dan** detail layanan (`/services/:slug`)
  serta proyek (`/projects/:slug`) — sebelumnya dua kelompok terakhir tidak pernah masuk sitemap.
- JSON-LD: `Article` di detail jurnal, plus organisasi di beranda lengkap dengan `contactPoint`
  WhatsApp sehingga hasil pencarian bisa menawarkan aksi chat.
- Halaman detail layanan & proyek kini punya canonical URL dan tag Open Graph bergambar.

**Konten situs (CMS)** — `/admin/site-content`
- Every repeating list on the public site (hero stats, service cards, why-choose-us, process
  steps, hero scene carousel, SANATA services, RUMAMESRA services, certifications, testimonials,
  company values, timeline, leadership, awards, FAQ, service-detail advantages/timeline/FAQ,
  career benefits & vacancies, client sectors, contact info, partners, privacy sections, and
  terms sections) is editable: add, edit, delete, reorder, or hide items without touching code.
- Single-value copy (hero headline, subheadline, tagline, phone, email, address, opening hours)
  plus per-page hero copy, WhatsApp link, embedded map URL, and several detail-page labels are
  edited as settings in one form.
- All collections share one table and one editor UI, driven by a registry that declares which
  fields each collection uses — so a new collection is a config entry, not a new CRUD screen.
- Icons come from a fixed whitelist (a dropdown in the editor) rather than arbitrary names, so
  the icon bundle stays small and the value is always renderable.
- Collections can also declare **choice fields**, **number fields**, and **short text fields**, stored in the shared `meta`
  JSON column instead of new table columns. The hero carousel uses choices for per-slide
  illustration variant (tower/transit/subsea) and accent colour; the 3D floor collection adds
  numeric height/width/depth in metres. Choice values are short tokens, never CSS class names —
  Tailwind scans source statically, so a class assembled at runtime would never be generated.
  Number fields are posted under a separate `num:` prefix so they reach the API as JSON numbers;
  the validator rejects them as strings, which is the point. Text fields cover values that are
  neither a fixed column nor a closed list — a per-agent WhatsApp number, for instance. Putting
  those in the `href` column was considered and rejected: a phone number is not a link, and
  mislabelled columns mislead whoever reads the data next.
- The hero carousel's label and autoplay interval are settings (`home.hero.carousel_label`,
  `home.hero.carousel_interval_ms`); an interval of `0` turns autoplay off while leaving manual
  navigation intact.
- Setting defaults live in one registry (`backend/src/config/siteContent.ts`) that the seeder
  imports. It previously kept its own copy, which had silently drifted 16 settings behind.
- Saving calls Next.js's `updateTag()` on the site-content cache tag, so edits appear on the
  public site immediately rather than after the ISR window.
- Every page keeps its original copy as a hard-coded fallback, so the site renders correctly
  even if the API is unreachable or a collection is empty.

**Estimasi biaya konstruksi (Harga Satuan Dasar → AHSP → RAB)**
- **Harga Satuan Dasar** (`/admin/price-items`): master price list for upah (labour), bahan
  (materials), and alat (equipment), filterable by type.
- **AHSP** (`/admin/ahsp`): Analisa Harga Satuan Pekerjaan following the Permen PUPR 28/2016
  pattern — each entry holds coefficients against price items, and the API returns the computed
  breakdown: `biaya langsung = Σ(koefisien × harga satuan)`, then `HSP = biaya langsung +
  overhead & profit`. The editor previews the result live while you type; the stored value is
  always recomputed server-side. Rows expand to show the full labour/material/equipment
  breakdown.
- **RAB** (`/admin/rab`): Rencana Anggaran Biaya documents with work sections (Pekerjaan
  Persiapan, Tanah, Struktur, …) and line items. Picking an AHSP auto-fills the description,
  unit, and unit price. Totals follow the standard chain — `subtotal → diskon → DPP → PPN →
  total` — recomputed server-side on every write, so no floating-point drift.
- **Export**: a print-optimised A4 document at `/admin/print/rab/{id}` (browser "Print → Save as
  PDF", no PDF dependency needed) including the section weight recap and signature block, plus
  CSV export that opens straight in Excel.
- **Surat Penawaran** (`/admin/quotations`): a formal quotation letter generated from a RAB.
  Auto-numbered `SPH/<year>/<seq>`, with recipient block, validity period, editable opening and
  closing paragraphs, terms, payment instalments (with a live check that they total 100%), and a
  named signatory. The printable letter at `/admin/print/quotation/{id}` follows the Indonesian
  SPH format — letterhead pulled from the CMS contact settings, *Kepada Yth.* block, priced work
  breakdown, **terbilang** (amount written out in words), instalment table, and signature block.
  - **Amounts are frozen at issue.** Creating a quotation copies the RAB's sections, items and
    totals into an immutable snapshot. Editing the RAB afterwards changes nothing on a letter the
    client already has — the single most important property of the whole feature.
  - Status workflow `Draf → Terkirim → Diterima/Ditolak` with only sensible transitions allowed;
    accepted or rejected letters lock their contents, and accepted ones cannot be deleted (cancel
    instead, so the history survives). Expiry is derived from `validUntil` on read, so no cron.
- **Jadwal pelaksanaan & kurva S** (`/admin/rab/{id}/schedule`) — the time dimension on top of an
  existing RAB. Each work item gets a start offset and duration; the project start date lives on
  the RAB, so a slipped project is re-dated in one place instead of item by item.
  - Bobot (weight) per item is `amount / subtotal`, the split contractors already use. `subtotal`
    is the denominator, not `total`: discount and PPN are document-level pricing that nobody
    executes on site, so using `total` would stop the curve short of 100%.
  - The planned curve spreads each item's weight evenly across its duration and accumulates it
    per week. The S shape comes from work bunching up mid-project, not from a smoothing formula.
  - Realisasi is recorded as **cumulative** opname per item per date (a re-entry on the same date
    overwrites rather than stacks), and the actual curve reads the latest opname on or before each
    week's end. Deviation is reported at the week containing the most recent opname — carrying the
    last figure forward to the final week would report a delay that has not happened yet.
  - Weekly CSV export (`Minggu, Mulai, Selesai, Rencana %, Realisasi %, Deviasi %, …`) for the
    progress reports that get attached to termin invoices.
  - **Working-day calendar.** Durations are entered in *working* days, because that is how
    contractors plan — "pengecoran 5 hari" means five days of work, not five calendar days that
    happen to contain two Sundays. Rest days are a per-RAB weekday mask (default: Sunday) plus a
    per-project holiday list; holidays are per-RAB rather than global because two projects in
    different regions do not share local holidays. Buckets stay weekly by calendar date so the
    curve still lines up with monthly reporting. Leaving the mask empty reproduces the old
    calendar-day behaviour exactly.
  - **Baselines.** The current plan can be frozen under a name, so a replan can be compared with
    what was agreed at contract signing instead of silently overwriting it. The most recent
    baseline is drawn as a dashed third line, matched by period number rather than array position
    (a stretched schedule has more periods than the original plan).
- **Opname: bukti foto + pemeriksaan berjenjang.** Progress entries carry photo attachments and a
  `PENDING → APPROVED/REJECTED` workflow. Entries recorded by an ADMIN are approved on the spot;
  an EDITOR represents the site team, so their figures wait for review. **Only approved opname
  moves the S-curve or can be billed** — an unchecked number must never quietly raise an invoice.
  Editing an approved entry sends it back to PENDING.
- **Laporan harian lapangan** (`/admin/rab/{id}/daily-reports`) — weather morning/afternoon,
  workforce counts per trade, equipment, materials received, activities, obstacles, notes, and any
  number of captioned photos tagged with the part of the works they show. One report per project
  per day, enforced in the database. There is a printable A4 version at
  `/admin/print/daily-report/{id}` with a signature block for pelaksana / pengawas / manajer
  proyek. This is a legal record as much as a technical one: when a delay is disputed, what
  settles it is the weather, headcount, and obstacles written down daily.
- **Termin berbasis progres** (`/admin/rab/{id}/billings`) — progress billing computed from
  approved opname:

  ```
  nilai kumulatif = Σ (nilai item × % opname disetujui s/d periode)
  nilai termin    = nilai kumulatif − yang sudah ditagih sebelumnya
  retensi         = nilai termin × retentionPct
  PPN             = (nilai termin − retensi) × taxPct
  dibayar         = nilai termin − retensi + PPN
  ```

  Auto-numbered `BAP/<year>/<seq>`, with a preview before issuing and a CSV berita acara.
  **Amounts are frozen at issue** into a snapshot, exactly like Surat Penawaran: revising an
  opname after the berita acara is signed must not change an invoice the client already holds.
  Status flows `Draf → Terkirim → Dibayar`, cancellation keeps the history, and only drafts can be
  deleted. Issuing a termin with no new approved progress is rejected rather than filed as a zero.
- All money is stored as SQL `DECIMAL` and computed with `Prisma.Decimal`; the API returns
  strings so precision survives the round trip, and only the UI converts to Number for display.
  Curve percentages follow the same rule — rupiah values are derived from the unrounded ratio, so
  week 1 of a schedule reports exactly the item's amount rather than a few hundred rupiah off.

**Media sosial open source** — `/admin/social-media`
- Modul medsos tanpa API key berbayar, memakai pustaka komunitas MIT: `threads-api`
  (baca + tulis Threads), `instagram-private-api` (baca + tulis Instagram), dan
  `puppeteer` (scraping halaman publik dengan Chromium headless).
- Tidak ada pendaftaran developer app, tidak ada review, tidak ada tagihan — yang
  dibutuhkan hanya kredensial akun media sosial Sanata sendiri.
- Kapabilitas per platform: Threads & Instagram mendukung baca profil, sinkronisasi post, dan
  publish; Facebook hanya bisa scraping metadata profil karena timeline-nya berada di
  balik login wall (publish FB tetap lewat Meta Graph API).
- Akun dikelola di tabel `SocialAccount`: kredensial dan state sesi **terenkripsi**
  (AES-256-GCM), status sesi `CONNECTED`/`DISCONNECTED`/`ERROR`, saklar
  aktif/nonaktif, login/logout on-demand, dan hapus akun yang sekaligus membersihkan
  post terkait.
- Post hasil sinkronisasi disimpan di `SocialPost` dengan `upsert` pada
  `(platform, externalId)` sehingga aman dijalankan berulang kali tanpa duplikat;
  metrik like/komentar/repost/view ikut tersimpan.
- Panel menyediakan: kartu statistik, filter platform, pencarian caption, form publish
  (teks + gambar + tautan), dan form scraping on-the-fly yang menampilkan judul,
  deskripsi, serta daftar tautan post yang ditemukan.
- Kredensial tidak pernah bocor ke log — `safeErrorMessage()` menyensor `Bearer`,
  `sessionid`, `ds_user_id`, `password`, dan `token` pada setiap pesan error.
- Audit trail mencatat CREATE/UPDATE/DELETE akun dan setiap publish.
- Modul ini juga menjadi **sender** pada koneksi broadcast opensource lewat kolom
  `socialAccountId`, dan kontak broadcast bisa menyimpan `threadsHandle` untuk
  mention/balasan.
- Dokumentasi lengkap (panduan penggunaan, API reference, model database,
  troubleshooting) ada di [`docs/SOCIAL_MEDIA_MODULE.md`](docs/SOCIAL_MEDIA_MODULE.md).

**Backend**
- Layered architecture: routes → controllers → services → Prisma.
- Zod request validation, centralized error handler (Zod/Prisma/ApiError aware), Helmet
  security headers.
- Prisma schema: `User` (with TOTP 2FA fields), `RefreshToken`, `Category`, `Content`,
  `Product`, `Media`, `AuditLog`, `Inquiry`, the estimation chain `PriceItem`, `Ahsp`,
  `AhspComponent`, `Rab`, `RabSection`, `RabItem`, and the CMS models `SiteSetting` +
  `SiteCollectionItem`.
- **Audit trail**: every content/product/category/user mutation is recorded to `AuditLog`
  (who, what, when) — queryable via `GET /api/audit-logs` (admin only).
- **Tiered rate limiting**: a global API limiter, a strict login limiter (failed attempts
  only, brute-force resistant), a registration limiter, and dedicated limiters for the
  inquiry form and media uploads.
- **API docs**: full OpenAPI 3 spec served as interactive Swagger UI at `/api/docs`.
- **Redis caching**: read-heavy public list endpoints (`/categories`, `/contents`,
  `/products`) are cached with a version-tag scheme — a cache version counter per resource
  is bumped on any create/update/delete, so stale reads are never served after a mutation,
  and no key-scanning is needed to invalidate. The app runs correctly without Redis (cache is
  best-effort and skipped if unavailable).
- **2FA (TOTP)**: any user can enable authenticator-app 2FA from Admin → Keamanan (QR setup,
  6-digit confirm). Once enabled, `POST /auth/login` requires a `totpCode` — the API responds
  with `{ errors: { requiresTwoFactor: true } }` when it's missing or wrong so the client can
  prompt for it.

## Roadmap (staged rewrite)

- [x] **Stage 1 — Foundation + Homepage**: Next.js scaffold, design system, header/footer,
      enterprise-grade homepage wired to the live API.
- [x] **Stage 2 — Remaining public pages**: About, Services, Projects/Portfolio, Journal
      (blog detail + listing), Career, Gallery, Testimonials, FAQ, Contact (working form), Clients, Privacy, Terms.
- [x] **Stage 3 — Backend hardening**: audit-log wiring, tiered rate limiting, Swagger/OpenAPI
      docs, Redis caching (version-tag invalidation), TOTP 2FA (setup/enable/disable + login
      flow).
- [x] **Stage 4 — Admin panel parity in Next.js**: full admin built inside `frontend-next`
      (`/admin`) — BFF cookie auth w/ proxy-based refresh, defense-in-depth role checks, 2FA,
      Dashboard (Recharts), Content/Products/Categories CRUD via Server Actions, Users,
      Inquiries, Audit Log. The legacy Vite admin workspace has been retired.
- [x] **Stage 5 — Estimasi biaya konstruksi**: the Harga Satuan Dasar → AHSP → RAB chain, with
      Decimal-precise server-side computation, an AHSP component editor with live preview, a RAB
      editor that pulls unit prices straight from AHSP, and print/PDF + CSV export.
- [x] **Stage 6 — Site content CMS**: every homepage/page block is now editable from the admin
      panel — 16 content collections plus key/value settings, with instant cache invalidation.
- [x] **Stage 7 — Dimensi waktu (4D)**: jadwal pelaksanaan dan kurva S di atas RAB — bobot dari
      nilai item, rencana disebar per durasi, realisasi dari opname kumulatif, plus ekspor CSV
      mingguan.
- [x] **Stage 8 — Pelaksanaan lapangan**: kalender hari kerja + hari libur proyek, baseline jadwal,
      opname berfoto dengan persetujuan pengawas, laporan harian lapangan berikut dokumentasi dan
      versi cetaknya, serta termin berbasis progres yang nilainya dibekukan saat terbit.
- [ ] **Stage 9 — Advanced features**: live chat, notifications, and vendor/partner portals.

Each stage is built, lint/build/visual-tested, and committed as its own milestone before
moving to the next — see git log for history.

## Known limitations / next steps

- Inquiry email notifications are wired (Nodemailer) but **off until SMTP is configured** — set
  `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`/`INQUIRY_NOTIFY_TO` in `backend/.env` to enable. Sending is
  fire-and-forget: a mail failure is logged and never blocks the public contact form.
- Existing local databases may need `npm run prisma:seed` again after pulling newer code so newly
  added CMS keys/collections are populated.
- Database lokal yang sudah lebih lama akan mempertahankan akun WhatsApp lama hasil migrasi;
  jalankan `npm run prisma:seed` untuk menambahkan profil WhatsApp (OpenWA) default tanpa
  menimpa akun yang sudah ada.
- Provider enum `BroadcastProvider` berubah dari `WHATSAPP_BAILEYS` menjadi `WHATSAPP_OPENWA`
  (migration `20261112120000_rename_whatsapp_provider_to_openwa`). Migration ini memakai
  `ALTER TYPE ... RENAME VALUE` sehingga baris data yang sudah ada tetap terhubung.
- Jika `npm run prisma:generate` gagal di Windows dengan `EPERM ... query_engine-windows.dll.node`,
  hentikan dulu proses backend/dev server yang sedang memakai Prisma engine, lalu jalankan ulang
  `npm run prisma:generate`.
- Services and Projects/Portfolio both reuse the `Product` model (one dataset framed two ways:
  "service offering" vs "completed case study"). Advantages/timeline/FAQ on service detail
  pages and location/year on project detail pages are static placeholder copy, not real schema
  fields — worth splitting into a dedicated `Project` model in Stage 3 if the two need to
  diverge (e.g. real project photos, status, budget, location).
- Leadership names, career listings, testimonials, certifications, and "partner" placeholders
  across About/Career/Testimonials/Clients/homepage are illustrative demo content — replace
  with real details via Admin → Konten Situs before launch (no code change needed).
- Hero background is a styled gradient/blueprint-grid placeholder, ready to swap for a real
  drone/construction video (`<video>` tag) once footage is available.
- "Partner" logos and certificate badges on the homepage are placeholders — swap in real
  logos/certifications once available; no real company names are used.
- Kurva S masih memakai periode **mingguan** tetap; laporan bulanan atau dua-mingguan perlu
  diringkas sendiri dari ekspor CSV.
- Termin memakai satu angka retensi untuk seluruh proyek. Kontrak dengan retensi bertingkat
  (mis. 5% sampai serah terima pertama, 2,5% setelahnya) perlu dicatat manual di catatan termin.
- Laporan harian belum punya alur persetujuan sendiri seperti opname — laporan langsung tersimpan
  final. Yang diperiksa berjenjang baru opname, karena itulah yang menjadi dasar tagihan.
- Lima koleksi CMS — `home_stats`, `home_services`, `home_why`, `home_process`, dan `certificates`
  — masih terdaftar di registry sehingga editornya muncul di admin, tetapi tidak ada halaman yang
  membacanya sejak beranda diganti `FuturisticHomePage`. Mengeditnya tidak mengubah apa pun.
  Pilihannya: menyambungkannya kembali ke beranda, atau menghapusnya dari registry — yang berarti
  membuang data yang mungkin sudah diisi admin. Dibiarkan apa adanya sampai ada keputusan.
- Koleksi layanan Rumamesra terdaftar sebagai `rumahesra_services` (salah eja dari merek
  "Rumamesra"). Frontend membaca `rumamesra_services` lebih dulu lalu jatuh ke ejaan lama, jadi
  tidak ada yang rusak, tapi nama kuncinya menyimpan cacat itu selamanya. Mengganti nama kunci
  akan memutus baris yang sudah ada di database, jadi perlu migrasi data tersendiri.
- Production builds serve `frontend-next` and `backend` separately; put a reverse proxy
  (nginx, Caddy) in front for a single-origin deployment.

## Documentation

| Dokumen | Isi |
|---------|-----|
| [`docs/SOCIAL_MEDIA_MODULE.md`](docs/SOCIAL_MEDIA_MODULE.md) | Modul media sosial open source (Instagram/Threads/Facebook) — panduan penggunaan, API reference, model database, troubleshooting |
| [`docs/admin-panel/`](docs/admin-panel/) | Dokumentasi lengkap 39 menu admin panel |
| [`docs/RAB-IMPORT-FORMATS.md`](docs/RAB-IMPORT-FORMATS.md) | Format import Excel RAB |
| [`docs/CLIENT_PORTAL_AUDIT.md`](docs/CLIENT_PORTAL_AUDIT.md) | Audit client portal |
| [`backend/progress-social-media.md`](backend/progress-social-media.md) | Progress tracker modul media sosial |

## Tooling notes

This project was built using Claude Code's built-in tools (Bash/git, Read/Write/Edit, the
in-app Browser for visual testing, and Next.js's bundled local docs under
`frontend-next/node_modules/next/dist/docs/` as the up-to-date framework reference). Several
MCP servers requested in project instructions (Context7, GitHub, Playwright, Sequential
Thinking, Memory, dedicated DB/Git MCPs) are not available in this environment — the
equivalent built-in tools were used instead throughout.

## Scripts (root)

| Command | Description |
|---|---|
| `npm run setup:env` | Salin `.env.example` → `.env` (backend) dan `.env.local` (frontend). Aman diulang — file yang sudah ada tidak ditimpa |
| `npm run verify:env` | Periksa kelengkapan & keamanan file `.env.example` (tanpa menyalakan app) |
| `npm run verify:boot` | Buktikan `.env.example` cukup: nyalakan backend + frontend dari hasil build, cek `/health` dan route utama |
| `npm run dev:backend` | Start API in watch mode |
| `npm run dev:web` | Start the Next.js site (public + admin) |
| `npm run lint` | Jalankan ESLint pada frontend (Next.js 16) |
| `npm run lint:fix` | ESLint dengan auto-fix |
| `npm run typecheck` | Type-check backend (`tsc --noEmit`) |
| `npm run build:backend` | Generate Prisma Client, then compile backend to `backend/dist` |
| `npm run build:web` | Build the Next.js site to `frontend-next/.next` |
| `npm run prisma:migrate` | Run Prisma migrations |
| `npm run prisma:seed` | Seed demo data |
| `npm run prisma:seed:client` | Seed client portal demo data |

## Database Scripts

| Command | Description |
|---|---|
| `node startDatabase.js` | Cek status database (PostgreSQL + database sanata) |
| `node startDatabase.js start` | Mulai PostgreSQL server |
| `node startDatabase.js stop` | Hentikan PostgreSQL server |
| `node startDatabase.js restart` | Restart PostgreSQL server |
| `node startDatabase.js status` | Tampilkan status lengkap database |
| `node startDatabase.js create` | Buat database sanata |
| `node startDatabase.js migrate` | Jalankan Prisma migrations |
| `node startDatabase.js seed` | Jalankan Prisma seeder |
| `node startDatabase.js setup` | Setup lengkap: mulai PG + buat DB + migrate + seed |
| `node startDatabase.js reset` | Reset database: hapus + buat + migrate + seed |
| `node startDatabase.js verify` | Verifikasi koneksi database |
| `node startDatabase.js help` | Tampilkan bantuan |

**Setup pertama kali (development baru):**
```bash
node startDatabase.js setup
```

---

## Maintenance Mode

Website saat ini menampilkan halaman **Under Construction** sebagai route utama (`/`). Semua route
public lain (`/about`, `/services`, `/projects`, `/contact`, dll.) tetap accessible normal.

### Route Structure

```
HOME /                    → Redirect ke /under-construction (halaman Under Construction)
HOME /under-construction → Halaman Under Construction (standalone, tanpa Header/Footer)

PUBLIC LAINNYA          → FuturisticHomePage + EnhancedHeader + EnhancedFooter + WhatsAppFloat
  /about, /clients, /contact, /faq, /gallery, /journal,
  /journal/[slug], /privacy, /process, /projects, /projects/[slug],
  /services, /services/[slug], /terms, /testimonials

ADMIN                   → Protected by middleware (needs auth cookie)
  /admin/login           → Login (public)
  /admin                → Dashboard (needs auth)
  /admin/products, /admin/contents, /admin/site-content, /admin/media,
  /admin/rab, /admin/workforce, /admin/daily-reports, /admin/ahsp,
  /admin/inquiries, /admin/broadcasts, /admin/social-media, /admin/categories,
  /admin/price-items,
  /admin/quotations, /admin/roles, /admin/users, /admin/security,
  /admin/settings, /admin/signatories, /admin/submissions, /admin/audit-log,
  /admin/scraper

CLIENT PORTAL            → Auth handled client-side (localStorage)
  /client/login, /client/register
  /client, /client/projects, /client/project/[id],
  /client/notifications, /client/settings
```

### Menonaktifkan Maintenance Mode

Kembalikan `src/app/(public)/page.tsx` ke versi aslinya (FuturisticHomePage):

```bash
git checkout HEAD~1 -- frontend-next/src/app/\(public\)/page.tsx
```

Atau edit manual:

```tsx
// src/app/(public)/page.tsx
import { FuturisticHomePage } from "@/components/home/FuturisticHomePage";
import { getFeaturedProjects, getLatestArticles } from "@/lib/api";
import { getSeoConfig, organizationJsonLd, localBusinessJsonLd } from "@/lib/seo";
import { getSiteContent, setting } from "@/lib/siteContent";

export default async function HomePage() {
  const [projects, articles, content, seo] = await Promise.all([
    getFeaturedProjects().catch(() => []),
    getLatestArticles().catch(() => []),
    getSiteContent(),
    getSeoConfig(),
  ]);

  const jsonLd = organizationJsonLd({ phone: setting(content,"contact.phone"), email: setting(content,"contact.email"), address: setting(content,"contact.address"), whatsapp: setting(content,"contact.whatsapp") }, seo);
  const localBusinessJson = localBusinessJsonLd(seo, { phone: setting(content,"contact.phone"), email: setting(content,"contact.email"), address: setting(content,"contact.address"), whatsapp: setting(content,"contact.whatsapp") });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJson) }} />
      <FuturisticHomePage projects={projects} articles={articles} content={content} />
    </>
  );
}
```

### Toggle via Environment Flag (Opsional)

Untuk kontrol via environment variable, set di `frontend-next/.env.local`:

```env
NEXT_PUBLIC_MAINTENANCE_MODE=true
```

Ini mengaktifkan maintenance mode tanpa perlu ubah kode. Nilai `false` atau dihapus = mode normal.

---

## Database Schema

Database PostgreSQL berisi **55 tabel** yang dikelompokkan ke dalam domain berikut:

### Core Auth & Users
| Table | Description |
|-------|-------------|
| `User` | Akun admin/editor/user dengan role (ADMIN/EDITOR/USER), TOTP 2FA |
| `RefreshToken` | JWT refresh token dengan expiry dan revoke |
| `WorkforceRole` | Master daftar jabatan proyek (tukang batu, tukang kayu, dll.) |
| `Signatory` | Penanda tangan resmi untuk surat penawaran dan surat proyek |

### CMS / Site Content
| Table | Description |
|-------|-------------|
| `SiteSetting` | Key-value settings (contact, SEO, WhatsApp, dll.) |
| `SiteCollectionItem` | Items dari koleksi berulang (services, testimonials, FAQ, dll.) |

### Public Content
| Table | Description |
|-------|-------------|
| `Category` | Kategori konten dan produk |
| `Content` | Artikel/jurnal dengan SEO fields, meta, canonical URL |
| `Product` | Layanan dan portofolio proyek |
| `Media` | Berkas yang diunggah via media library |
| `Inquiry` | Pesan masuk dari form kontak |
| `AuditLog` | Riwayat perubahan setiap entitas |

### Estimasi Biaya Konstruksi (Harga Satuan → AHSP → RAB)
| Table | Description |
|-------|-------------|
| `PriceItem` | Harga Satuan Dasar (upah, bahan, alat) |
| `Ahsp` | Analisa Harga Satuan Pekerjaan (koefisien per item) |
| `AhspComponent` | Komponen koefisien per AHSP |
| `Rab` | Rencana Anggaran Biaya dengan breakdown PPN/diskon |
| `RabSection` | Kelompok pekerjaan dalam RAB |
| `RabItem` | Baris item dalam RAB (bisa dari AHSP) |
| `RabHoliday` | Hari libur khusus proyek |
| `RabScheduleBaseline` | Baseline jadwal untuk replan comparison |
| `RabProgress` | Realisasi opname per item per tanggal (kumulatif) |
| `RabProgressPhoto` | Foto bukti opname |

### Tagihan & Penawaran
| Table | Description |
|-------|-------------|
| `Quotation` | Surat Penawaran Harga (nilai dibekukan saat buat) |
| `ProgressBilling` | Termin tagihan berbasis progres (nilai dibekukan saat terbit) |
| `DocumentCounter` | Pencatat nomor urut dokumen (SPK, INV, KW, dll.) |

### Dokumen Proyek
| Table | Description |
|-------|-------------|
| `ProjectSubmission` | Pengajuan (alat, bahan, waktu) dengan alur persetujuan |
| `ProjectSubmissionItem` | Rincian item pengajuan |
| `LogbookEntry` | Buku kejadian lapangan (kategori: instruction, client visit, dll.) |
| `SiteMemo` | Surat masuk/keluar dengan thread reply |
| `ProjectLetter` | Dokumen resmi: SPK, Invoice, Kwitansi, BAPP, BAST |

### Laporan Harian
| Table | Description |
|-------|-------------|
| `DailyReport` | Laporan harian lapangan (cuaca, tenaga kerja, kegiatan) |
| `DailyReportWorkforce` | Entri tenaga kerja per laporan harian |
| `DailyReportPhoto` | Foto laporan harian dengan caption dan lokasi |

### SANTRA — Workforce, QC & Logistics
| Table | Description |
|-------|-------------|
| `Worker` | Database tenaga kerja dengan skill matrix |
| `WorkerAssessment` | Penilaian skill dan kompetensi tenaga kerja |
| `JobAssignment` | Penugasan berbasis WBS dengan method statement |
| `ExecutionLog` | Dokumentasi harian pekerjaan dengan foto dan GPS |
| `ExecutionPhoto` | Foto dokumentasi execution log |
| `QcRecord` | QC inspection dengan WBS stage, method statement, hold point |
| `QcPhoto` | Foto QC inspection |
| `QcApprovalLog` | Log persetujuan multi-level QC |
| `LessonLearned` | Lesson learned dari QC untuk perbaikan berkelanjutan |
| `MethodStatement` | Template method statement dengan acceptance criteria |
| `QcTemplate` | Template checklist QC per stage WBS |
| `KpiRecord` | KPI per tenaga kerja per periode |
| `MasterTool` | Database alat dengan maintenance tracking |
| `ToolPhoto` | Foto alat |
| `ToolMaintenance` | Log maintenance alat |
| `ToolLoan` | Tracking peminjaman alat |
| `ToolActivity` | Log aktivitas alat (history lengkap) |
| `SantraCounter` | Pencatat nomor urut untuk semua kode SANTRA |

### Broadcast & Multi-Channel
| Table | Description |
|-------|-------------|
| `BroadcastContact` | Database kontak broadcast dengan consent |
| `BroadcastChannelConnection` | Akun pengirim per channel (Email, Telegram, WhatsApp, dll.) |
| `BroadcastCampaign` | Campaign broadcast dengan audience filter |
| `BroadcastDelivery` | Status pengiriman per recipient |

### Media Sosial Open Source
| Table | Description |
|-------|-------------|
| `SocialAccount` | Akun Instagram/Threads/Facebook; kredensial & state sesi terenkripsi |
| `SocialPost` | Post hasil sinkronisasi dari semua platform medsos |

### Client Portal
| Table | Description |
|-------|-------------|
| `Client` | Akun klien untuk monitoring proyek |
| `ClientRefreshToken` | Refresh token client portal |
| `ClientPasswordResetToken` | Token reset password client |
| `ClientProjectAccess` | Akses proyek per klien (VIEW/COMMENT/APPROVE) |
| `ClientNotification` | Notifikasi untuk klien |

### Marketing System
| Table | Description |
|-------|-------------|
| `MarketingContact` | Database kontak marketing dengan lead scoring |
| `MarketingTemplate` | Template pesan untuk campaign |
| `MarketingCampaign` | Campaign marketing multi-channel |
| `CampaignRecipient` | Tracking recipient per campaign |
| `BroadcastList` | Grup kontak untuk broadcast |
| `Offer` | Promosi dan penawaran dengan kode diskon |

### Key Design Decisions (Database)

| Decision | Rationale |
|----------|-----------|
| Decimal precision | Semua uang dihitung dengan `Prisma.Decimal`; frontend menerima string untuk menjaga presisi |
| Nilai dibekukan saat terbit | Penawaran, termin, dan invoice menyimpan snapshot — edit sumber tidak mengubah angka yang sudah keluar |
| Hari kerja vs kalender | Jadwal memakai working days; holiday list per-proyek karena libur berbeda tiap kota |
| Kumulatif, bukan incremental | Opname dan laporan harian menyimpan nilai kumulatif — sesuai cara pengawas melapor |
| WBS 18 stage | 18 tahap QC dari Santara Digital QC Flow PDF |
| Satu tabel surat proyek | SPK/Invoice/Kwitansi/BAPP/BAST berbagi kolom identik; perbedaannya di field `type` dan `body` JSON |
| Shared `SiteCollectionItem` | Satu tabel untuk semua koleksi berulang — koleksi baru = entry registry, bukan tabel baru |
| Counter per (series, year) | Nomor dokumen tidak bergantung pada timestamp — race condition aman di level DB |
