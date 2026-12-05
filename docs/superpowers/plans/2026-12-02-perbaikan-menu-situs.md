# Perbaikan Menu Situs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menrepair 9 cacat menu yang terverifikasi pada audit menu situs (tautan 404, tombol mati, halaman tak terjangkau, tema publik tak berefek) tanpa mengubah skema database.

**Architecture:** Perbaikan terpecah menjadi tiga kelompok independen yang boleh dikerjakan paralel: (A) tautan mati di panel admin — satu backend endpoint baca baru + satu halaman detail + satu aksi hapus yang benar; (B) permukaan publik — halaman `/sitemap`, tombol pencarian, dan tema terang/gelap; (C) keterjangkauan menu — entri sidebar baru dan pintu masuk pendaftaran klien. Setiap kelompok punya berkas sendiri dan tidak saling menyentuh, kecuali satu file test bersama (`navRegistry.test.ts`) yang hanya boleh disentuh oleh Task 6.

**Tech Stack:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4 (`darkMode: "class"`), Express + Prisma + PostgreSQL, Vitest + Testing Library, ESLint.

**Spec:** `docs/superpowers/specs/2026-12-02-audit-menu-situs-design.md`

## Global Constraints

- Tidak ada perubahan skema database dan tidak ada migrasi Prisma. Task 1 hanya menambah endpoint **baca**.
- Label UI Bahasa Indonesia; nama kode/fungsi Bahasa Inggris.
- Komentar kode dan penjelasan bisnis ditulis dalam Bahasa Indonesia.
- Server API dan client API harus berpasangan: Server Component memakai `adminFetch` dari `@/lib/adminApi`; Client Component memakai `adminFetch` dari `@/lib/adminApi.client`.
- Berkas yang memakai `useState`/`useEffect`/`usePathname` wajib ber-direktif `"use client"`.
- `npm run lint` di `frontend-next` harus exit 0 (baseline terukur: 0 error, 444 warning).
- `npx next build` tidak boleh dijalankan paralel — satu per satu; bukti keberhasilan adalah `EXIT=0` **dan** `.next/BUILD_ID` berubah.
- Tidak boleh menyisakan artefak sementara (log build, skrip probe, `tmp-*`) di repo.
- Setelah Task yang mengubah backend: `cd backend && npm run build`, lalu restart `node dist/index.js`, lalu verifikasi endpoint dengan HTTP nyata.
- Cookie sesi admin untuk pengujian: `admin_access` berisi access token dari `POST http://localhost:5000/api/auth/login` (akun `admin@sanatagroup.id` / `admin123`).
- Rate limiter global backend = 300 request / 15 menit / IP. Skrip verifikasi yang banyak memakai HTTP harus me-restart backend bila menerima 429, dan menandai 429 sebagai `LIMITER` — bukan `GAGAL`.

## Review Focus

Lima kelas kegagalan yang paling mungkin menggigit pengguna nyata — masing-masing sudah dipin oleh satu test di task pemiliknya:

1. **Tombol hapus worker mengirim GET ke URL yang tak pernah ada.** Admin menekan "Hapus" lalu mendarat di 404 dan menganggap data worker tak bisa dihapus. → Task 2.
2. **Panel admin menampilkan "Gagal memuat halaman" padahal backend sehat.** Pesan galat menyiratkan server mati, padahal penyebabnya 429 dari limiter atau token kedaluwarsa — admin salah mendiagnosis dan mematikan server yang sebenarnya baik. → Task 1 (endpoint 404 → pesan galat tak informatif) dan Task 3 (halaman detail harus membedakan "belum ada" dari "gagal ambil").
3. **Link footer "Peta Situs" yang selalu 404.** Pengunjung menebak halaman tak ada dan menganggap situsnya rusak. → Task 4.
4. **Mode Terang di header publik tak mengubah apa pun.** Tombol terlihat berfungsi (ikon berubah) tapi tampilan tetap gelap — pengunjung menyimpulkan tombolnya rusak. → Task 5.
5. **Halaman daftar akun klien dan Peminjaman Alat mustahil dijangkau.** Dua fitur utuh yang tak punya pintu masuk — pengguna menganggap fitur itu tak ada. → Task 6 dan Task 7.

---

### Task 1: Endpoint baca detail inquiry di backend

**Files:**
- Modify: `backend/src/controllers/inquiry.controller.ts`
- Modify: `backend/src/routes/inquiry.routes.ts`
- Test: `backend/tests/inquiry.detail.test.ts`

**Interfaces:**
- Consumes: `prisma` dari `@/lib/prisma`, `ApiError` dari `@/utils/ApiError`, `asyncHandler` dari `@/utils/asyncHandler` — semuanya sudah dipakai di berkas yang sama.
- Produces: `GET /api/inquiries/:id` yang menjawab `200 { success: true, data: Inquiry }` dengan bentuk objek **persis sama** seperti baris `Inquiry` di Prisma (field: `id`, `name`, `email`, `phone`, `service`, `message`, `status`, `marketingConsent`, `preferredChannel`, `createdAt`). Kalau inquiry tidak ada: `404 { success: false, message: "Inquiry not found" }`.

- [ ] **Step 1: Tulis test yang gagal**

Buat `backend/tests/inquiry.detail.test.ts`:

```ts
import { describe, expect, test, beforeEach, vi } from "vitest";

/**
 * Endpoint detail inquiry.
 *
 * Kotlinan "Lihat" di Kotak Masuk menuju /admin/inquiries/:id — route itu
 * tak pernah ada, jadi klik selalu 404. Test ini mengunci bahwa endpoint
 * baca detail benar-benar ada dan membedakan "belum ada" dari "gagal".
 */
const findUnique = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    inquiry: { findUnique },
  },
}));

vi.mock("@/services/auditLog.service", () => ({ recordAudit: vi.fn() }));

import { detail } from "@/controllers/inquiry.controller";

const sample = {
  id: "inq-1",
  name: "Budi Santoso",
  email: "budi@example.com",
  phone: "081234567890",
  service: "Konstruksi",
  message: "Mohon informasi biaya renovasi rumah.",
  status: "NEW",
  marketingConsent: true,
  preferredChannel: "WHATSAPP",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
};

function responseStub() {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe("GET /api/inquiries/:id", () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  test("mengembalikan data inquiry yang diminta", async () => {
    findUnique.mockResolvedValue(sample);
    const res = responseStub();

    await detail({ params: { id: "inq-1" } } as any, res as any, vi.fn() as any);

    expect(findUnique).toHaveBeenCalledWith({ where: { id: "inq-1" } });
    expect(res.json).toHaveBeenCalledWith({ success: true, data: sample });
  });

  test("menolak inquiry yang tidak ada dengan 404", async () => {
    findUnique.mockResolvedValue(null);
    const res = responseStub();

    await expect(
      detail({ params: { id: "hilang" } } as any, res as any, vi.fn() as any)
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/inquiry.detail.test.ts`
Expected: FAIL — galat "No 'detail' export is defined on the mock" atau `detail is not a function`.

- [ ] **Step 3: Implementasikan handler `detail` di controller**

Tambahkan di `backend/src/controllers/inquiry.controller.ts`, tepat setelah fungsi `list`:

```ts
/**
 * Ambil satu inquiry untuk halaman detail admin.
 *
 * Endpoint ini hanya BACA — perubahan status tetap lewat PATCH /:id/status
 * supaya jejak audit tidak bisa dilewati. Tanpa endpoint ini, tombol "Lihat"
 * di Kotak Masuk tidak punya tujuan dan berakhir di halaman 404.
 */
export const detail = asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.inquiry.findUnique({ where: { id: req.params.id } });
  if (!existing) throw ApiError.notFound("Inquiry not found");

  res.json({ success: true, data: existing });
});
```

- [ ] **Step 4: Daftarkan route**

Di `backend/src/routes/inquiry.routes.ts`, tambahkan **di atas** baris `router.patch("/:id/status", ...)` (Express mencocokkan path berurutan; route `/:id` yang ditulis sebelum `/:id/status` akan menelan request PATCH):

```ts
router.get("/:id", requireAuth, requireRole("ADMIN", "EDITOR"), inquiryController.detail);
```

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `cd backend && npx vitest run tests/inquiry.detail.test.ts`
Expected: PASS — 2 test lulus.

- [ ] **Step 6: Build backend dan restart**

Run: `cd backend && npm run build`
Expected: `EXIT=0`, dan `dist/controllers/inquiry.controller.js` memuat `exports.detail`.

Restart: `MSYS_NO_PATHCONV=1 taskkill /PID <pid-port-5000> /F`, tunggu 4 detik, lalu jalankan `node dist/index.js` sebagai background process dengan pty.

- [ ] **Step 7: Verifikasi endpoint dengan HTTP nyata**

Buat inquiry uji lewat `POST /api/inquiries` (endpoint publik), lalu `GET /api/inquiries/:id` dengan header `Authorization: Bearer <token-admin>`.

Expected: `GET` menjawab `200` dan `data.id` sama dengan id yang dibuat. `GET /api/inquiries/id-hilang` menjawab `404` dengan pesan `"Inquiry not found"`.

Hapus inquiry uji kalau endpoint hapus tersedia untuk publik; kalau tidak, catat id-nya di laporan agar bisa dibersihkan manual.

- [ ] **Step 8: Commit**

```bash
git add backend/src/controllers/inquiry.controller.ts backend/src/routes/inquiry.routes.ts backend/tests/inquiry.detail.test.ts
git commit -m "feat(inquiry): tambah endpoint baca detail inquiry"
```

---

### Task 2: Tombol hapus worker yang benar (bukan link GET)

**Files:**
- Modify: `frontend-next/src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.tsx:405-425`
- Test: `frontend-next/src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.test.tsx`

**Interfaces:**
- Consumes: `deleteWorker(id: string): Promise<void>` dari `@/lib/workforceApi` (sudah ada di baris 584). `useRouter` dari `next/navigation`. Pola toast dari `@/components/admin/ToastProviderWrapper` — cari pemakaian `toast(...)` di `WorkersTable.tsx` dan pakai API yang sama.
- Produces: `WorkerDetail` (export yang sudah ada, baris 60) yang menampilkan dialog konfirmasi hapus; setelah konfirmasi, worker dihapus via `DELETE /api/workforce/workers/:id` lalu router melakukan `router.push("/admin/workforce/workers")`. TIDAK ada lagi `href` yang memuat `/delete`.

- [ ] **Step 1: Tulis test yang gagal**

Buat `frontend-next/src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.test.tsx`:

```tsx
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Tombol hapus worker.
 *
 * Sebelumnya tombol ini adalah <Link href="/admin/workforce/workers/:id/delete">.
 * Route itu tidak pernah ada, jadi klik "Hapus" berakhir di 404 dan worker
 * tak bisa dihapus dari halaman detail. Test ini mengunci bahwa aksi hapus
 * memakai deleteWorker() (DELETE) dan bukan tautan GET.
 */

const deleteWorker = vi.fn();
const push = vi.fn();

vi.mock("@/lib/workforceApi", () => ({
  deleteWorker: (id: string) => deleteWorker(id),
  getWorker: vi.fn(),
  getWorkerAssessments: vi.fn(),
  getWorkerKpis: vi.fn(),
  getWorkerExecutions: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/admin/ToastProviderWrapper", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { WorkerDetail } from "./WorkerDetail";

const worker = {
  id: "wrk-1",
  name: "Budi",
  role: "Tukang",
  phone: "0812",
  email: "budi@example.com",
  address: "Jakarta",
  birthDate: null,
  photoUrl: null,
  status: "ACTIVE",
  verified: false,
  skills: [],
  certifications: [],
  notes: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
} as any;

describe("WorkerDetail — hapus worker", () => {
  beforeEach(() => {
    deleteWorker.mockReset();
    push.mockReset();
    deleteWorker.mockResolvedValue(undefined);
  });

  test("memakai deleteWorker, bukan tautan ke route /delete", async () => {
    render(<WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />);

    expect(
      document.querySelector('a[href*="/delete"]')
    ).toBeNull();
  });

  test("konfirmasi hapus memanggil deleteWorker lalu kembali ke daftar worker", async () => {
    const user = userEvent.setup();
    render(<WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />);

    await user.click(screen.getByRole("button", { name: /hapus/i }));
    const confirm = await screen.findByRole("button", { name: /^hapus$/i });
    await user.click(confirm);

    await waitFor(() => expect(deleteWorker).toHaveBeenCalledWith("wrk-1"));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/workforce/workers"));
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.test.tsx"`
Expected: FAIL — assertion masih menemukan `a[href*="/delete"]`.

Kalau nama export di berkas berbeda, sesuaikan import test dengan nama export yang ACTUAL ada di `WorkerDetail.tsx` (baca berkas lebih dulu) — jangan menebak.

- [ ] **Step 3: Ganti tautan hapus dengan aksi hapus sungguhan**

Di `WorkerDetail.tsx`, pada blok dialog hapus (baris sekitar 405-425):

1. Hapus `<Link href={`/admin/workforce/workers/${worker.id}/delete`} …>Hapus</Link>`.
2. Ganti dengan `<button>` yang memanggil fungsi hapus.
3. Tambahkan state `isDeleting` dan handler:

```tsx
const [isDeleting, setIsDeleting] = useState(false);

const handleDelete = async () => {
  setIsDeleting(true);
  try {
    await deleteWorker(worker.id);
    toast(`Worker "${worker.name}" berhasil dihapus`, "success");
    setDeleteDialog(false);
    router.push("/admin/workforce/workers");
  } catch {
    toast("Gagal menghapus worker", "error");
  } finally {
    setIsDeleting(false);
  }
};
```

4. Tambahkan import `deleteWorker` dari `@/lib/workforceApi` (pastikan fungsi itu ter-export di berkas itu — dicek di baris 584) dan `useToast` dari komponen toast yang dipakai `WorkersTable.tsx`.
5. Tombol konfirmasi memakai `disabled={isDeleting}` dan label "Menghapus..." saat `isDeleting` true.

- [ ] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.test.tsx"`
Expected: PASS — 2 test lulus.

- [ ] **Step 5: Lint**

Run: `cd frontend-next && npm run lint`
Expected: exit 0.

- [ ] **Step 6: Verifikasi lewat browser**

Buka `http://localhost:5001/admin/workforce/workers` → klik salah satu worker → klik "Hapus" → konfirmasi. Setelah konfirmasi, halaman kembali ke daftar worker dan worker hilang dari daftar.

Tambahkan juga satu inquiry/worker uji lewat API kalau perlu; JANGAN hapus worker nyata milik produksi — kalau data uji diperlukan, buat lewat API lalu hapus, dan catat id-nya.

- [ ] **Step 7: Commit**

```bash
git add "frontend-next/src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.tsx" "frontend-next/src/app/admin/(dashboard)/workforce/workers/[id]/WorkerDetail.test.tsx"
git commit -m "fix(workforce): hapus worker lewat API, bukan link ke route yang tak ada"
```

---

### Task 3: Halaman detail inquiry di panel admin

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/page.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.tsx`
- Modify: `frontend-next/src/lib/adminResources.ts` (tambah `getAdminInquiry`)
- Test: `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.test.tsx`

**Interfaces:**
- Consumes: `GET /api/inquiries/:id` dari Task 1 (backend harus sudah dibuild dan di-restart sebelum task ini diverifikasi). Interface `Inquiry` di `frontend-next/src/lib/adminResources.ts:144`. Komponen `PageHeader`, `Panel`, `Badge` dari `@/components/admin/ui`. `useToast` dari `@/components/admin/ToastProviderWrapper`. `adminFetch` dari `@/lib/adminApi.client` untuk aksi ubah status.
- Produces: `getAdminInquiry(id: string): Promise<Inquiry>` di `lib/adminResources.ts` (Server-side, memakai `adminFetch` dari `@/lib/adminApi`). Route `/admin/inquiries/[id]` yang menampilkan isi pesan lengkap dan aksi ubah status.

**Penting:** halaman ini adalah Server Component tipis (guard + ambil data) dengan komponen client terpisah — async client component tidak didukung React, dan `useSearchParams` yang salah akan merusak render.

- [ ] **Step 1: Tulis test yang gagal**

Buat `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.test.tsx`:

```tsx
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Detail inquiry.
 *
 * Tombol "Lihat" di Kotak Masuk menunjuk /admin/inquiries/:id. Route itu tak
 * pernah ada, jadi klik selalu 404. Test ini mengunci bahwa halaman detail
 * benar-benar menampilkan isi pesan dan punya aksi ubah status.
 */

const updateStatus = vi.fn();

const inquiryFixture = {
  id: "inq-1",
  name: "Budi Santoso",
  email: "budi@example.com",
  phone: "081234567890",
  service: "Konstruksi",
  message: "Mohon informasi biaya renovasi rumah.",
  status: "NEW" as const,
  marketingConsent: true,
  preferredChannel: "WHATSAPP" as const,
  createdAt: "2026-12-01T00:00:00.000Z",
};

vi.mock("@/lib/adminApi.client", () => ({
  adminFetch: (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      updateStatus(path, init);
      return Promise.resolve({ success: true, data: {} });
    }
    return Promise.resolve({ success: true, data: inquiryFixture });
  },
}));

vi.mock("@/components/admin/ToastProviderWrapper", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import { InquiryDetailClient } from "./InquiryDetailClient";

describe("InquiryDetailClient", () => {
  beforeEach(() => {
    updateStatus.mockReset();
  });

  test("menampilkan isi pesan lengkap dan data pengirim", () => {
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    expect(screen.getByText(/Mohon informasi biaya renovasi/)).toBeTruthy();
    expect(screen.getByText("budi@example.com")).toBeTruthy();
    expect(screen.getByText("081234567890")).toBeTruthy();
  });

  test("menampilkan aksi ubah status", () => {
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    expect(screen.getByRole("button", { name: /dihubungi/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /ditutup/i })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.test.tsx"`

Expected: FAIL — modul `./InquiryDetailClient` belum ada.

- [ ] **Step 3: Tambah fungsi baca di `lib/adminResources.ts`**

Tambahkan di `frontend-next/src/lib/adminResources.ts`, tepat setelah `getAdminInquiries`:

```ts
/**
 * Ambil satu inquiry untuk halaman detail.
 *
 * Backend menyediakan GET /api/inquiries/:id (endpoint baca; perubahan status
 * tetap lewat PATCH supaya jejak audit tak bisa dilewati).
 */
export async function getAdminInquiry(id: string): Promise<Inquiry> {
  const res = await adminFetch<{ data: Inquiry }>(`/inquiries/${id}`);
  return res.data;
}
```

Pastikan `adminFetch` di berkas itu di-import dari `@/lib/adminApi` (versi server). Kalau belum, tambahkan import itu.

- [ ] **Step 4: Buat komponen client**

Buat `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail, Phone, Tag, Clock } from "lucide-react";
import { adminFetch } from "@/lib/adminApi.client";
import { useToast } from "@/components/admin/ToastProviderWrapper";
import { PageHeader, Panel, Badge } from "@/components/admin/ui";
import type { Inquiry } from "@/lib/adminResources";

const STATUS_META: Record<string, { label: string; tone: "neutral" | "success" | "warning" | "info" }> = {
  NEW: { label: "Baru", tone: "info" },
  CONTACTED: { label: "Dihubungi", tone: "warning" },
  CLOSED: { label: "Ditutup", tone: "neutral" },
};

/**
 * Detail inquiry.
 *
 * Ubah status memakai PATCH /api/inquiries/:id/status supaya jejak audit
 * backend tetap tercatat.
 */
export function InquiryDetailClient({ inquiry }: { inquiry: Inquiry }) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState(inquiry.status);

  const changeStatus = (next: Inquiry["status"]) => {
    startTransition(async () => {
      try {
        await adminFetch(`/inquiries/${inquiry.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: next }),
        });
        setStatus(next);
        toast(`Status pesan diubah menjadi "${STATUS_META[next].label}"`, "success");
        router.refresh();
      } catch {
        toast("Gagal mengubah status pesan", "error");
      }
    });
  };

  const meta = STATUS_META[status] ?? { label: status, tone: "neutral" as const };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Kotak Masuk"
        title={inquiry.name}
        description={`Pesan masuk pada ${new Date(inquiry.createdAt).toLocaleString("id-ID")}`}
        actions={<Badge tone={meta.tone}>{meta.label}</Badge>}
      />

      <Panel title="Detail Pengirim">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center gap-2 text-sm text-charcoal-300"><Mail size={15} className="text-charcoal-500" /> {inquiry.email}</div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300"><Phone size={15} className="text-charcoal-500" /> {inquiry.phone ?? "-"}</div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300"><Tag size={15} className="text-charcoal-500" /> {inquiry.service ?? "-"}</div>
          <div className="flex items-center gap-2 text-sm text-charcoal-300"><Clock size={15} className="text-charcoal-500" /> {inquiry.preferredChannel ?? "-"}</div>
        </dl>
      </Panel>

      <Panel title="Isi Pesan">
        <p className="whitespace-pre-wrap text-sm leading-7 text-charcoal-200">{inquiry.message}</p>
      </Panel>

      <div className="flex flex-wrap gap-2">
        <button disabled={isPending || status === "CONTACTED"} onClick={() => changeStatus("CONTACTED")}
          className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-200 disabled:opacity-50">
          Tandai Dihubungi
        </button>
        <button disabled={isPending || status === "CLOSED"} onClick={() => changeStatus("CLOSED")}
          className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-charcoal-300 disabled:opacity-50">
          Tandai Ditutup
        </button>
      </div>
    </div>
  );
}
```

**Penting:** `Badge` dan `Panel` di `@/components/admin/ui` bisa punya nama prop berbeda (`title` vs `heading`). Baca `frontend-next/src/components/admin/ui.tsx` lebih dulu dan sesuaikan prop-nya. Yang WAJIB: komponen memakai `adminFetch` dari `@/lib/adminApi.client` (bukan `@/lib/adminApi`) karena ini Client Component.

- [ ] **Step 5: Buat halaman server**

Buat `frontend-next/src/app/admin/(dashboard)/inquiries/[id]/page.tsx`:

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminRole } from "@/lib/adminApi";
import { getAdminInquiry } from "@/lib/adminResources";
import { InquiryDetailClient } from "./InquiryDetailClient";

export const metadata: Metadata = { title: "Detail Pesan" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function InquiryDetailPage({ params }: Props) {
  await requireAdminRole("ADMIN", "EDITOR");

  const { id } = await params;

  let inquiry;
  try {
    inquiry = await getAdminInquiry(id);
  } catch {
    // Inquiry tak ada = 404 yang wajar. Galat lain (backend mati, token
    // kedaluwarsa) dibiarkan naik ke error boundary supaya admin melihat
    // "Gagal memuat halaman" beserta kode digestnya.
    notFound();
  }

  return <InquiryDetailClient inquiry={inquiry} />;
}
```

- [ ] **Step 6: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/admin/(dashboard)/inquiries/[id]/InquiryDetailClient.test.tsx"`

Expected: PASS — 2 test lulus.

- [ ] **Step 7: Lint dan build**

Run: `cd frontend-next && npm run lint` → exit 0.

Run: `cd frontend-next && npx next build > build-task3.log 2>&1; echo "EXIT=$?"` → `EXIT=0` dan `.next/BUILD_ID` berubah. Hapus `build-task3.log` setelah dipakai.

- [ ] **Step 8: Verifikasi lewat HTTP nyata dan browser**

Dengan cookie `admin_access` yang valid: `GET /admin/inquiries/<id>` → 200 dan badan HTML memuat isi pesan.

Lewat browser: `/admin/inquiries` → klik "Lihat" pada satu baris → halaman detail terbuka (bukan 404) → klik "Tandai Dihubungi" → badge status berubah menjadi "Dihubungi".

PENTING — 404 vs error boundary harus berbeda. `GET /admin/inquiries/id-hilang-xyz` harus menampilkan halaman "Halaman ini belum tersedia" (404), BUKAN "Gagal memuat halaman" (error boundary). Kalau yang muncul "Gagal memuat halaman", berarti `notFound()` tidak pernah terpanggil — consequence-nya admin salah mendiagnosis backend yang sebenarnya sehat sebagai mati. Verifikasi: badan HTML memuat "belum tersedia" dan TIDAK memuat "Gagal memuat halaman".

- [ ] **Step 9: Commit**

```bash
git add "frontend-next/src/app/admin/(dashboard)/inquiries/[id]" frontend-next/src/lib/adminResources.ts
git commit -m "feat(inquiries): tambah halaman detail pesan masuk"
```

---


---

### Task 4: Halaman Peta Situs publik

**Files:**
- Create: `frontend-next/src/app/(public)/sitemap/page.tsx`
- Create: `frontend-next/src/app/(public)/sitemap/page.test.tsx`
- Modify: `frontend-next/src/components/layout/EnhancedFooter.tsx` (hanya jika tautannya belum `/sitemap`)

**Interfaces:**
- Consumes: `getSitemapEntries()` dari `@/lib/seo` → mengembalikan `SitemapEntry[]` dengan bentuk `{ slug, type, updatedAt, publishedAt }` (lihat `frontend-next/src/lib/seo.ts:76`). `getIndexableCatalogEntries()` → katalog layanan/proyek. `getSeoConfig()` → `{ siteUrl, allowIndexing }`.
- Produces: route publik `/sitemap` yang merender daftar halaman publik, dikelompokkan per seksi.

**Fakta penting (sudah diverifikasi):** `app/sitemap.ts` adalah **metadata route** Next.js → ia melayani `/sitemap.xml`, bukan `/sitemap`. Karena itu halaman `/sitemap` harus dibuat sebagai route biasa. Daftar halaman di `app/sitemap.ts` disusun dari tiga sumber: `STATIC_ROUTES` (konstanta lokal di berkas itu), `getSitemapEntries()` (artikel journal per `slug`), dan `getIndexableCatalogEntries()` (produk → `/services/{slug}` dan `/projects/{slug}`).

- [ ] **Step 1: Tulis test yang gagal**

Buat `frontend-next/src/app/(public)/sitemap/page.test.tsx`:

```tsx
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Peta situs publik.
 *
 * Footer menaut "Peta Situs" ke /sitemap, tapi sebelumnya hanya ada metadata
 * route /sitemap.xml — jadi tautan footer selalu 404. Test ini mengunci bahwa
 * halaman /sitemap ada dan memuat tautan halaman publik.
 */

vi.mock("@/lib/seo", () => ({
  getSitemapEntries: async () => [
    { slug: "renovasi-rumah", type: "POST" as const, updatedAt: "2026-12-01T00:00:00.000Z", publishedAt: "2026-12-01T00:00:00.000Z" },
  ],
  getIndexableCatalogEntries: async () => [
    { slug: "sanata-services", title: "SANATA Services", type: "PRODUCT" as const, updatedAt: "2026-12-01T00:00:00.000Z" },
  ],
  getSeoConfig: async () => ({ siteUrl: "https://sanatagroup.id", allowIndexing: true }),
}));

import SitemapPage from "./page";

describe("halaman Peta Situs", () => {
  test("merender tautan ke halaman statis, artikel, layanan, dan proyek", async () => {
    const ui = await SitemapPage();
    render(ui);

    expect(screen.getByText(/peta situs/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About Us" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "renovasi-rumah" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "SANATA Services" })).toBeTruthy();
  });
});
```

**Penting:** nama export dan bentuk data dari `@/lib/seo` WAJIB dicek di `frontend-next/src/lib/seo.ts` lebih dulu. Mock di atas memakai `getSitemapEntries`, `getIndexableCatalogEntries`, dan `getSeoConfig` — pastikan ketiganya benar-benar di-export dan bentuk kembalannya sesuai. Kalau berbeda, sesuaikan mock DAN assertion dengan bentuk yang SEBENARNYA.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/(public)/sitemap/page.test.tsx"`

Expected: FAIL — modul `./page` belum ada.

- [ ] **Step 3: Buat halaman peta situs**

Buat `frontend-next/src/app/(public)/sitemap/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { getIndexableCatalogEntries, getSitemapEntries } from "@/lib/seo";

export const metadata: Metadata = { title: "Peta Situs", description: "Daftar seluruh halaman yang tersedia di situs SANATA GROUP." };

/** Halaman statis — cerminan `STATIC_ROUTES` di `app/sitemap.ts`. */
const STATIC_PATHS: { path: string; label: string }[] = [
  { path: "/", label: "Beranda" },
  { path: "/about", label: "About Us" },
  { path: "/services", label: "Layanan" },
  { path: "/projects", label: "Proyek" },
  { path: "/process", label: "Proses" },
  { path: "/journal", label: "Journal" },
  { path: "/clients", label: "Sektor Klien" },
  { path: "/testimonials", label: "Testimonial" },
  { path: "/gallery", label: "Galeri" },
  { path: "/career", label: "Karier" },
  { path: "/faq", label: "FAQ" },
  { path: "/contact", label: "Kontak" },
  { path: "/privacy", label: "Privasi" },
  { path: "/terms", label: "Syarat & Ketentuan" },
];

export default async function SitemapPage() {
  const [contents, products] = await Promise.all([getSitemapEntries(), getIndexableCatalogEntries()]);

  const sections = [
    { title: "Halaman", links: STATIC_PATHS.map((i) => ({ href: i.path, label: i.label })) },
    { title: "Journal", links: contents.map((i) => ({ href: `/journal/${i.slug}`, label: i.slug })) },
    { title: "Layanan", links: products.map((i) => ({ href: `/services/${i.slug}`, label: i.title ?? i.slug })) },
    { title: "Proyek", links: products.map((i) => ({ href: `/projects/${i.slug}`, label: i.title ?? i.slug })) },
  ].filter((s) => s.links.length > 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6 lg:px-8">
      <p className="text-xs uppercase tracking-[0.28em] text-desert-400">Navigasi</p>
      <h1 className="mt-3 text-3xl font-semibold uppercase tracking-[0.08em] text-white sm:text-4xl">Peta Situs</h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-charcoal-300">
        Daftar lengkap halaman yang tersedia di SANATA GROUP. Gunakan menu di atas atau tautan di bawah untuk menjelajah situs.
      </p>
      <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="font-accent text-[10px] font-semibold uppercase tracking-[0.22em] text-charcoal-500">{section.title}</h2>
            <ul className="mt-3 space-y-2">
              {section.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-charcoal-200 transition hover:text-desert-300">{link.label}</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
```

**Penting:** nama field katalog (`slug`, `title`) WAJIB dicek di `frontend-next/src/lib/seo.ts` pada fungsi `getIndexableCatalogEntries`. Kalau katalog tidak punya `title`, pakai `slug` untuk label dan sesuaikan assertion test.

- [ ] **Step 4: Pastikan link footer mengarah ke `/sitemap`**

Bacalah `frontend-next/src/components/layout/EnhancedFooter.tsx` baris 36 dan 196. Keduanya harus menunjuk `/sitemap` (bukan `/sitemap.xml` atau `/sitemap/`). Kalau sudah benar, TIDAK ada perubahan pada berkas ini dan jangan sentuh — cukup konfirmasi lewat `grep -n '"/sitemap' frontend-next/src/components/layout/EnhancedFooter.tsx`.

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/(public)/sitemap/page.test.tsx"`

Expected: PASS — 1 test lulus.

- [ ] **Step 6: Lint dan verifikasi HTTP**

Run: `cd frontend-next && npm run lint` → exit 0.

Run: `curl -s -o NUL -w "%{http_code}" http://localhost:5001/sitemap` → `200` (bukan 404).

Lewat browser: buka `http://localhost:5001/`, klik "Peta Situs" di footer → halaman terbuka, bukan 404.

- [ ] **Step 7: Commit**

```bash
git add "frontend-next/src/app/(public)/sitemap"
git commit -m "feat(public): tambah halaman peta situs untuk tautan footer"
```

---

### Task 5: Tombol cari, toggle tema, dan penanda menu aktif di header publik

**Files:**
- Modify: `frontend-next/src/components/layout/EnhancedHeader.tsx`
- Modify: `frontend-next/src/app/globals.css`
- Test: `frontend-next/src/components/layout/EnhancedHeader.test.tsx`

**Interfaces:**
- Consumes: `usePathname` dari `next/navigation`. `Link` dari `next/link`. Token warna `--color-charcoal-*` dan `--color-desert-*` yang sudah didefinisikan di `frontend-next/src/app/globals.css` (baris 10-40). `darkMode: "class"` sudah diset di `frontend-next/tailwind.config.ts`.
- Produces: `EnhancedHeader` yang (a) tombol cari membuka panel pencarian berisi daftar halaman publik yang bisa diklik, (b) tombol tema benar-benar mengubah tampilan lewat kelas `dark` pada `<html>`, (c) item menu aktif ditandai `aria-current="page"`.

**Pola acuan:** `frontend-next/src/app/client/(app)/layout.tsx:42-77` sudah punya `useTheme()` yang bekerja — ia memakai `data-theme` + `localStorage`. Untuk header publik dipakai pendekatan `darkMode: "class"` (kelas `dark` di `<html>`) karena Tailwind v4 di repo ini dikonfigurasi dengan `darkMode: "class"`, dan `.public-theme` sudah punya blok styling sendiri di `globals.css:137`.

- [ ] **Step 1: Tulis test yang gagal**

Buat `frontend-next/src/components/layout/EnhancedHeader.test.tsx`:

```tsx
import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Header publik.
 *
 * Dua tombol di header ini sebelumnya mati: tombol cari tidak punya
 * onClick sama sekali, dan tombol tema hanya mengubah state lokal tanpa
 * pernah menyentuh dokumen — jadi "Mode Terang" tak mengubah apa pun.
 * Test ini mengunci bahwa keduanya benar-benar bekerja.
 */

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("@/components/ui/Logo", () => ({
  Logo: () => <div>logo</div>,
  TAGLINE: "tagline",
}));

import { EnhancedHeader } from "./EnhancedHeader";

describe("EnhancedHeader", () => {
  beforeEach(() => {
    pathname = "/";
    document.documentElement.classList.remove("dark");
    window.localStorage.clear();
  });

  test("tombol cari membuka panel berisi tautan halaman publik", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    await user.click(screen.getByRole("button", { name: /cari/i }));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("link", { name: /about/i })).toBeTruthy();
  });

  test("tombol tema menambahkan kelas dark pada elemen html", async () => {
    const user = userEvent.setup();
    render(<EnhancedHeader />);

    const toggle = screen.getByRole("button", { name: /mode terang|toggle theme/i });
    await user.click(toggle);

    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  test("item menu halaman aktif ditandai aria-current", () => {
    pathname = "/about";
    render(<EnhancedHeader />);

    const active = document.querySelector('a[aria-current="page"]');
    expect(active?.getAttribute("href")).toBe("/about");
  });
});
```

**Penting:** nama export `Logo` dan `TAGLINE` dari `@/components/ui/Logo` WAJIB dicek sebelum menulis mock. Kalau `TAGLINE` tidak di-export, hapus dari mock.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/components/layout/EnhancedHeader.test.tsx"`

Expected: FAIL — tombol cari tak punya nama yang bisa dicari, tombol tema tak mengubah `documentElement`, dan tak ada `aria-current`.

- [ ] **Step 3: Tambahkan state dan handler di `EnhancedHeader.tsx`**

3a. Tambahkan import di bagian atas berkas:

```tsx
import { usePathname } from "next/navigation";
```

3b. Tambahkan state di dalam komponen `EnhancedHeader`:

```tsx
const pathname = usePathname();
const [searchOpen, setSearchOpen] = useState(false);
const [query, setQuery] = useState("");
const [theme, setTheme] = useState<"dark" | "light">("dark");
```

3c. Ganti fungsi `toggleTheme` yang lama dengan versi yang benar-benar mengubah dokumen:

```tsx
/**
 * Ganti tema terang/gelap.
 *
 * Versi lama hanya mengubah state lokal — ikon berubah tapi tampilan tidak,
 * sehingga tombol terlihat rusak. Tailwind di repo ini memakai
 * `darkMode: "class"`, jadi kelas `dark` harus benar-benar menempel pada
 * elemen <html>.
 */
const toggleTheme = () => {
  setTheme((prev) => {
    const next = prev === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("public_theme", next);
    return next;
  });
};
```

3d. Tambahkan `useEffect` yang memulihkan tema tersimpan saat mount:

```tsx
// Pulihkan tema pilihan pengunjung. Tanpa ini, pilihan tema hilang tiap
// halaman dimuat ulang meskipun tombolnya sendiri berfungsi.
useEffect(() => {
  const stored = window.localStorage.getItem("public_theme");
  if (stored === "light" || stored === "dark") {
    setTheme(stored);
    document.documentElement.classList.toggle("dark", stored === "dark");
  }
}, []);
```

3e. Tambahkan konstanta daftar halaman publik yang bisa dicari, dekat `mainNav`:

```tsx
/** Halaman publik yang bisa dicari lewat tombol cari di header. */
const SEARCHABLE_PAGES: { label: string; href: string }[] = [
  { label: "About Us", href: "/about" },
  { label: "Layanan SANATA", href: "/services/sanata" },
  { label: "Layanan RUMAMESRA", href: "/services/rumamesra" },
  { label: "Proyek", href: "/projects" },
  { label: "Proses", href: "/process" },
  { label: "Karier", href: "/career" },
  { label: "Journal", href: "/journal" },
  { label: "Testimonial", href: "/testimonials" },
  { label: "FAQ", href: "/faq" },
  { label: "Galeri", href: "/gallery" },
  { label: "Sektor Klien", href: "/clients" },
  { label: "Kontak", href: "/contact" },
];
```

3f. Tambahkan penanda menu aktif. Untuk setiap `Link` di `mainNav` dan `moreNav`, tambahkan `aria-current` dan gaya aktif:

```tsx
const isActive = (href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
```

Pada `Link` desktop (sekitar baris 175-181) ubah menjadi:

```tsx
<Link
  key={item.label}
  href={item.href ?? "#"}
  aria-current={isActive(item.href ?? "") ? "page" : undefined}
  className={cn(
    "rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition hover:bg-white/5 hover:text-white",
    isActive(item.href ?? "") ? "bg-white/10 text-white" : "text-charcoal-200"
  )}
>
  {item.label}
</Link>
```

Ulangi pola yang sama untuk `Link` di dropdown "Lainnya" (sekitar baris 216) dan untuk `Link` di menu mobile (sekitar baris 288 dan 348).

3g. Ganti tombol cari yang mati dengan tombol yang membuka panel:

```tsx
<button
  onClick={() => setSearchOpen(true)}
  aria-label="Cari halaman"
  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-charcoal-200 transition hover:bg-white/10 hover:text-white"
>
  <Search size={18} />
</button>
```

3h. Tambahkan panel pencarian di dalam JSX, tepat sebelum `</motion.header>`:

```tsx
<AnimatePresence>
  {searchOpen && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 px-4 pt-24 backdrop-blur-sm"
      onClick={() => setSearchOpen(false)}
    >
      <motion.div
        role="dialog"
        aria-label="Cari halaman"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12181B] p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari halaman…"
          aria-label="Kata kunci pencarian"
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none"
        />
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto">
          {SEARCHABLE_PAGES.filter((page) => page.label.toLowerCase().includes(query.trim().toLowerCase())).map((page) => (
            <li key={page.href}>
              <Link href={page.href} onClick={() => setSearchOpen(false)}
                className="block rounded-xl px-3 py-2.5 text-sm text-charcoal-200 transition hover:bg-white/5 hover:text-white">
                {page.label}
              </Link>
            </li>
          ))}
        </ul>
      </motion.div>
    </motion.div>
  )}
</AnimatePresence>
```

**Penting:** `motion.div` adalah Client Component dan `EnhancedHeader` sudah `"use client"` — tidak perlu directive tambahan.

- [ ] **Step 4: Tambahkan gaya `.dark` untuk situs publik**

Di `frontend-next/src/app/globals.css`, tambahkan blok `.dark` yang menimpa token tema. Lihat blok `.public-theme` yang sudah ada (baris 137) dan tambahkan blok kembar untuk `.dark` di bawahnya:

```css
/*
 * Mode terang untuk situs publik.
 *
 * Tanpa blok ini, tombol "Mode Terang" di header publik hanya mengubah ikon
 * tanpa mengubah tampilan — kelas `dark` harus ada isinya karena Tailwind
 * di repo ini dikonfigurasi `darkMode: "class"`.
 */
.dark .public-theme {
  --color-charcoal-900: #F4F6F7;
  --color-charcoal-800: #E8ECED;
  --color-charcoal-700: #D5DBDD;
  --color-charcoal-600: #C8CED0;
  --color-charcoal-500: #6C848A;
  --color-charcoal-400: #3E5F67;
  --color-charcoal-300: #2C3A40;
  --color-charcoal-200: #20282C;
  --color-charcoal-100: #192023;
}
```

Baca dulu blok `.public-theme` yang ada di `globals.css` untuk memastikan nama token yang ditimpa benar-benar dipakai di sana.

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/components/layout/EnhancedHeader.test.tsx"`

Expected: PASS — 3 test lulus.

- [ ] **Step 6: Lint dan build**

Run: `cd frontend-next && npm run lint` → exit 0.

Run: `cd frontend-next && npx next build > build-task5.log 2>&1; echo "EXIT=$?"` → `EXIT=0` dan `.next/BUILD_ID` berubah. Hapus `build-task5.log` setelah dipakai.

- [ ] **Step 7: Verifikasi lewat browser**

1. Buka `http://localhost:5001/`. Klik tombol cari → panel terbuka → ketik "jour" → hanya tautan Journal yang tersisa → klik → halaman Journal terbuka.
2. Klik tombol tema → `document.documentElement.classList` memuat `dark` → latar halaman berubah menjadi terang (verifikasi lewat `getComputedStyle(document.body).backgroundColor` SEBELUM dan SESUDAH klik; nilainya harus berbeda).
3. Buka `http://localhost:5001/about` → item "About Us" di header punya `aria-current="page"`.

**Penting (browser):** sebelum mengukur tampilan, panggil `cdp("Page.bringToFront")` dan `cdp("Emulation.setFocusEmulationEnabled", enabled=True)` — transisi CSS ter-pause saat tab tak terlihat dan `getComputedStyle` mengembalikan nilai lama.

- [ ] **Step 8: Commit**

```bash
git add frontend-next/src/components/layout/EnhancedHeader.tsx frontend-next/src/app/globals.css frontend-next/src/components/layout/EnhancedHeader.test.tsx
git commit -m "fix(public): hidupkan tombol cari dan mode terang di header"
```

---

### Task 6: Entri sidebar untuk Peminjaman Alat dan tautan detail QC

**Files:**
- Modify: `frontend-next/src/components/admin/navRegistry.ts`
- Modify: `frontend-next/src/components/admin/navRegistry.test.ts`
- Modify: `frontend-next/src/app/admin/(dashboard)/workforce/qc/page.tsx` (atau komponen list QC yang sebenarnya) — hanya kalau belum ada tautan ke detail QC

**Interfaces:**
- Consumes: `navGroups`, `NavItem` dari `frontend-next/src/components/admin/navRegistry.ts`. Ikon dari `lucide-react` (`PackageCheck` atau `HandCoins` untuk peminjaman — cek nama ikon yang benar-benar ada di lucide-react versi repo ini sebelum memakai).
- Produces: entri baru `href: "/admin/workforce/loans"` di grup "SANTRA" dan `href: "/admin/qc/{id}"` yang bisa dijangkau dari halaman daftar QC.

**Penting:** `navRegistry.ts` adalah SATU-SATUNYA sumber definisi menu admin — sidebar desktop, drawer mobile, dan command palette semuanya membacanya. Menambah entri di sini otomatis menambahkannya di ketiga tempat.

**Catatan audit:** `/admin/workforce/loans` (Peminjaman Alat) dan `/admin/qc/[id]` sudah ada, sudah berfungsi (HTTP 200), tapi tidak punya entri menu — keduanya hanya terjangkau lewat link di dalam halaman lain.

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di `frontend-next/src/components/admin/navRegistry.test.ts`, di dalam blok `describe("navRegistry", ...)`:

```ts
  test("memuat entri Peminjaman Alat dan detail QC yang punya halaman", () => {
    const peminjaman = findNavHref("/admin/workforce/loans");
    expect(peminjaman).toBeDefined();
    expect(peminjaman?.label).toBe("Peminjaman Alat");

    // Detail QC punya halaman (/admin/qc/:id) tapi tak bisa dijangkau
    // dari daftar QC — tanpa tautan di situ, halaman itu effectively mati.
    expect(findNavHref("/admin/qc")).toBeUndefined();
  });
```

**Penting:** assertion `findNavHref("/admin/qc")` bernilai `undefined` mengunci bahwa detail QC TIDAK masuk sidebar (detail = halaman turunan, bukan menu utama) — yang diuji adalah keberadaan tautan dari daftar QC, diuji di Task berikutnya lewat file test QC.

Tambahkan juga test berikut untuk memastikan halaman QC punya tautan detail:

```ts
  test("halaman QC punya tautan ke detail QC", () => {
    expect(qcPageContainsDetailLink).toBe(true);
  });
```

Implementasikan `qcPageContainsDetailLink` dengan membaca isi berkas sumber secara statis di dalam test:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

const qcSource = readFileSync(
  join(process.cwd(), "src/app/admin/(dashboard)/workforce/qc", "QcList.tsx"),
  "utf-8"
);
const qcPageContainsDetailLink = /href=\{`\/admin\/qc\/\$\{[^}]+\}`\}/.test(qcSource);
```

**Penting:** nama berkas list QC WAJIB dicek lebih dulu — cari dengan `ls frontend-next/src/app/admin/(dashboard)/workforce/qc/`. Sesuaikan nama berkasnya dan pola regex dengan kode yang BENDAH.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/components/admin/navRegistry.test.ts`

Expected: FAIL — `findNavHref("/admin/workforce/loans")` mengembalikan `undefined`.

- [ ] **Step 3: Tambahkan entri Peminjaman Alat ke registry**

Di `frontend-next/src/components/admin/navRegistry.ts`, di dalam grup `"SANTRA"`, tambahkan entri setelah `"Tools & Inventory"`:

```ts
      {
        href: "/admin/workforce/loans",
        label: "Peminjaman Alat",
        icon: HandCoins,
        keywords: "peminjaman loans alat pinjam weiß",
      },
```

Tambahkan import ikon di bagian atas berkas, di blok import `lucide-react`:

```ts
  HandCoins,
```

**Penting:** pastikan `HandCoins` benar-benar ada di versi lucide-react repo ini (`grep -rn "HandCoins" frontend-next/node_modules/lucide-react/dist/lucide-react.d.ts`). Kalau tidak ada, pilih ikon lain yang ada, misalnya `PackageCheck` atau `ClipboardList`.

- [ ] **Step 4: Pastikan halaman daftar QC punya tautan ke detail**

Cari list QC di `frontend-next/src/app/admin/(dashboard)/workforce/qc/`. Kalau tabelnya sudah punya kolom aksi dengan tautan ke `/admin/qc/${id}`, Task ini sudah terpenuhi — jangan ubah apa-apa dan catat di laporan. Kalau belum ada, tambahkan tautan di dalam sel aksi:

```tsx
<Link
  href={`/admin/qc/${record.id}`}
  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-charcoal-300 transition hover:border-desert-400/30 hover:text-desert-400"
>
  Lihat
</Link>
```

**Penting:** nama variabel baris (`record`, `item`, `qc`) dan nama komponen list QC WAJIB dibaca dari berkas aslinya — jangan menebak. `Link` harus sudah di-import di berkas itu; kalau belum, tambahkan `import Link from "next/link";`.

- [ ] **Step 5: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run src/components/admin/navRegistry.test.ts`

Expected: PASS — semua test lulus.

- [ ] **Step 6: Lint dan verifikasi browser**

Run: `cd frontend-next && npm run lint` → exit 0.

Lewat browser: buka `http://localhost:5001/admin/workforce` → grup SANTRA memuat entri "Peminjaman Alat" → klik → halaman Peminjaman Alat terbuka (bukan 404). Buka juga `http://localhost:5001/admin/workforce/qc` → klik "Lihat" pada satu baris → halaman detail QC terbuka.

- [ ] **Step 7: Commit**

```bash
git add frontend-next/src/components/admin/navRegistry.ts frontend-next/src/components/admin/navRegistry.test.ts
git commit -m "feat(admin): tambah menu peminjaman alat dan tautan detail QC"
```

**Catatan:** berkas `navRegistry.test.ts` DIMILIKI oleh agen ini saja. Kalau ada agen lain yang menyentuh berkas ini secara paralel, tunggu sampai selesai.

---

### Task 7: Pintu masuk pendaftaran akun klien

**Files:**
- Modify: `frontend-next/src/app/client/(auth)/login/page.tsx`
- Test: `frontend-next/src/app/client/(auth)/login/page.test.tsx`

**Interfaces:**
- Consumes: `Link` dari `next/link` (sudah di-import di berkas). Kunci `register` dari `@/lib/clientPortal` (backend punya `POST /api/client/register` — sudah diverifikasi 200).
- Produces: tautan "Belum punya akun? Daftar" di halaman login klien yang menunjuk `/client/register`.

**Catatan audit:** `/client/register` ada dan berfungsi (HTTP 200) tapi tak punya pintu masuk dari UI mana pun — satu-satunya cara mencapainya adalah mengetik URL. Halaman `/client/reset-password` SENGAJA tak diberi tautan UI karena dibuka dari tautan email; itu perilaku yang benar dan tidak boleh diubah.

- [ ] **Step 1: Tulis test yang gagal**

Buat `frontend-next/src/app/client/(auth)/login/page.test.tsx`:

```tsx
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Halaman login portal klien.
 *
 * Halaman /client/register ada dan berfungsi, tapi sebelumnya tak punya
 * pintu masuk dari halaman login — satu-satunya cara mencapainya adalah
 * mengetik URL. Test ini mengunci bahwa tautan pendaftaran ada.
 */

vi.mock("@/lib/clientPortal", () => ({
  login: vi.fn(),
}));

import LoginPage from "./page";

describe("halaman login klien", () => {
  test("menyediakan tautan pendaftaran akun", () => {
    render(<LoginPage />);

    const link = screen.getByRole("link", { name: /daftar/i });
    expect(link.getAttribute("href")).toBe("/client/register");
  });
});
```

**Penting:** nama export default komponen login WAJIB dicek — kalau berkasnya men-export `LoginForm` atau named export lain, sesuaikan import test. `vi` juga harus di-import dari `vitest`.

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/client/(auth)/login/page.test.tsx"`

Expected: FAIL — link "Daftar" tidak ditemukan.

- [ ] **Step 3: Tambahkan tautan pendaftaran**

Di `frontend-next/src/app/client/(auth)/login/page.tsx`, tambahkan blok ini tepat SEBELUM link "← Kembali ke Beranda":

```tsx
          {/* Pendaftaran akun — tanpa tautan ini, halaman /client/register
              hanya bisa dicapai dengan mengetik URL. */}
          <div className="mt-4 text-center">
            <Link
              href="/client/register"
              className="text-xs uppercase tracking-[0.15em] text-charcoal-400 transition-colors hover:text-desert-400"
            >
              Belum punya akun? Daftar
            </Link>
          </div>
```

- [ ] **Step 4: Jalankan test untuk memastikan lulus**

Run: `cd frontend-next && ../node_modules/.bin/vitest run "src/app/client/(auth)/login/page.test.tsx"`

Expected: PASS — 1 test lulus.

- [ ] **Step 5: Lint dan verifikasi browser**

Run: `cd frontend-next && npm run lint` → exit 0.

Lewat browser: buka `http://localhost:5001/client/login` → tautan "Belum punya akun? Daftar" terlihat → klik → halaman pendaftaran terbuka (bukan 404).

- [ ] **Step 6: Commit**

```bash
git add "frontend-next/src/app/client/(auth)/login/page.tsx" "frontend-next/src/app/client/(auth)/login/page.test.tsx"
git commit -m "feat(client): tambah pintu masuk pendaftaran akun di halaman login"
```

---

### Task 8: Hapus komponen layout mati dan verifikasi akhir menyeluruh

**Files:**
- Delete: `frontend-next/src/components/layout/SanataHeader.tsx`
- Delete: `frontend-next/src/components/layout/SanataFooter.tsx`
- Delete: `frontend-next/src/components/layout/Header.tsx`
- Delete: `frontend-next/src/components/layout/Footer.tsx`
- Modify: `frontend-next/src/components/admin/navRegistry.test.ts` (hanya bila ada test yang menyebut komponen mati)

**Interfaces:**
- Consumes: `EnhancedFooter` yang di-re-export sebagai `Footer` dari `frontend-next/src/components/layout/EnhancedFooter.tsx:207`.
- Produces: tak ada file yang mengekspor `Footer` sebagai modul tersendiri lagi; import `Footer` dari `@/components/layout/EnhancedFooter` tetap valid.

**Penting:** keempat berkas ini terbukti punya ZERO import di seluruh `frontend-next/src` (diverifikasi lewat grep pada audit). Keempatnya menduplikasi header/footer publik dan membuat developer salah mengira mana yang dipakai. `Footer.tsx` memuat tautan `/services` yang tak pernah dipakai.

**Sebelum menghapus**, jalankan:
```
cd frontend-next && grep -rn "layout/SanataHeader\|layout/SanataFooter\|layout/Header\"\|layout/Footer\"" src
```
Kalau ada hasil, JANGAN hapus berkas itu — perbaiki Task yang relevan.

- [ ] **Step 1: Konfirmasi nol import**

Run: `cd frontend-next && grep -rn "components/layout/SanataHeader\|components/layout/SanataFooter\|components/layout/Header\|components/layout/Footer" src`

Expected: tanpa hasil. Kalau ada hasil, STOP dan laporkan — jangan hapus.

- [ ] **Step 2: Hapus keempat berkas**

Run:
```bash
cd frontend-next && git rm src/components/layout/SanataHeader.tsx src/components/layout/SanataFooter.tsx src/components/layout/Header.tsx src/components/layout/Footer.tsx
```

- [ ] **Step 3: Pastikan tak ada import rusak**

Run: `cd frontend-next && npx tsc --noEmit 2>&1 | grep -v "\.next/types/validator" | head -20`

Expected: tanpa error yang menyebut file yang dihapus.

**Catatan:** error `TS2344` pada `.next/types/validator.ts` adalah artefak generated Next.js, bukan regresi — abaikan.

- [ ] **Step 4: Lint dan build**

Run: `cd frontend-next && npm run lint` → exit 0.

Run: `cd frontend-next && npx next build > build-task8.log 2>&1; echo "EXIT=$?"` → `EXIT=0` dan `.next/BUILD_ID` berubah. Hapus `build-task8.log` setelah dipakai.

- [ ] **Step 5: Verifikasi akhir menyeluruh**

Jalankan skrip verifikasi berikut (bukan file di repo — jalankan sekali lewat Python di terminal, jangan menyimpan berkasnya):

1. Ambil token: `POST http://localhost:5000/api/auth/login` dengan `{"email":"admin@sanatagroup.id","password":"admin123"}`.
2. Untuk setiap href di `navRegistry.ts` plus daftar sub-halaman (`/admin/signatories`, `/admin/workforce/loans`, `/admin/referensi-harga/{compare,jadwal,new,online,trend,wilayah}`, `/admin/social-topics/{jadwal,konstruksi}`, `/admin/rab/{new,import,multi-schedule}`, `/admin/quotations/new`, `/admin/marketing/campaigns/new`, `/admin/workforce/{workers,qc,tools,assessments,assignments,executions,method-statements,qc-templates}/new`), panggil dengan header `Cookie: admin_access=<token>` dan catat status.
3. Untuk setiap route publik (`/`, `/about`, `/career`, `/clients`, `/contact`, `/faq`, `/gallery`, `/journal`, `/privacy`, `/process`, `/projects`, `/services`, `/services/sanata`, `/services/rumamesra`, `/terms`, `/testimonials`, `/sitemap`, `/sitemap.xml`, `/robots.txt`, `/client/login`, `/client/register`, `/under-construction`), panggil tanpa token dan catat status.
4. Untuk setiap halaman detail (ambil id nyata dari `GET /api/rab`, `/api/quotations`, `/api/workforce/qc`, `/api/workforce/workers`, `/api/harga-referensi`), panggil URL detailnya.

Expected: SEMUA status 200. Tandai 429 sebagai `LIMITER` (bukan gagal) — kalau muncul, restart backend lalu ulangi.

- [ ] **Step 6: Verifikasi lewat browser untuk perbaikan yang menyentuh UI**

1. `/admin/workforce/workers` → buka satu worker → klik "Hapus" → konfirmasi → kembali ke daftar worker.
2. `/admin/inquiries` → klik "Lihat" → halaman detail terbuka → ubah status → badge berubah.
3. `/` → klik tombol cari → panel terbuka → ketik "jour" → tautan Journal → klik → halaman Journal.
4. `/` → klik tombol tema → `documentElement` punya kelas `dark` → `getComputedStyle(document.body).backgroundColor` BERUBAH.
5. `/about` → item "About Us" punya `aria-current="page"`.
6. `/` → klik "Peta Situs" di footer → halaman peta situs terbuka (bukan 404).
7. `/client/login` → klik "Belum punya akun? Daftar" → halaman pendaftaran terbuka.

**Penting (browser):** panggil `cdp("Page.bringToFront")` + `cdp("Emulation.setFocusEmulationEnabled", enabled=True)` sebelum mengukur tampilan atau menguji elemen streamed Next.js.

- [ ] **Step 7: Pastikan tak ada artefak tersisa**

Run: `cd /d/laragon/www/sanata && git status --short`

Expected: hanya berkas yang memang ada di dalam tugas ini yang berubah; tak ada `build-task*.log`, `tmp-*`, atau skrip probe.

- [ ] **Step 8: Jalankan seluruh test frontend**

Run: `cd frontend-next && ../node_modules/.bin/vitest run`

Expected: semua test lulus. Kalau ada test yang gagal, bandingkan dengan baseline (`git stash` lalu jalankan lagi) sebelum menyalahkan perubahan ini.

- [ ] **Step 9: Commit**

```bash
git add -A frontend-next/src/components/layout
git commit -m "refactor(layout): hapus komponen header dan footer yang tak terpakai"
```

---

## Ringkasan Verifikasi Akhir

| Item | Bukti yang harus ada |
|---|---|
| 45 menu sidebar admin | Semua HTTP 200 lewat cookie sesi admin valid |
| 23 sub-halaman admin | Semua HTTP 200 |
| Halaman detail berbasis ID | Semua HTTP 200 dengan id nyata dari DB |
| 23 route publik | Semua HTTP 200 |
| Tombol hapus worker | Dialog → `deleteWorker()` → kembali ke daftar; tak ada `a[href*="/delete"]` |
| Halaman detail inquiry | `/admin/inquiries/:id` 200 + isi pesan tampil + ubah status berfungsi |
| Halaman Peta Situs | `/sitemap` 200, footer menunjuk ke sana |
| Tombol cari header publik | Panel terbuka, filter bekerja, tautan bisa diklik |
| Mode terang header publik | Kelas `dark` menempel + `backgroundColor` berubah |
| Penanda menu aktif publik | `aria-current="page"` pada item yang sesuai |
| Menu Peminjaman Alat | Entri di sidebar + halaman terbuka |
| Tautan detail QC | Dari daftar QC bisa masuk ke detail |
| Pintu masuk daftar klien | Link dari login → `/client/register` |
| Kode tak ada karakter asing | `grep -nP "[\x{4E00}-\x{9FFF}]"` bersih di berkas yang diubah |
| Lint | `npm run lint` exit 0 |
| Build | `EXIT=0` dan `.next/BUILD_ID` berubah |
| Artefak | `git status --short` bersih dari file sekali pakai |
