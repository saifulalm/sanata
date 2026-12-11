# Pencarian Prospek Konstruksi & Social SEO — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menutup 4 gap terverifikasi (form pantauan tak ada, discovery 30 menit, klasifikasi peran salah, Social SEO tak ada) dan menambahkan checker Social SEO + gate "AI slop" + pengukuran search share.

**Architecture:** Dua bagian terpisah. **Bagian A** memperbaiki mesin lead discovery yang sudah ada dan terbukti bekerja (170 test hijau) — form create, batch browser, klasifikasi peran, deadline run. **Bagian B** menambahkan Social SEO sebagai *gate* murni (tanpa I/O, tanpa Prisma) yang menempel pada halaman `/admin/seo` yang sudah ada, plus pengukuran `searchShare` pada `SocialPost`. Tidak ada router API baru: endpoint Social SEO dipasang di `seo-ai.routes.ts` (prefix `/api/ai/seo`).

**Tech Stack:** Backend Express 4 + TypeScript (CommonJS, alias `@/*`) + Prisma 5 + PostgreSQL 18 + Vitest (node). Frontend Next.js 16 + React 19 + Tailwind v4 + Vitest (jsdom). Puppeteer untuk scraping Meta.

**Spec:** `docs/superpowers/specs/2026-12-10-pencarian-prospek-dan-social-seo-design.md`
**Builder check:** `docs/superpowers/reviews/2026-12-10-builder-check-pencarian-prospek.md`

---

## Global Constraints

- **Stack mengikuti repo, bukan dokumen generik:** backend = Express 4 + TypeScript CommonJS (`backend/package.json` `"type": "commonjs"`), alias `@/*` → `backend/src/*`; frontend = Next.js 16.2.12 + React 19.2.4 + Tailwind v4. **Bukan MUI** — komponen admin memakai `@/components/admin/ui` (`Panel`, `TableWrap`, `Badge`, `EmptyState`, `btn`, `inputClass`, `textareaClass`, `selectClass`).
- **Komentar kode & penjelasan bisnis ditulis dalam Bahasa Indonesia.** Nama identifier/function tetap bahasa Inggris.
- **Tanpa I/O di modul backend murni.** `socialSeo.service.ts` dan `socialSeoSlop.service.ts` tidak boleh mengimpor Prisma, axios, atau fs — harus bisa diuji tanpa database/network (pola `seo.service.ts` dan `projectMonitor/signals.ts`).
- **Gate Meta ≥ 20 detik tak boleh dilanggar.** `backend/src/services/projectMonitor/discovery/hostThrottle.ts` `DEFAULT_MIN_INTERVAL_MS = 20_000`, dan `resolveOwner()` memetakan `threads.net` **dan** `instagram.com` ke pemilik `"meta"` yang sama → request paralel ke Meta **tidak** membantu. `PROJECT_MONITOR_MIN_HOST_INTERVAL_MS` boleh diubah hanya lewat environment.
- **Target "&lt; 2 menit per run" dilarang diklaim.** Hitungan nyata: 60 pemuatan × (20 s gerbang + ~10 s render) ≈ 30 menit. Yang dijanjikan: (a) satu post selesai &lt; 30 detik, (b) run dipotong deadline dengan hasil parsial, (c) default `limit` dipangkas 10 → 4.
- **Tidak ada sumber scraping baru.** `backend/src/services/projectMonitor/discovery/blocked.ts` (Facebook, TikTok, Pinterest, Reddit, IG-hashtag) **tidak boleh** dilonggarkan. Instagram hanya dari handle yang diketahui.
- **Tidak ada auto-publish.** Caption AI = draft, wajib review manusia. Tidak ada broadcast massal, tidak ada DM otomatis, tidak ada proxy berbayar, tidak ada dependency scraper pihak ketiga.
- **Komentar & log dalam Bahasa Indonesia**; label UI dalam Bahasa Indonesia.
- **Pola FE server vs client wajib dijaga.** `adminApi.client` membaca `document.cookie` → tak boleh dipakai di Server Component (bug 401). Server: `frontend-next/src/lib/adminApi.ts` (`adminApi`). Browser: `frontend-next/src/lib/adminApi.client.ts` (`adminFetch(path, init)` — tak ada `.post`/`.delete`).
- **Perintah verifikasi:** `cd backend && npx tsc -p tsconfig.json --noEmit && npx vitest run` · `cd frontend-next && npx tsc --noEmit && npm run lint && npx vitest run`.

---

## Review Focus

Lima kondisi yang paling mungkin menggigit orang nyata — masing-masing punya test di task pemiliknya:

1. **Caption IG tanpa alt text** — admin menempel caption lalu lupa alt text. Checker harus memberi `warning` (bukan `bad`), dan UI harus menyebut field mana yang kosong, bukan cuma skor.
2. **Caption kosong / hanya emoji** — tak boleh lolos sebagai "bagus"; minimal satu field wajib per platform harus terisi, kalau tidak hasil analyze = `bad`.
3. **Caption dengan lebih dari satu frasa utama** — harus `warning` "fokus keyword", bukan diabaikan.
4. **Pengguna isi deadline run ridiculously besar** (mis. 900000 ms) — harus diterima tapi dibatasi maksimum 900_000 ms per validator; nilai di luar → 422, bukan diam-diam dipotong.
5. **Pengguna tidak punya handle Instagram** — Discovery IG harus tetap melaporkan status eksplisit (`TIDAK_TERSEDIA` + alasan), bukan `GAGAL_SUNYI` yang menyesatkan.

---

## Task 1: Form "Buat Pantauan" (menutup Gap A)

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx` (panel "Pantau", ganti `EmptyState` dengan `WatchForm`)
- Modify: `frontend-next/src/lib/projectMonitorResources.ts` (tambah helper pratinjau tag)

**Interfaces:**
- Consumes: `createWatch(input: ProjectWatchInput): Promise<unknown>` dari `@/lib/projectMonitorClient`; `buildWatchPayload(input: ProjectWatchInput)` dari `@/lib/projectMonitorResources`; `ProjectWatchInput { name: string; keyword: string; instagramHandles: string[]; cronExpression?: string; timezone?: string }`.
- Produces:
  - `deriveWatchTags(keyword: string): string[]` — pratinjau tag di `projectMonitorResources.ts`. **Harus meniru `deriveTags()` backend** (`backend/src/services/projectMonitor/signals.ts`): lowercase, buang `#` di depan, hapus semua karakter non `[a-z0-9]` dari basis, dan tiap kata > 2 huruf jadi tag tambahan. Contoh: `"bangun rumah"` → `["bangunrumah", "rumah"]`.
  - `WatchForm({ onCreated }: { onCreated: (watch: ProjectWatchRecord) => void })` — komponen Client Component.

- [ ] **Step 1: Tulis test failing untuk `deriveWatchTags`**

Tambahkan di `frontend-next/src/lib/projectMonitorResources.test.ts` (buat berkas baru bila belum ada):

```ts
import { describe, expect, it } from "vitest";
import { deriveWatchTags } from "@/lib/projectMonitorResources";

describe("deriveWatchTags", () => {
  it("menggabungkan kata multi-word menjadi satu tag", () => {
    expect(deriveWatchTags("bangun rumah")).toContain("bangunrumah");
  });

  it("memotong kata pendek di bawah 3 huruf", () => {
    expect(deriveWatchTags("di rumah")).not.toContain("di");
  });

  it("menormalisasi huruf besar dan tanda baca", () => {
    const tags = deriveWatchTags("Renovasi & Gambar!");
    expect(tags).toContain("renovasi");
    for (const tag of tags) {
      expect(tag).toMatch(/^[a-z0-9]+$/);
    }
  });

  it("mengembalikan daftar kosong untuk kata kunci kosong", () => {
    expect(deriveWatchTags("   ")).toEqual([]);
  });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd frontend-next && npx vitest run src/lib/projectMonitorResources.test.ts`
Expected: FAIL — `deriveWatchTags is not a function` (ekspor belum ada).

- [ ] **Step 3: Implementasikan `deriveWatchTags` di `projectMonitorResources.ts`**

Tambahkan setelah `buildWatchPayload` (baris ~205). Signature persis: `export function deriveWatchTags(keyword: string): string[]`. Body mengikuti persis algoritma `deriveTags` backend: lowercase, buang `#` di depan, hapus semua karakter non `[a-z0-9]` dari basis tag, dan tiap kata > 2 huruf jadi tag tambahan. Gunakan `Set` agar basis selalu jadi elemen pertama dan urutan sisip tetap (basis dulu, lalu kata).

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd frontend-next && npx vitest run src/lib/projectMonitorResources.test.ts`
Expected: PASS (4 test).

- [ ] **Step 5: Tulis test failing untuk `WatchForm`**

Buat `frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx`:

```tsx
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WatchForm } from "./WatchForm";

vi.mock("@/lib/projectMonitorClient", () => ({
  createWatch: vi.fn(),
}));

import { createWatch } from "@/lib/projectMonitorClient";

describe("WatchForm", () => {
  beforeEach(() => {
    vi.mocked(createWatch).mockReset();
    vi.mocked(createWatch).mockResolvedValue({ id: "w1" });
  });

  it("menampilkan pratinjau tag dari kata kunci", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    expect(await screen.findByText(/bangunrumah/)).toBeTruthy();
  });

  it("menolak nama terlalu pendek", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    expect(await screen.findByText(/minimal 3 karakter/i)).toBeTruthy();
    expect(createWatch).not.toHaveBeenCalled();
  });

  it("mengirim handle Instagram tanpa tanda @", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/nama pantauan/i), "Bangun rumah");
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.type(screen.getByLabelText(/handle instagram/i), "@sanata, ,!!");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    await waitFor(() => expect(createWatch).toHaveBeenCalled());
    const payload = vi.mocked(createWatch).mock.calls[0][0];
    expect(payload.instagramHandles).toEqual(["sanata"]);
  });

  it("menampilkan pesan error dari server", async () => {
    vi.mocked(createWatch).mockRejectedValue(new Error("Gagal menyimpan pantauan."));
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/nama pantauan/i), "Bangun rumah");
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    expect(await screen.findByText(/gagal menyimpan pantauan/i)).toBeTruthy();
  });
});
```

> Catatan: pada test "mengirim handle Instagram", string `!!` sengaja dipakai sebagai handle tak valid — `buildWatchPayload` di `projectMonitorResources.ts` **tidak** memfilter handle non-alfanumerik, hanya buang `@` dan trim. Jadi assertion `toEqual(["sanata"])` **akan gagal** — itu tanda nyata bahwa `buildWatchPayload` perlu diperketat. Lihat Step 7.

- [ ] **Step 6: Jalankan test, pastikan gagal**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx"`
Expected: FAIL — modul `WatchForm` tidak ada.

- [ ] **Step 7: Ketatkan normalisasi handle di `buildWatchPayload`**

Di `frontend-next/src/lib/projectMonitorResources.ts`, ubah `buildWatchPayload` agar handle difilter ke pola yang valid (huruf/angka/titik/garis bawah, 2–40 karakter, lowercase) — meniru `normalizeHandle()` backend:

```ts
instagramHandles: input.instagramHandles
  .map((handle) => handle.trim().replace(/^@+/, "").toLowerCase())
  .filter((handle) => /^[a-z0-9._]{2,40}$/.test(handle)),
```

Tambahkan test di `projectMonitorResources.test.ts` yang mengunci aturan ini: `"@Sanata, ,!!"` → `["sanata"]`.

- [ ] **Step 8: Implementasikan `WatchForm`**

Buat `frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.tsx`:

- `"use client"` di baris pertama.
- Impor: `useState`, `useTransition` dari `react`; `Loader2`, `Plus` dari `lucide-react`; `Badge`, `btn`, `inputClass`, `selectClass` dari `@/components/admin/ui`; `createWatch` dari `@/lib/projectMonitorClient`; `deriveWatchTags`, `type ProjectWatchRecord` dari `@/lib/projectMonitorResources`.
- Field (semua punya `id` + `<label htmlFor>` agar `getByLabelText` bekerja):
  1. "Nama pantauan" — `input`, wajib, error bila < 3 atau > 120 karakter.
  2. "Kata kunci" — `input`, wajib, error bila < 2 atau > 120 karakter.
  3. "Handle Instagram" — `input` (satu baris, dipisah koma), opsional.
  4. "Cron" — `input` teks, opsional, default `"0 7 * * *"` (harian pukul 07:00 WIB).
- Pratinjau tag: di bawah field "Kata kunci", tampilkan `deriveWatchTags(keyword)` sebagai Badge dalam `div` ber-`aria-label="Pratinjau tag"`. Tampilkan teks "Tag yang akan dicari: …" bila kosong.
- Tombol: `type="submit"` berlabel "Simpan Pantauan", disabled saat `isPending`, menampilkan `<Loader2 className="h-4 w-4 animate-spin" />` saat pending.
- Submit: `preventDefault()`, validasi manual, `startTransition(async () => { ... })` memanggil `createWatch({ name, keyword, instagramHandles: handles, cronExpression: cron })` dengan `instagramHandles` dipecah koma → trim → buang `@` → filter non-kosong; lalu `onCreated(record)`. Tangkap error → tampilkan `err instanceof Error ? err.message : "Gagal menyimpan pantauan."` di `div` role `alert`.
- Submit dipanggil dengan `buildWatchPayload` di dalam `createWatch` (sudah ada di client) — form **tidak** boleh mengulang normalisasi handle; ia cukup memecah koma.

- [ ] **Step 9: Jalankan test, pastikan lulus**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx" src/lib/projectMonitorResources.test.ts`
Expected: PASS (8 test).

- [ ] **Step 10: Sambungkan `WatchForm` ke `ProjectWatchPanel`**

Di `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`:

- Import `WatchForm`.
- Ganti blok `EmptyState` "Belum ada pantauan" dengan:

```tsx
<WatchForm
  onCreated={(watch) => {
    setWatches((prev) => [watch, ...prev]);
    setError(null);
  }}
/>
```

- `ProjectWatchRecord` yang dikembalikan `createWatch` minimal berisi `id`, `name`, `keyword`, `tags`, `instagramHandles`, `isActive`, `cronExpression`, `timezone`, `createdAt`, `updatedAt`. Backend sudah mengembalikan objek watch lengkap — **verifikasi** di `backend/src/controllers/projectMonitor.controller.ts` `createWatch` bahwa `res.json({ success: true, data: watch })` mengembalikan objek penuh; bila tidak, tambahkan `include`/select yang memuat field di atas.

- [ ] **Step 11: Jalankan test panel yang ada, pastikan tak rusak**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.test.tsx"`
Expected: PASS — test lama tetap hijau (test lama menguji tabel signal & tombol Jalankan, bukan form).

- [ ] **Step 12: Verifikasi tipe & lint**

Run: `cd frontend-next && npx tsc --noEmit && npm run lint`
Expected: tidak ada error.

- [ ] **Step 13: Commit**

```bash
git add "frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.tsx" \
        "frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx" \
        "frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx" \
        frontend-next/src/lib/projectMonitorResources.ts \
        frontend-next/src/lib/projectMonitorResources.test.ts
git commit -m "feat(project-monitor): form buat pantauan agar alur create->run bisa dijalankan"
```

---

## Task 2: Klasifikasi Peran & Ambang Intensitas (menutup Gap C)

**Files:**
- Create: `backend/tests/projectMonitor/signals.role.test.ts`
- Modify: `backend/src/services/projectMonitor/signals.ts` (daftar frasa peran + bobot `RENCANA_KONKRET`)

**Interfaces:**
- Consumes: `analyzeSignal(text: string): ProjectSignalAnalysis` dan `isProjectSignal(text: string): boolean` yang sudah ada.
- Produces: `analyzeSignal` dengan 3 perubahan perilaku (lihat Step 6). Tidak ada signature baru.

> **Konteks (wajib dibaca sebelum menulis kode).** Spec versi pertama salah mendiagnosis: `"renovasi"` **tidak ada** di daftar `KONTRAKTOR` (yang ada `"jasa renovasi"`), dan urutan pemeriksaan **sudah** `KONTRAKTOR → MATERIAL → PEMILIK_PROYEK` (`signals.ts:446-452`). Resep "balik prioritas + hapus 'renovasi'" adalah **no-op**. Yang rusak justru tiga hal di bawah — semuanya terverifikasi lewat probe pada 2026-12-10.

**Tiga cacat nyata:**

1. **Frasa `KONTRAKTOR` terlalu luas.** `"mandor"` dan `"borongan"` bisa berarti "saya menawarkan jasa" ATAU "saya mencari". `"Butuh mandor untuk bangun rumah 2 lantai"` → `KONTRAKTOR`, padahal orang itu **pemilik proyek yang sedang mencari mandor** — justru target utama Sanata.
2. **Frasa `PEMILIK_PROYEK` terlalu sempit.** Daftar hanya memuat `"rumah saya"`, `"tanah saya"`, `"bangun rumah saya"`, `"renovasi rumah saya"`, `"rumah orang tua"`, `"rumah nenek"`, `"rumah ibu"`. Kalimat "**Punya rumah** di Bekasi, minat renovasi dapur" → `KOMENTATOR`, padahal jelas pemilik.
3. **Ambang skor untuk renovasi.** "minat renovasi dapur" = 25 < ambang 30 → `GENERAL_DISCUSSION` → `isProjectSignal` = false → signal tak pernah tersimpan.

- [ ] **Step 1: Tulis test failing — korpus peran (16 kalimat)**

Buat `backend/tests/projectMonitor/signals.role.test.ts`:

```ts
/**
 * REGRESI KORPUS PERAN.
 *
 * 16 kalimat beserta peran & intensi yang diharapkan. Ini deliverable
 * modul — nilainya dikunci di sini, bukan digeser dari implementasi.
 */

import { describe, expect, it } from "vitest";
import { analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

interface Kasus {
  teks: string;
  role: "PEMILIK_PROYEK" | "KONTRAKTOR" | "MATERIAL" | "KOMENTATOR";
  label: "HOT_LEAD" | "ASKING_INFO" | "GENERAL_DISCUSSION";
  signal: boolean;
}

const KORPUS: Kasus[] = [
  // --- Pemilik proyek yang sedang membangun (target utama) ---
  {
    teks: "Rumah saya di Bekasi, minat renovasi dapur",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Butuh mandor untuk bangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Cari borongan tukang buat renovasi kamar",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Rumah ku masih kosong, sekarang mau di renovasi total",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Tanah saya 200 meter, mau dibangun rumah 2 lantai",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },
  {
    teks: "Renovasi rumah saya budget 350 juta, sudah pondasi",
    role: "PEMILIK_PROYEK",
    label: "HOT_LEAD",
    signal: true,
  },
  {
    teks: "Renovasi rumah nenek di Semarang, cari tukang berpengalaman",
    role: "PEMILIK_PROYEK",
    label: "ASKING_INFO",
    signal: true,
  },

  // --- Kontraktor: yang MENAWARKAN jasa ---
  {
    teks: "Saya kontraktor, kami terima bangun borongan",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Mandor berpengalaman, saya terima bangun rumah di Bekasi",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Kami borongan mulai 3 juta per meter, portofolio bisa dilihat",
    role: "KONTRAKTOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Jasa renovasi kitchen dan kamar mandi, hubungi saya",
    role: "KONTRAKTOR",
    label: "ASKING_INFO",
    signal: true,
  },

  // --- Material: yang MENJUAL material ---
  {
    teks: "Jual semen dan bata ready stok gudang material",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "Distributor besi ready stok, harga bangun rumah paling murah",
    role: "MATERIAL",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },

  // --- Komentator biasa: tak ada proyek, tak ada tawaran ---
  {
    teks: "Rumah di Arlington itu kelihatan aneh, ya?",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
  {
    teks: "10 tips bangun rumah murah untuk pemula",
    role: "KOMENTATOR",
    label: "GENERAL_DISCUSSION",
    signal: false,
  },
];

describe("korpus peran — analyzeSignal", () => {
  for (const kasus of KORPUS) {
    it(`peran "${kasus.role}" untuk: ${kasus.teks.slice(0, 48)}`, () => {
      const hasil = analyzeSignal(kasus.teks);
      expect(hasil.role).toBe(kasus.role);
      expect(hasil.intentLabel).toBe(kasus.label);
    });
  }
});

describe("korpus peran — isProjectSignal", () => {
  for (const kasus of KORPUS) {
    it(`signal ${kasus.signal ? "tersimpan" : "ditolak"} untuk: ${kasus.teks.slice(0, 48)}`, () => {
      expect(isProjectSignal(kasus.teks)).toBe(kasus.signal);
    });
  }
});
```

> **PENTING — dua kalimat korpus sengaja berisi kata yang TIDAK ADA di daftar frasa** (`"Semarang"` bukan di `KOTA_DI_KABUPATEN`; `"Arlington"` juga bukan). Itu disengaja: korpus menguji **peran**, bukan ekstraksi lokasi. `extractLocation` tak boleh ikut diuji di berkas ini.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.role.test.ts`
Expected: FAIL pada beberapa kasus — "Butuh mandor untuk bangun rumah 2 lantai" (`role` = `KONTRAKTOR`, bukan `PEMILIK_PROYEK`), "Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya?" (`role` = `KOMENTATOR`), dan kasus "minat renovasi dapur" (`label` = `GENERAL_DISCUSSION`, bukan `ASKING_INFO`).

- [ ] **Step 3: Ubah daftar frasa `KONTRAKTOR` — dari frasa tunggal ke konteks**

Di `backend/src/services/projectMonitor/signals.ts`, ganti blok `KONTRAKTOR` (sekitar baris 327) dan tambahkan konstanta baru:

```ts
/**
 * Penanda orang yang MENAWARKAN jasa konstruksi.
 *
 * Frasa di sini tak ambigu — "jasa bangun", "kami terima bangun", "saya
 * kontraktor" semuanya menyatakan ACIK SEDANG MENYEDIAKAN jasa.
 */
const KONTRAKTOR_PENAWAR = [
  "jasa bangun", "jasa renovasi", "kami terima bangun", "menerima bangun",
  "portofolio", "proyek kami", "saya kontraktor",
];

/**
 * Frasa AMBIGU — bisa berarti "saya menyediakan" ATAU "saya mencari".
 *
 * "mandor" dan "borongan" masuk sini, bukan ke daftar penawar: "Butuh
 * mandor untuk bangun rumah 2 lantai" adalah pemilik proyek yang sedang
 * MENCARI mandor — justru target utama Sanata — bukan kontraktor.
 */
const KONTRAKTOR_AMBIGU = ["mandor", "borongan"];

/**
 * Konteks penawaran — syarat agar frasa ambigu dibaca sebagai tawaran.
 *
 * Tanpa salah satu frasa ini, kemunculan "mandor"/"borongan" dibaca sebagai
 * permintaan, bukan tawaran.
 */
const KONTRAKTOR_KONTEKS = [
  "saya mandor", "mandor berpengalaman", "mandor profesional", "saya borongan",
  "borongan mulai", "kami borongan", "kami terima", "menerima bangun",
  "saya terima", "saya kontraktor", "jasa ", "portofolio", "proyek kami",
  "layanan kami",
];

/**
 * Permintaan jasa — menang atas frasa ambigu.
 *
 * "Butuh mandor berpengalaman" adalah pemilik yang mencari, bukan
 * kontraktor yang menawarkan. Permintaan harus diperiksa SEBELUM konteks
 * penawaran.
 */
const PERMINTAAN_JASA = [
  "butuh mandor", "cari mandor", "butuh borongan", "cari borongan",
  "butuh tukang", "cari tukang", "mencari mandor", "mencari tukang",
];
```

Lalu ubah penentuan peran di dalam `analyzeSignal` (sekitar baris 446):

```ts
  // Peran: whoever pertama cocok, berdasarkan prioritas.
  let role: ProjectRole = "KOMENTATOR";
  const adaPenawar = KONTRAKTOR_PENAWAR.some((p) => haystack.includes(p));
  const adaAmbig = KONTRAKTOR_AMBIGU.some((p) => haystack.includes(p));
  const adaKonteks = KONTRAKTOR_KONTEKS.some((p) => haystack.includes(p));
  const adaPermintaan = PERMINTAAN_JASA.some((p) => haystack.includes(p));
  // Permintaan menang atas frasa ambigu.
  if (adaPenawar || (adaAmbig && adaKonteks && !adaPermintaan)) {
    role = "KONTRAKTOR";
  } else if (MATERIAL.some((p) => haystack.includes(p))) {
    role = "MATERIAL";
  } else if (PEMILIK_PROYEK.some((p) => haystack.includes(p))) {
    role = "PEMILIK_PROYEK";
  }
```

> `"jasa "` (dengan spasi) di `KONTRAKTOR_KONTEKS` sengaja menangkapi "jasa renovasi", "jasa bangun", dan turunannya tanpa mengulang tiap frasa. `"kami terima"` menangkapi "kami terima bangun". `"menerima bangun"` sudah penuh sebagai konteks.

- [ ] **Step 4: Tambahkan frasa `PEMILIK_PROYEK` yang terlalu sempit**

Ganti blok `PEMILIK_PROYEK` (sekitar baris 321) menjadi:

```ts
/**
 * Penanda orang yang memiliki proyek (bukan kontraktor).
 *
 * "punya rumah" wajib ada: kalimat "Punya rumah di Bekasi, minat renovasi
 * dapur" adalah pemilik proyek yang jelas, tapi frasa "rumah saya" tak cocok
 * sehingga sebelumnya jatuh ke KOMENTATOR.
 *
 * Frasa permintaan ("butuh mandor", "cari tukang") juga masuk daftar ini —
 * orang yang MENCARI tukang adalah pemilik proyek, bukan kontraktor.
 */
const PEMILIK_PROYEK = [
  "rumah saya", "tanah saya", "bangun rumah saya", "renovasi rumah saya",
  "rumah orang tua", "rumah nenek", "rumah ibu",
  "punya rumah", "rumah ku", "rumah ane", "rumah kami",
  "tanah ku", "tanah ane", "tanah kami",
  "butuh mandor", "cari mandor", "butuh borongan", "cari borongan",
  "butuh tukang", "cari tukang",
];
```

> Perhatikan: `"rumah kami"` ikut masuk daftar. Konsekuensi yang harus disadari — kalimat "Kami borongan mulai 3 juta per meter" **tidak** memuat "rumah kami", jadi aman; tapi kalimat "Rumah kami sedang direnovasi" jadi `PEMILIK_PROYEK`, bukan `KONTRAKTOR` — dan itu benar, karena orang itu pemilik proyek, bukan kontraktor.

> **Penting — urutan pemeriksaan.** `MATERIAL` diperiksa **sebelum** `PEMILIK_PROYEK`. Frasa permintaan ("butuh mandor") tak memuat kata material, jadi tidak bentrok. Frasa material yang ada (`"harga semen"`, `"jual bata"`, `"gudang material"`, `"ready stok"`, …) juga tak beririsan dengan frasa permintaan. Kalau nanti ditambah frasa material yang beririsan, **`MATERIAL` harus tetap diperiksa lebih dulu** — material lebih spesifik.

- [ ] **Step 5: Naikkan bobot evidence renovasi agar melewati ambang**

Di `backend/src/services/projectMonitor/signals.ts`, kategori `RENCANA_KONKRET` (sekitar baris 293) — naikkan `bobot` dari 25 ke **35**:

```ts
  {
    nama: "RENCANA_KONKRET",
    // 35 (bukan 25): "minat renovasi dapur" hanya cocok satu kategori
    // evidence → 25 < ambang 30 → GENERAL_DISCUSSION → isProjectSignal
    // false → signal tak pernah tersimpan. Dengan 35, "renovasi" +
    // pertanyaan biaya mencapai ASKING_INFO (≥30).
    bobot: 35,
    frasa: RENCANA_KONKRET,
    // "budget" hanya menaikkan skor, bukan penanda gerbang.
    frasaSkorSaja: ["budget"],
    gerbang: true,
  },
```

> **Dampak ke test lama — WAJIB dibaca.** `backend/tests/projectMonitor/signals.test.ts` punya assertion absolut:
> - baris ~140: "Progress renovasi kamar sudah jadi, sekarang ganti atap" → `toBe(65)` (40 SEDANG_DIKERJAKAN + 25 RENCANA_KONKRET). Dengan bobot 35 → **75**.
> - baris ~153: "Renovasi kamar budget 50 juta, progres renovasi sudah jadi" → `toBe(80)` (40 + 25 + 15). Dengan bobot 35 → **90**.
>
> **Ekspektasi test lama harus ikut diperbarui** — bukan dihapus. Ganti `toBe(65)` → `toBe(75)` dan `toBe(80)` → `toBe(90)`, dan perbarui komentar di atasnya supaya angkanya cocok. Assertion ini mengunci "satu kategori = satu kali", yang tetap benar.
>
> **Angka ini sudah diverifikasi lewat probe** (salinan `signals.ts` dengan usulan perubahan dijalankan via `npx tsx`): 75 dan 90. Jangan menebak ulang.
>
> Verifikasi tambahan: skor tidak boleh melewati 100 (ada `Math.min(100, score)`), dan label `HOT_LEAD` tetap ≥ 60.

- [ ] **Step 6: Jalankan test role + test lama, pastikan hijau**

Run: `cd backend && npx vitest run tests/projectMonitor/signals.role.test.ts tests/projectMonitor/signals.test.ts`
Expected: PASS — 32 test role + 49 test lama. Kalau test lama gagal dengan angka 65/80, Apply Step 5.

- [ ] **Step 7: Jalankan seluruh test projectMonitor**

Run: `cd backend && npx vitest run tests/projectMonitor`
Expected: PASS — 13 file, seluruhnya hijau (baseline saat ini: 12 file / 170 test; menjadi 13 file / 202 test).

- [ ] **Step 8: Verifikasi tipe**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: tidak ada error.

- [ ] **Step 9: Commit**

```bash
git add backend/src/services/projectMonitor/signals.ts \
        backend/tests/projectMonitor/signals.role.test.ts \
        backend/tests/projectMonitor/signals.test.ts
git commit -m "fix(project-monitor): klasifikasi peran pakai konteks penawaran + korpus regresi 16 kalimat"
```

---

## Task 3: Deadline Run & Default Limit (menutup sebagian Gap B)

**Files:**
- Modify: `backend/src/validators/projectMonitor.validator.ts` (field `deadlineMs`)
- Modify: `backend/src/services/projectMonitor/scheduler.ts` (deadline + default limit 10 → 4)
- Modify: `backend/src/services/projectMonitor/discovery/index.ts` (deadline per sumber, semantik parsial)
- Modify: `backend/src/controllers/projectMonitor.controller.ts` (teruskan `deadlineMs`)
- Test: `backend/tests/projectMonitor/scheduler.deadline.test.ts` (baru)

**Interfaces:**
- Consumes: `collectSourceOutcomes(input)` — signature-nya **diperluas** dengan field `deadlineMs?: number`.
- Produces:
  - `runProjectWatch(watchId: string, options?: { limit?: number; maxComments?: number; includeOpenSources?: boolean; deadlineMs?: number }): Promise<ProjectWatchRunResult>` — field baru `deadlineMs`.
  - `projectWatchRunSchema` gaining `deadlineMs: z.coerce.number().int().min(10_000).max(900_000).optional().default(180_000)`.

> **Semantik deadline — sudah diputuskan (menaati builder-check #2).** Mengikuti pola `socialResearch/research.service.ts`: sumber yang **belum selesai** saat deadline tiba berstatus `ERROR` dengan pesan deadline; item dari sumber yang belum selesai **tidak** dipersist; sumber yang sudah selesai tetap dipersist. Status run `PARTIAL` bila ada sumber OK **dan** ada sumber ERROR — `scheduler.ts:105-107` sudah punya logika itu, tak perlu status baru.
>
> **Default 180 detik — menyimpang dari spec §8 (yang menyebut 120 detik).** Spec §12 juga menanyakan ini sebagai keputusan pemilik produk; nilai 180 detik yang dipakai di sini (batas atas 900 detik). Kalau pemilik produk memilih angka lain, ubah **satu** konstanta `DEFAULT_RUN_DEADLINE_MS` di `discovery/index.ts` dan default validator sekaligus — jangan menyisipkan angka di beberapa berkas.

- [ ] **Step 1: Tulis test failing untuk deadline**

Buat `backend/tests/projectMonitor/scheduler.deadline.test.ts`:

```ts
/**
 * REGRESI DEADLINE RUN.
 *
 * Run yang melewati deadline harus BERHENTI, menyimpan hasil parsial dari
 * sumber yang sudah selesai, dan menandai sumber yang belum selesai sebagai
 * ERROR — bukan menggagalkan seluruh run.
 */

import { describe, expect, it, vi, beforeEach } from "vitest";

const runProjectWatchMock = vi.fn();
const persistDiscoveredItemsMock = vi.fn();
const purgeStaleSignalsMock = vi.fn();
const emitProjectMonitorProgressMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    projectWatch: {
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

vi.mock("@/services/projectMonitor/discovery", () => ({
  collectSourceOutcomes: vi.fn(),
}));

vi.mock("@/services/projectMonitor/service", () => ({
  persistDiscoveredItems: vi.fn(),
}));

vi.mock("@/services/projectMonitor/retention.service", () => ({
  purgeStaleSignals: vi.fn(),
}));

vi.mock("@/lib/socket", () => ({
  emitProjectMonitorProgress: vi.fn(),
}));

vi.mock("@/services/projectMonitor/signals", () => ({
  deriveTags: vi.fn(() => ["bangunrumah"]),
}));

import { prisma } from "@/lib/prisma";
import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import { persistDiscoveredItems } from "@/services/projectMonitor/service";
import { runProjectWatch } from "@/services/projectMonitor/scheduler";

describe("runProjectWatch — deadline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.projectWatch.findUnique).mockResolvedValue({
      id: "w1",
      name: "Bangun Rumah",
      keyword: "bangun rumah",
      tags: ["bangunrumah"],
      instagramHandles: [],
    } as never);
    vi.mocked(persistDiscoveredItems).mockResolvedValue({
      signalCreated: 1,
      leadCreated: 0,
      signalUpdated: 0,
      leadUpdated: 0,
      skipped: 0,
    } as never);
    vi.mocked(purgeStaleSignals).mockResolvedValue(0 as never);
  });

  it("menjalankan discovery dengan deadline yang diminta", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [],
    });

    await runProjectWatch("w1", { deadlineMs: 60_000 });

    expect(collectSourceOutcomes).toHaveBeenCalledWith(
      expect.objectContaining({ deadlineMs: 60_000 }),
    );
  });

  it("memakai deadline default 180 detik bila tak ditentukan", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [],
    });

    await runProjectWatch("w1");

    expect(collectSourceOutcomes).toHaveBeenCalledWith(
      expect.objectContaining({ deadlineMs: 180_000 }),
    );
  });

  it("menyimpan item dari sumber yang sudah selesai meski ada sumber deadline", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [
        {
          platform: "THREADS",
          username: "sarhid17",
          displayName: null,
          profileUrl: null,
          evidenceText: "Rumah saya di Bekasi, minat renovasi dapur",
          evidenceChannel: "POST",
          evidenceUrl: null,
          publishedAt: null,
        },
      ],
      outcomes: [
        {
          label: "Threads #bangunrumah",
          platform: "THREADS",
          status: "OK",
          itemCount: 1,
        },
        {
          label: "Instagram (profil & komentar)",
          platform: "INSTAGRAM",
          status: "ERROR",
          itemCount: 0,
          message: "Sumber melewati batas waktu pencarian.",
        },
      ],
    });

    const hasil = await runProjectWatch("w1", { deadlineMs: 30_000 });

    expect(persistDiscoveredItems).toHaveBeenCalledWith({
      watchId: "w1",
      items: expect.arrayContaining([
        expect.objectContaining({ username: "sarhid17" }),
      ]),
    });
    expect(hasil.outcomes).toHaveLength(2);
    expect(hasil.outcomes.some((o) => o.status === "ERROR")).toBe(true);
  });

  it("berstatus PARTIAL bila ada sumber OK dan ada sumber ERROR", async () => {
    vi.mocked(collectSourceOutcomes).mockResolvedValue({
      items: [],
      outcomes: [
        { label: "Threads", platform: "THREADS", status: "OK", itemCount: 1 },
        {
          label: "Instagram",
          platform: "INSTAGRAM",
          status: "ERROR",
          itemCount: 0,
          message: "deadline",
        },
      ],
    });

    await runProjectWatch("w1");

    expect(prisma.projectWatch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "w1" },
        data: expect.objectContaining({ lastStatus: "PARTIAL" }),
      }),
    );
  });
});
```

> **Catatan setup.** Pola mock ini mengikuti `backend/tests/projectMonitor/scheduler.test.ts` yang sudah ada. **Baca berkas itu lebih dulu** dan samakan gaya mock-nya — terutama nama export `emitProjectMonitorProgress` dari `@/lib/socket` dan bentuk `persistDiscoveredItems`. Bila `scheduler.test.ts` sudah punya mock yang bentrok, **gabungkan** test deadline ke berkas itu alih-alih membuat mock kedua yang bertabrakan (Vitest tidak bisa punya dua `vi.mock` untuk modul sama di satu berkas).

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/scheduler.deadline.test.ts`
Expected: FAIL — `collectSourceOutcomes` belum menerima `deadlineMs`, dan `runProjectWatch` tak meneruskannya.

- [ ] **Step 3: Tambah field `deadlineMs` ke validator**

Di `backend/src/validators/projectMonitor.validator.ts`, tambahkan ke `projectWatchRunSchema`:

```ts
  /**
   * Batas waktu keseluruhan run (ms).
   *
   * Run yang lewat deadline dihentikan dan hasilnya disimpan sebagian —
   * sumber yang belum selesai berstatus ERROR, bukan menggagalkan run.
   * Batas atas 900 detik (15 menit) mencegah admin mengunci worker.
   */
  deadlineMs: z.coerce.number().int().min(10_000).max(900_000).optional().default(180_000),
```

- [ ] **Step 4: Terapkan deadline di orkestrator discovery**

Di `backend/src/services/projectMonitor/discovery/index.ts`:

1. Tambahkan konstanta & helper di bagian atas berkas:

```ts
/** Batas waktu run discovery secara keseluruhan (milidetik). */
export const DEFAULT_RUN_DEADLINE_MS = 180_000;

/**
 * Membungkus promise dengan batas waktu.
 *
 * Menyalin pola `socialResearch/research.service.ts` — sumber yang tak
 * selesai saat deadline tiba diperlakukan sebagai ERROR, bukan menggagalkan
 * seluruh pencarian.
 */
function withDeadline<T>(
  promise: Promise<T>,
  deadlineMs: number,
  message: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), deadlineMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
```

2. Tambahkan `deadlineMs?: number` ke tipe input `collectSourceOutcomes` dan hitung `const deadlineMs = input.deadlineMs ?? DEFAULT_RUN_DEADLINE_MS;`.

3. Bungkus pemanggilan `discoverThreads` dan `discoverInstagram` dengan `withDeadline(...)`. Contoh untuk Threads:

```ts
      const threads = await withDeadline(
        discoverThreads({
          tags: input.tags,
          limit: input.limit,
          maxComments: input.maxComments,
        }),
        deadlineMs,
        "Sumber Threads melewati batas waktu pencarian.",
      );
```

> **Penting — tidak boleh ada `items` yang bocor dari sumber yang gagal.** `withDeadline` menolak dengan `Error`, jadi `items.push(...threads.items)` **tidak** dieksekusi — item dari sumber yang belum selesai otomatis tak ikut. Ini persis semantik "potong sumber" yang dipilih.

4. **Perhatikan `finally` di `discoverThreads`/`discoverInstagram`** — kalau browser belum ditutup saat deadline menyala, proses Chromium bisa yatim. Pastikan kedua modul menutup browser di `finally` (Threads sudah punya `await browser?.close()` di `finally`). Bila `discoverThreads` tidak punya blok `finally`, tambahkan — ini prasyarat agar deadline tidak meninggalkan browser menggantung.

- [ ] **Step 5: Teruskan deadline dari scheduler & controller**

Di `backend/src/services/projectMonitor/scheduler.ts`:

- Tambahkan `const DEFAULT_LIMIT = 4;` — **ubah dari 10 ke 4** (lihat catatan performa di bawah).
- **Deadline default: JANGAN diduplikasi.** `DEFAULT_RUN_DEADLINE_MS` hidup di `discovery/index.ts` (satu sumber kebenaran) — `scheduler.ts` mengimpornya, bukan menyalin angkanya:

  ```ts
  import { DEFAULT_RUN_DEADLINE_MS, collectSourceOutcomes } from "./discovery";
  ```
- Ubah signature:

```ts
export async function runProjectWatch(
  watchId: string,
  options?: {
    limit?: number;
    maxComments?: number;
    includeOpenSources?: boolean;
    deadlineMs?: number;
  }
): Promise<ProjectWatchRunResult> {
```

- Teruskan ke `collectSourceOutcomes`:

```ts
  const { items, outcomes } = await collectSourceOutcomes({
    keyword: watch.keyword,
    tags,
    instagramHandles: handles,
    limit: options?.limit ?? DEFAULT_LIMIT,
    maxComments: options?.maxComments ?? DEFAULT_MAX_COMMENTS,
    includeOpenSources: options?.includeOpenSources ?? false,
    deadlineMs: options?.deadlineMs ?? DEFAULT_RUN_DEADLINE_MS,
  });
```

Di `backend/src/controllers/projectMonitor.controller.ts`, pada `runWatch`:

```ts
  const hasil = await runProjectWatch(watch.id, {
    limit: input.limit,
    maxComments: input.maxComments,
    includeOpenSources: input.includeOpenSources,
    deadlineMs: input.deadlineMs,
  });
```

> **Mengapa `DEFAULT_LIMIT` 10 → 4.** Dengan gate 20 detik per request Meta, `limit` per sumber = jumlah post yang akan dibaca. 3 tag × 4 post = 12 post per sumber; tiap post ≈ 20 s gerbang + ~10 s render → ~6 menit, masih jauh di bawah deadline 180 detik sehingga **deadline** yang memotong, bukan limit. Admin bisa menaikkan limit manual bila punya waktu. Yang penting: default tak lagi promising 30 menit.

- [ ] **Step 6: Jalankan test deadline, pastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/scheduler.deadline.test.ts`
Expected: PASS (4 test).

- [ ] **Step 7: Jalankan seluruh test projectMonitor**

Run: `cd backend && npx vitest run tests/projectMonitor`
Expected: PASS — seluruh file hijau.

> **POTENSI REGRESI:** `backend/tests/projectMonitor/scheduler.test.ts` atau `discovery.index.test.ts` bisa mengunci nilai `DEFAULT_LIMIT` lama (10) atau signature `collectSourceOutcomes`. Kalau gagal, **perbarui ekspektasi test** — bukan hapus assertion-nya.

- [ ] **Step 8: Verifikasi tipe**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: tidak ada error.

- [ ] **Step 9: Commit**

```bash
git add backend/src/validators/projectMonitor.validator.ts \
        backend/src/services/projectMonitor/scheduler.ts \
        backend/src/services/projectMonitor/discovery/index.ts \
        backend/src/controllers/projectMonitor.controller.ts \
        backend/tests/projectMonitor/scheduler.deadline.test.ts
git commit -m "feat(project-monitor): deadline run 180 detik + default limit 4, simpan hasil parsial"
```

---

## Task 4: Sesi Browser Bersama & Satu Pemuatan per Post (menutup Gap B)

**Files:**
- Create: `backend/src/services/projectMonitor/discovery/metaSession.ts`
- Test: `backend/tests/projectMonitor/metaSession.test.ts` (baru)
- Modify: `backend/src/services/projectMonitor/discovery/threads.ts`
- Modify: `backend/src/services/projectMonitor/discovery/instagram.ts`

**Interfaces:**
- Consumes: `awaitHostGate(url: string): Promise<void>` dari `./hostThrottle`; `normalizePostUrl(rawUrl, baseUrl)`, `extractShortcode(url)`, `parseCompactNumber(value)` dari `@/services/socialPublicFallback.service`.
- Produces:
  - `createMetaSession(): Promise<MetaSession>` dengan antarmuka:

    ```ts
    export interface MetaPostRead {
      /** Caption post (dari og:description / meta description). */
      caption: string | null;
      /** Nama author (dari og:title). */
      authorName: string | null;
      /** Handle author. */
      authorHandle: string | null;
      /** Tanggal publikasi (dari elemen <time>). */
      postedAt: Date | null;
      /** URL media utama. */
      mediaUrl: string | null;
      /** Teks halaman penuh — memuat komentar. */
      pageText: string;
      /** True bila halaman menyatakan post tak tersedia. */
      notFound: boolean;
    }

    export interface MetaSession {
      /** Membaca satu post (caption + komentar) dalam SATU pemuatan halaman. */
      readPost(url: string): Promise<MetaPostRead | null>;
      /** Menutup browser. Aman dipanggil berkali-kali. */
      close(): Promise<void>;
    }
    ```

  - `readPost` mengembalikan `null` bila gagal (bukan melempar) — supaya satu post rusak tak menggagalkan seluruh run.
  - `close()` wajib dipanggil di `finally` — kalau tidak, proses Chromium menumpuk.

> **Mengapa modul baru, bukan modifikasi `socialPublicFallback.service.ts`.** `fetchPublicPostDetail` dan `fetchPublicPostLinks` dipakai **empat pemanggil lain** (`social.service.ts` untuk Social Radar & scraping manual dari `/admin/social-media`). Mengubah signature-nya jadi_sensor "browser bersama" akan menyeret jalur yang tak terkait dan berisiko memperlambat `/admin/social-media` tanpa disadari (persis kekhawatiran builder-check #1). Modul baru = perubahan terlokalisasi.

- [ ] **Step 1: Tulis test failing untuk `metaSession`**

Buat `backend/tests/projectMonitor/metaSession.test.ts`:

```ts
/**
 * REGRESI SESI BROWSER BERSAMA.
 *
 * Sesi ini-launch browser SEKALI dan memakai tab untuk tiap post —
 * bukan satu browser per post. Test ini memverifikasi bentuk modul lewat
 * test seam, tanpa jaringan.
 */

import { describe, expect, it, vi } from "vitest";

const launchMock = vi.fn();
const closeMock = vi.fn();
const newPageMock = vi.fn();
const gateMock = vi.fn();

vi.mock("@/services/projectMonitor/discovery/hostThrottle", () => ({
  awaitHostGate: (url: string) => gateMock(url),
  resetHostGate: vi.fn(),
}));

vi.mock("puppeteer", () => ({
  launch: (opts: unknown) => launchMock(opts),
}));

import { createMetaSession } from "@/services/projectMonitor/discovery/metaSession";

/** Fake page yang mengembalikan evaluate sesuai perintah. */
function buatPageMock(hasilEvaluate: unknown) {
  return {
    setUserAgent: vi.fn().mockResolvedValue(undefined),
    setViewport: vi.fn().mockResolvedValue(undefined),
    goto: vi.fn().mockResolvedValue(undefined),
    evaluate: vi.fn().mockResolvedValue(hasilEvaluate),
    close: vi.fn().mockResolvedValue(undefined),
  };
}

describe("createMetaSession", () => {
  it("launch browser hanya sekali untuk banyak post", async () => {
    const page = buatPageMock({
      title: "Uji",
      ogTitle: "Budi (@budi) on Threads",
      ogDescription: 'Butuh renovasi dapur',
      description: null,
      ogImage: null,
      publishedAt: "2026-12-01T00:00:00.000Z",
      text: "Butuh renovasi dapur\nKomentar orang",
    });
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.readPost("https://www.threads.net/@budi/post/2");
    await sesi.close();

    expect(launchMock).toHaveBeenCalledTimes(1);
    expect(newPageMock).toHaveBeenCalledTimes(2);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it("menutup tab tiap post, bukan hanya browser", async () => {
    const page = buatPageMock({});
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(page.close).toHaveBeenCalled();
  });

  it("menjalankan gerbang jeda host sebelum memuat halaman", async () => {
    const page = buatPageMock({});
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(gateMock).toHaveBeenCalledWith("https://www.threads.net/@budi/post/1");
  });

  it("mengembalikan null bila halaman gagal dimuat", async () => {
    const page = buatPageMock({});
    page.goto = vi.fn().mockRejectedValue(new Error("net::ERR_TIMED_OUT"));
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    const hasil = await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(hasil).toBeNull();
  });

  it("menutup browser walau pemuatan gagal", async () => {
    const page = buatPageMock({});
    page.goto = vi.fn().mockRejectedValue(new Error("gagal"));
    newPageMock.mockResolvedValue(page);
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    const sesi = await createMetaSession();
    await sesi.readPost("https://www.threads.net/@budi/post/1");
    await sesi.close();

    expect(closeMock).toHaveBeenCalled();
  });
});
```

> **Penting — mocking Puppeteer.** `socialPublicFallback.service.ts` memuat Puppeteer **secara lazy** lewat `require("puppeteer")` di dalam fungsi `loadPuppeteer()`, bukan di import teratas. Modul `metaSession.ts` **wajib** mengikuti pola yang sama supaya Puppeteer tak ter-load saat boot API.
>
> **TAPI untuk mockability, pakai `await import("puppeteer")`** di dalam `createMetaSession()` — dynamic import pasti di-intercept `vi.mock("puppeteer")`, sementara `require()` di dalam fungsi kadang lolos. `createMetaSession` sudah `async`, jadi tak ada masalah.
>
> > **Penting:** `vi.mock("puppeteer")` di test **mengganti seluruh modul**. `metaSession.ts` hanya boleh memakai `launch` dari modul itu — jangan memakai `puppeteer.default` atau API lain (mis. `puppeteer.executablePath()`), karena mock-nya tak menyediakan.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/projectMonitor/metaSession.test.ts`
Expected: FAIL — modul `metaSession.ts` belum ada.

- [ ] **Step 3: Implementasikan `metaSession.ts`**

Buat `backend/src/services/projectMonitor/discovery/metaSession.ts`:

```ts
/**
 * Sesi browser bersama untuk pembacaan halaman Meta.
 *
 * MASALAH YANG DISELESAIKAN: sebelumnya tiap post dibaca DUA kali — sekali
 * lewat `fetchPublicPostDetail` (ambil caption) dan sekali lewat
 * `pageTextReader` (ambil komentar) — dan tiap pembacaan me-launch browser
 * BARU. Dengan gerbang jeda 20 detik per request Meta, satu run butuh ~60
 * pemuatan halaman ≈ 30 menit. Tak ada yang akan menunggu itu di panel.
 *
 * PERBAIKAN: satu browser per batch, banyak tab. Satu pemuatan per post
 * mengambil caption (dari meta tag) DAN teks halaman (komentar) sekaligus —
 * memotong jumlah request ke Meta 50%.
 *
 * Gerbang jeda 20 detik TETAP berlaku: `awaitHostGate` dipanggil sebelum
 * tiap `page.goto`, dan `threads.net` & `instagram.com` berbagi pemilik
 * "meta" sehingga keduanya tak bisa saling membanjiri.
 */

import { assertSafeUrl } from "@/utils/ssrf";
import { logger } from "@/lib/logger";
import { awaitHostGate } from "./hostThrottle";

/** Timeout render per halaman (milidetik). */
const RENDER_TIMEOUT_MS = 30_000;

/** Batas waktu per post (milidetik) — satu post rusak tak boleh menggagalkan run. */
const POST_TIMEOUT_MS = 30_000;

/** Jeda setelah halaman dimuat, sebelum teks dibaca (milidetik). */
const SETTLE_MS = 3_000;

/**
 * User-Agent yang dipakai repo untuk merender halaman publik.
 *
 * WAJIB sama dengan `socialPublicFallback.service.ts` — UA berbeda bisa
 * membuat Meta menyajikan halaman berbeda.
 */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil: string; timeout: number }) => Promise<unknown>;
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  close: () => Promise<void>;
};

type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};
```

Lalu ekspor tipe & implementasi:

```ts
export interface MetaPostRead {
  caption: string | null;
  authorName: string | null;
  authorHandle: string | null;
  postedAt: Date | null;
  mediaUrl: string | null;
  pageText: string;
  notFound: boolean;
}

export interface MetaSession {
  readPost(url: string): Promise<MetaPostRead | null>;
  close(): Promise<void>;
}

/** Membungkus promise dengan batas waktu. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/**
 * Membuat sesi browser untuk satu batch pembacaan.
 *
 * Browser ditutup oleh pemanggil lewat `close()` — WAJIB dipanggil di
 * `finally`, kalau tidak proses Chromium menumpuk.
 */
export async function createMetaSession(): Promise<MetaSession> {
  // Dynamic import: Puppeteer tak ter-load saat boot API, dan mock test
  // (`vi.mock("puppeteer")`) pasti mengintercepts dynamic import.
  const { launch } = await import("puppeteer");
  const browser = (await launch({
    headless: "shell",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  })) as unknown as PuppeteerBrowser;

  let closed = false;

  return {
    async readPost(url: string): Promise<MetaPostRead | null> {
      let page: PuppeteerPage | null = null;
      try {
        await assertSafeUrl(url);
        // Gerbang jeda per host Meta (≥20 detik). Berlaku juga untuk
        // pemanggilan manual dari panel admin.
        await awaitHostGate(url);

        page = await browser.newPage();
        await page.setUserAgent(BROWSER_USER_AGENT);
        await page.setViewport({ width: 1280, height: 1100 });

        await withTimeout(
          page.goto(url, { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS }),
          POST_TIMEOUT_MS,
          `Halaman ${url} melewati batas waktu ${POST_TIMEOUT_MS} ms.`
        );

        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

        // Skrip browser ditulis sebagai STRING murni, bukan arrow function:
        // tsx/esbuild menyisipkan helper `__name` ke arrow function yang
        // tak tersedia di konteks browser (ReferenceError).
        const raw = (await page.evaluate(
          `(() => {
            var doc = globalThis.document;
            function pickMeta(property) {
              var el = doc.querySelector('meta[property="' + property + '"]');
              return el ? el.getAttribute('content') : null;
            }
            function pickName(name) {
              var el = doc.querySelector('meta[name="' + name + '"]');
              return el ? el.getAttribute('content') : null;
            }
            var timeEl = doc.querySelector('time');
            return {
              title: doc.title || null,
              ogTitle: pickMeta('og:title'),
              ogDescription: pickMeta('og:description'),
              description: pickName('description'),
              ogImage: pickMeta('og:image'),
              publishedAt: timeEl
                ? (timeEl.getAttribute('datetime') || timeEl.textContent || null)
                : null,
              text: (doc.body && doc.body.innerText ? doc.body.innerText : '').slice(0, 8000)
            };
          })()`
        )) as {
          title: string | null;
          ogTitle: string | null;
          ogDescription: string | null;
          description: string | null;
          ogImage: string | null;
          publishedAt: string | null;
          text: string;
        };

        return parseMetaPost(raw);
      } catch (error) {
        logger.warn(
          `Gagal membaca halaman post ${url}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        return null;
      } finally {
        // Tab ditutup, browser tetap hidup untuk post berikutnya.
        await page?.close().catch(() => undefined);
      }
    },

    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await browser.close().catch(() => undefined);
    },
  };
}
```

Lalu fungsi parsing — **WAJIB menyalin logika parsing yang sudah ada** dari `socialPublicFallback.service.ts` (`fetchPublicPostDetail`, baris ~380–430) supaya hasilnya identik:

```ts
/** Hasil mentah dari evaluate, sebelum diparse. */
interface RawMetaPost {
  title: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  description: string | null;
  ogImage: string | null;
  publishedAt: string | null;
  text: string;
}

/**
 * Memparsen hasil mentah menjadi `MetaPostRead`.
 *
 * Logika caption DIBALIK dari `socialPublicFallback.service.ts`:
 * - Threads: `og:description` = caption polos.
 * - Instagram: `og:description` = "<likes> likes, <comments> comments - ...
 *   "caption"." → caption di bagian setelah tanda kutip.
 */
export function parseMetaPost(raw: RawMetaPost): MetaPostRead {
  const haystack = `${raw.title ?? ""} ${raw.text.slice(0, 400)}`.toLowerCase();
  const notFound =
    haystack.includes("isn't available") ||
    haystack.includes("isn’t available") ||
    haystack.includes("sorry, this page isn't available") ||
    haystack.includes("this page isn't available");

  const ogDescription = raw.ogDescription ?? "";
  let caption: string | null = null;

  const quoted = ogDescription.match(/:\s*"([\s\S]*)"/);
  if (quoted?.[1]) {
    caption = quoted[1].trim();
  } else {
    const suffixed = ogDescription.match(/^([\s\S]*)\s+-\s+@[^ ]+\s+on\s+.+$/);
    if (suffixed?.[1]) {
      caption = suffixed[1].trim();
    }
  }

  if (caption && caption.length > 1 && caption.startsWith('"') && caption.endsWith('"')) {
    caption = caption.slice(1, -1).trim();
  }

  // Posts Threads memakai `og:description` polos sebagai caption.
  if (!caption && raw.description && !/\d+\s+likes\b/i.test(raw.description)) {
    caption = raw.description.trim();
  }
  if (caption && caption.length === 0) caption = null;

  // Threads: og:title = "Nama (@handle) on Threads"
  const authorMatch = raw.ogTitle?.match(/^(.+?)\s*\(@([^)]+)\)/);
  const authorName = authorMatch?.[1]?.trim() ?? null;
  const authorHandle = authorMatch?.[2] ?? null;

  const postedAt = raw.publishedAt ? new Date(raw.publishedAt) : null;

  return {
    caption,
    authorName,
    authorHandle,
    postedAt: postedAt && !Number.isNaN(postedAt.getTime()) ? postedAt : null,
    mediaUrl: raw.ogImage || null,
    pageText: raw.text,
    notFound,
  };
}
```

> **PENTING — jangan tulis ulang logika parsing dari ingatan.** Buka `backend/src/services/socialPublicFallback.service.ts` baris 323–460, **salin** logika `fetchPublicPostDetail` ke `parseMetaPost` di atas (perbedaannya: `parseMetaPost` mengembalikan `pageText` dan tak mengembalikan `likeCount`/`commentCount`/media detail yang tak dipakai discovery). Perbedaan caption Threads vs Instagram harus persis sama — kalau tidak, caption IG akan kosong.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/projectMonitor/metaSession.test.ts`
Expected: PASS (5 test).

- [ ] **Step 5: Pakai sesi di `threads.ts`**

Di `backend/src/services/projectMonitor/discovery/threads.ts`:

1. Import `createMetaSession` dari `./metaSession`.
2. Di dalam `discoverThreads`, buat sesi **sekali** sebelum loop dan tutup di `finally`:

```ts
export async function discoverThreads(input: {
  tags: string[];
  limit: number;
  maxComments: number;
}): Promise<{ items: RawDiscoveryItem[]; error?: string }> {
  const items: RawDiscoveryItem[] = [];
  const seenUrls = new Set<string>();
  const seenPostIds = new Set<string>();
  const errors: string[] = [];

  // Satu browser per batch — bukan satu browser per post.
  let session: Awaited<ReturnType<typeof createMetaSession>> | null = null;
  try {
    session = await createMetaSession();
    // ... loop tag & url (kode yang sudah ada) ...
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Gagal menjalankan discovery Threads.");
  } finally {
    // Browser WAJIB ditutup — kalau tidak, proses Chromium menumpuk.
    await session?.close().catch(() => undefined);
  }

  return {
    items,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
```

3. **Ganti dua pemuatan jadi satu.** Di dalam loop post, ganti blok yang memanggil `fetchPublicPostDetail(link.url)` **dan** `pageTextReader(link.url)` dengan satu panggilan sesi:

```ts
        // SATU pemuatan halaman: caption (meta tag) + komentar (teks
        // halaman) diambil bersamaan. Sebelumnya dua pemuatan per post —
        // ini memotong jumlah request ke Meta 50%.
        const read = await session.readPost(link.url);
        if (!read || read.notFound || !read.caption) continue;

        const author = normalizeHandle(read.authorHandle);
        if (!author) continue;

        items.push({
          platform: "THREADS",
          username: author,
          displayName: read.authorName ?? null,
          profileUrl: `https://www.threads.net/@${author}`,
          evidenceText: read.caption,
          evidenceChannel: "POST",
          evidenceUrl: link.url,
          publishedAt: read.postedAt,
        });

        // Komentar — kanal bukti "COMMENT".
        if (input.maxComments > 0 && read.pageText) {
          for (const block of parseThreadsCommentBlocks(read.pageText).slice(
            0,
            input.maxComments,
          )) {
            const handle = normalizeHandle(block.username);
            if (!handle || handle === author) continue;
            items.push({
              platform: "THREADS",
              username: handle,
              displayName: null,
              profileUrl: `https://www.threads.net/@${handle}`,
              evidenceText: block.text,
              evidenceChannel: "COMMENT",
              evidenceUrl: link.url,
              publishedAt: read.postedAt,
            });
          }
        }
```

4. **Hapus** import `fetchPublicPostDetail` dari `threads.ts` (tak dipakai lagi) dan **hapus** `pageTextReader` / `setThreadsPageTextReader` — ganti dengan seam baru di bawah.

> **PENTING — test seam.** `threads.ts` punya `setThreadsPageTextReader(reader)` yang dipakai test untuk menyuntik pembaca teks halaman tanpa jaringan. Kalau `readPost` menggantikan `pageTextReader`, test lama (`backend/tests/projectMonitor/discovery.test.ts`) yang memakai seam itu akan mencoba membuka Chromium sungguhan.
>
> **Solusi: seam baru di `metaSession.ts`.** Tambahkan di `metaSession.ts`:
>
> ```ts
> /** Factory pembuatan sesi browser — bisa ditimpa test. */
> export type MetaSessionFactory = () => Promise<MetaSession>;
>
> let sessionFactory: MetaSessionFactory = createMetaSession;
>
> /** Mengganti pembuat sesi browser (dipakai test). */
> export function setMetaSessionFactory(factory: MetaSessionFactory): void {
>   sessionFactory = factory;
> }
>
> /** Mengembalikan factory yang sedang dipakai. */
> export function getMetaSessionFactory(): MetaSessionFactory {
>   return sessionFactory;
> }
> ```
>
> Lalu di `threads.ts` & `instagram.ts`, buat sesi lewat `getMetaSessionFactory()` — bukan `createMetaSession()` langsung.
>
> Test lama yang menyuntik `setThreadsPageTextReader` **harus diperbarui**: ganti penyuntikan reader dengan penyuntikan factory yang mengembalikan sesi palsu:
>
> ```ts
> setMetaSessionFactory(async () => ({
>   readPost: async (url) => ({
>     caption: "Butuh renovasi dapur",
>     authorName: "Budi",
>     authorHandle: "budi",
>     postedAt: new Date("2026-12-01T00:00:00.000Z"),
>     mediaUrl: null,
>     pageText: "Butuh renovasi dapur\nbudi:jewelry88\nMau juga renovasi",
>     notFound: false,
>   }),
>   close: async () => undefined,
> }));
> ```
>
> **Baca `backend/tests/projectMonitor/discovery.test.ts` dan `discovery.index.test.ts` SEBELUM menulis** — pastikan assertion lama (jumlah item, isi item, isi komentar) **tetap berlaku** setelah penggabungan pemuatan. Kalau test lama menghitung "browser di-launch N kali", angka itu berubah jadi 1 per batch.

- [ ] **Step 6: Pakai sesi di `instagram.ts`**

Di `backend/src/services/projectMonitor/discovery/instagram.ts`, terapkan pola yang sama:

1. Import `createMetaSession` dan `setMetaSessionFactory` dari `./metaSession`.
2. Ganti `fetchPublicPostDetail(link.url)` + `pageTextReader(link.url)` dengan satu `session.readPost(link.url)`. Bedanya dari Threads: modul ini **memakai `detail.caption` sebagai konteks parsing komentar** (`parseInstagramCommentBlocks(pageText, { captionText: detail.caption })`) — jadi `read.caption` yang dipakai.
3. `fetchPublicProfile(profileUrl, handle)` (baca profil + bio) **tetap memakai** `socialPublicFallback.service.ts` — dibaca sekali per handle, bukan per post, jadi tak terlalu mahal dan tak perlu diubah.
4. `fetchPublicPostLinks(profileUrl)` (ambil daftar tautan post) **tetap** memakai `socialPublicFallback.service.ts`.
5. Hapus `readInstagramPageText` + `setInstagramPageTextReader`; ganti dengan `setMetaSessionFactory`.

> **Kenapa `fetchPublicProfile`/`fetchPublicPostLinks` tak ikut sesi?** Keduanya me-launch browser sendiri. Untuk handle tunggal, itu 2 browser per handle — masih dapat diterima. Mengubahnya jadi ikut sesi berarti `socialPublicFallback.service.ts` harus menerima browser dari luar → menyentuh 4 pemanggil lain. **Di luar scope task ini**; catat sebagai follow-up di §Catatan Pelaksanaan.

- [ ] **Step 7: Jalankan test discovery**

Run: `cd backend && npx vitest run tests/projectMonitor`
Expected: PASS. Bila test lama gagal karena seam `setThreadsPageTextReader` dihapus, **perbarui test lama** ke `setMetaSessionFactory` (lihat catatan Step 5).

- [ ] **Step 8: Verifikasi tipe**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: tidak ada error.

- [ ] **Step 9: Ukur perbaikan secara nyata (opsional tapi disarankan)**

Run: `cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"` lalu hitung durasi.
Expected: durasi turun drastis dibanding baseline (>540 detik). **Catat angkanya di deskripsi commit** — ini bukti lever 50% bekerja. Bila mesin sedang diblokir Meta, catat honestly bahwa probe tak bisa dijalankan dan jangan mengarang angka.

- [ ] **Step 10: Commit**

```bash
git add backend/src/services/projectMonitor/discovery/metaSession.ts \
        backend/src/services/projectMonitor/discovery/threads.ts \
        backend/src/services/projectMonitor/discovery/instagram.ts \
        backend/tests/projectMonitor/metaSession.test.ts \
        backend/tests/projectMonitor/discovery.test.ts \
        backend/tests/projectMonitor/discovery.index.test.ts
git commit -m "perf(project-monitor): satu browser per batch + satu pemuatan per post (potong request Meta 50%)"
```

---

## Task 5 (bagian 1): Modul Social SEO Murni (checker per platform)

**Files:**
- Create: `backend/src/services/socialSeo.service.ts`
- Test: `backend/tests/socialSeo.service.test.ts`

**Interfaces:**
- Consumes: tidak ada. Modul **murni** — tanpa Prisma, tanpa axios, tanpa fs.
- Produces:

  ```ts
  /** Platform yang didukung checker. */
  export type SocialSeoPlatform =
    | "instagram" | "tiktok" | "threads" | "facebook" | "youtube" | "linkedin";

  /** Status tiap pemeriksaan — sama seperti `seo.service.ts`. */
  export type SocialSeoCheckStatus = "good" | "warning" | "bad";

  export interface SocialSeoCheck {
    /** Id stabil untuk field yang diperiksa. */
    id: string;
    /** Label Bahasa Indonesia untuk UI. */
    label: string;
    status: SocialSeoCheckStatus;
    message: string;
  }

  /** Satu field yang wajib diisi per platform. */
  export interface SocialSeoFieldSpec {
    /** Kunci field — sama dengan kunci di `SocialSeoInput`. */
    key: SocialSeoFieldKey;
    label: string;
    /** Field wajib terisi; kalau kosong → `bad`. Kalau opsional & kosong → `warning`. */
    required: boolean;
    /** Panjang minimum (kalimat). */
    minLength?: number;
    /** Panjang maksimum (kalimat). */
    maxLength?: number;
    /** Batas jumlah hashtag untuk field ini. */
    maxHashtags?: number;
    /** Platform tempat field ini wajib (bila ada, field lain jadi opsional). */
    onlyFor?: SocialSeoPlatform[];
  }

  export type SocialSeoFieldKey =
    | "caption" | "altText" | "nameField" | "bio" | "subtitle" | "onScreenText"
    | "postBody" | "pageName" | "location" | "title" | "description"
    | "headline" | "about" | "skills";

  export interface SocialSeoInput {
    platform: SocialSeoPlatform;
    /** Caption / isi post utama. */
    caption?: string | null;
    altText?: string | null;
    nameField?: string | null;
    bio?: string | null;
    subtitle?: string | null;
    onScreenText?: string | null;
    postBody?: string | null;
    pageName?: string | null;
    location?: string | null;
    title?: string | null;
    description?: string | null;
    headline?: string | null;
    about?: string | null;
    skills?: string | null;
    /** Target keyword — satu frasa utama. */
    primaryKeyword?: string | null;
    /** Caption post terbaik terakhir sebagai pembanding. */
    bestPreviousCaptions?: string[];
  }

  export interface SocialSeoAnalysis {
    platform: SocialSeoPlatform;
    /** Skor 0–100. */
    score: number;
    /** Grade ringkas. */
    grade: "baik" | "cukup" | "kurang";
    checks: SocialSeoCheck[];
    /** Hasil deteksi AI slop — diisi Task 6. */
    slop: SlopResult;
    /** True bila konten butuh label AI. */
    needsAiLabel: boolean;
  }

  export function analyzeSocialSeo(input: SocialSeoInput): SocialSeoAnalysis;
  export function socialSeoPlatformSpecs(platform: SocialSeoPlatform): SocialSeoFieldSpec[];
  export function socialSeoAllPlatforms(): SocialSeoPlatform[];
  ```

> **Bentuk `SocialSeoInput` — sudah diputuskan (menaati builder-check #7).** Satu payload untuk **satu platform** — mengikuti pola repo (`generatePostSchema` di `seo-ai.routes.ts` juga satu platform per panggilan). Field yang tak relevan untuk platform itu diabaikan. Field opsional yang kosong → `warning`; field wajib yang kosong → `bad`. Skor 0–100 dihitung deterministik dari bobot tiap check.

> **Modul `socialSeoSlop.service.ts` (Task 6) harus ada SEBELUM Task 5 selesai**, karena `SocialSeoAnalysis.slop` merujuk tipe `SlopResult`. **Urutan eksekusi: Task 6 lebih dulu**, lalu Task 5. Task 6 menjelaskan dirinya sendiri dan tidak bergantung pada Task 5.

- [ ] **Step 1: Tulis test failing — aturan per platform**

> **Task ini dieksekusi dalam dua bagian.** Bagian 1 (di bawah) menulis test; bagian 2 ("Task 5 (bagian 2)") mengimplementasikan analyzer. `Task 6` (deteksi AI slop) **dijalankan lebih dulu** karena `SocialSeoAnalysis.slop` merujuk tipe `SlopResult`.

Buat `backend/tests/socialSeo.service.test.ts`:

```ts
/**
 * REGRESI CHECKER SOCIAL SEO.
 *
 * Modul murni: tanpa Prisma, tanpa jaringan, tanpa fs.
 */

import { describe, expect, it } from "vitest";
import {
  analyzeSocialSeo,
  socialSeoAllPlatforms,
  socialSeoPlatformSpecs,
} from "@/services/socialSeo.service";

describe("socialSeoPlatformSpecs", () => {
  it("mencakup enam platform", () => {
    expect(socialSeoAllPlatforms()).toHaveLength(6);
  });

  it("Instagram punya field caption, alt text, name field, dan bio", () => {
    const keys = socialSeoPlatformSpecs("instagram").map((s) => s.key);
    expect(keys).toContain("caption");
    expect(keys).toContain("altText");
    expect(keys).toContain("nameField");
    expect(keys).toContain("bio");
  });

  it("Instagram membatasi hashtag di 5", () => {
    const spec = socialSeoPlatformSpecs("instagram").find((s) => s.key === "caption");
    expect(spec?.maxHashtags).toBe(5);
  });

  it("Threads membatasi hashtag di 3", () => {
    const spec = socialSeoPlatformSpecs("threads").find((s) => s.key === "postBody");
    expect(spec?.maxHashtags).toBe(3);
  });

  it("YouTube wajibkan title dan description", () => {
    const keys = socialSeoPlatformSpecs("youtube").map((s) => s.key);
    expect(keys).toContain("title");
    expect(keys).toContain("description");
  });

  it("LinkedIn wajibkan headline dan about", () => {
    const keys = socialSeoPlatformSpecs("linkedin").map((s) => s.key);
    expect(keys).toContain("headline");
    expect(keys).toContain("about");
  });
});

describe("analyzeSocialSeo — kelengkapan field", () => {
  it("menandai field wajib kosong sebagai bad", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    const altText = hasil.checks.find((c) => c.id === "altText");
    expect(altText?.status).toBe("bad");
  });

  it("menandai field opsional kosong sebagai warning", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur",
      altText: "Dapur sebelum dan sesudah renovasi",
    });
    const nameField = hasil.checks.find((c) => c.id === "nameField");
    expect(nameField?.status).toBe("warning");
  });

  it("memberi bad bila caption kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "" });
    const caption = hasil.checks.find((c) => c.id === "caption");
    expect(caption?.status).toBe("bad");
  });

  it("memberi bad bila postBody Threads kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "threads" });
    const postBody = hasil.checks.find((c) => c.id === "postBody");
    expect(postBody?.status).toBe("bad");
  });

  it("memberi bad bila caption hanya berisi emoji", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "🏠✨🔥" });
    const caption = hasil.checks.find((c) => c.id === "caption");
    expect(caption?.status).toBe("bad");
  });
});

describe("analyzeSocialSeo — batas hashtag", () => {
  it("memberi warning bila hashtag melebihi 5 di Instagram", () => {
    const caption = "Renovasi dapur #a #b #c #d #e #f";
    const hasil = analyzeSocialSeo({ platform: "instagram", caption });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("warning");
  });

  it("tidak memberi warning bila hashtag tepat 5 di Instagram", () => {
    const caption = "Renovasi dapur #a #b #c #d #e";
    const hasil = analyzeSocialSeo({ platform: "instagram", caption });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("good");
  });

  it("memberi warning bila hashtag melebihi 3 di Threads", () => {
    const hasil = analyzeSocialSeo({ platform: "threads", postBody: "Renovasi dapur #a #b #c #d" });
    const check = hasil.checks.find((c) => c.id === "hashtagCount");
    expect(check?.status).toBe("warning");
  });
});

describe("analyzeSocialSeo — fokus keyword", () => {
  it("memberi warning bila caption membahas lebih dari satu topik", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai. Sekarang giliran renovasi kamar.",
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordFocus");
    expect(check?.status).toBe("warning");
  });

  it("memberi good bila caption satu frasa utama", () => {
    const hasil = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai 12 hari, Rp 8 juta.",
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordFocus");
    expect(check?.status).toBe("good");
  });

  it("tidak memunculkan check keyword bila primaryKeyword kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    expect(hasil.checks.some((c) => c.id === "keywordFocus")).toBe(false);
  });
});

describe("analyzeSocialSeo — batas panjang YouTube", () => {
  it("memberi warning bila description di bawah 140 karakter", () => {
    const hasil = analyzeSocialSeo({
      platform: "youtube",
      title: "Renovasi Dapur 12 Hari",
      description: "Pendek.",
    });
    const check = hasil.checks.find((c) => c.id === "description");
    expect(check?.status).toBe("warning");
  });

  it("memberi warning bila keyword tak ada di 5 kata pertama title", () => {
    const hasil = analyzeSocialSeo({
      platform: "youtube",
      title: "Proses renovasi dapur sederhana 2026",
      description: "x".repeat(150),
      primaryKeyword: "renovasi dapur",
    });
    const check = hasil.checks.find((c) => c.id === "keywordInTitle");
    expect(check?.status).toBe("warning");
  });
});

describe("analyzeSocialSeo — subtitle wajib untuk TikTok", () => {
  it("memberi bad bila subtitle kosong", () => {
    const hasil = analyzeSocialSeo({ platform: "tiktok", caption: "Proses renovasi" });
    const check = hasil.checks.find((c) => c.id === "subtitle");
    expect(check?.status).toBe("bad");
  });
});

describe("analyzeSocialSeo — skor & grade", () => {
  it("skor berada di rentang 0-100", () => {
    const hasil = analyzeSocialSeo({ platform: "instagram", caption: "Renovasi dapur" });
    expect(hasil.score).toBeGreaterThanOrEqual(0);
    expect(hasil.score).toBeLessThanOrEqual(100);
  });

  it("skor konten lengkap lebih tinggi dari konten kosong", () => {
    const lengkap = analyzeSocialSeo({
      platform: "instagram",
      caption: "Renovasi dapur selesai 12 hari, Rp 8 juta. #renovasi #dapur #rumah #interior #proyek",
      altText: "Dapur sebelum dan sesudah renovasi di Bekasi",
      nameField: "Sanata Construction",
      bio: "Kontraktor rumah & renovasi di Bekasi",
      primaryKeyword: "renovasi dapur",
    });
    const kosong = analyzeSocialSeo({ platform: "instagram" });
    expect(lengkap.score).toBeGreaterThan(kosong.score);
  });
});
```

---

## Task 6: Deteksi "AI Slop" (Heuristik Murni)

> **Task ini dieksekusi SEBELUM Task 5** — `SocialSeoAnalysis.slop` merujuk tipe `SlopResult` dari modul ini.

**Files:**
- Create: `backend/src/services/socialSeoSlop.service.ts`
- Test: `backend/tests/socialSeoSlop.service.test.ts`

**Interfaces:**
- Consumes: tidak ada. Modul **murni**.
- Produces:

  ```ts
  /** Tingkat keyakinan caption terdeteksi generik. */
  export type SlopLevel = "bersih" | "perlu-perhatian" | "generik";

  /** Satu temuan heuristik. */
  export interface SlopFinding {
    /** Id heuristik — stabil, dipakai test. */
    id: string;
    label: string;
    message: string;
  }

  export interface SlopResult {
    level: SlopLevel;
    /** 0–100; makin tinggi makin generik. */
    score: number;
    findings: SlopFinding[];
    /** True bila caption ditandai perlu ditulis ulang. */
    flagged: boolean;
  }

  export function detectSlop(
    caption: string,
    options?: { bestPreviousCaptions?: string[] }
  ): SlopResult;
  ```

> **Sumber "3 post terbaik terakhir" — sudah diputuskan (menaati builder-check #8).** `SocialPost` (`schema.prisma:458`) berisi post milik akun terdaftar **dan** hasil scraping akun pihak lain — memakainya untuk "post terbaik" menghasilkan data garbage. Post milik Sanata sendiri ada di `OmnichannelBroadcastLog.renderedMessage` (`schema.prisma:1102`). Jadi `bestPreviousCaptions` **di supplying caller** sebagai array caption — modul tak tahu asal-usulnya. Modul murni, mudah diuji.

> **Heuristik #2 ("cover handle lalu tebak akunnya") & #4 ("≥1 detail spesifik") — deterministic.**
> - #2 disederhanakan: caption yang **tidak memuat satu pun token yang tidak generik** (tak ada angka rupiah, tak ada nama kota/propinsi, tak ada nama objek bangunan) → temuan "terlalu generik".
> - #4: caption harus punya **≥1 detail spesifik** — salah satu dari: angka (digit), nominal ("Rp"/"rupiah"), nama kota Indonesia dari daftar tetap, atau nama objek bangunan ("dapur", "atap", "pondasi", …). Tanpa itu → temuan "tanpa detail spesifik".
> - Satu heuristik menggabungkan #2 dan #4: "generic" (tak ada detail spesifik).

> **Lima heuristik final** (semua deterministik, bisa diuji):
> 1. `openingGeneric` — pembuka generik ("Here's what nobody tells you", "Everyone knows", "In today's world", …).
> 2. `genericPhrase` — frasa filler AI ("dalam dunia konstruksi yang semakin berkembang", "tak pernah mengecewakan", …).
> 3. `noSpecificDetail` — tak ada detail spesifik (angka / nominal / kota / objek bangunan).
> 4. `tooUniform` — caption terlalu mirip caption post terbaik sebelumnya (kemiripan token ≥ 0.8).
> 5. `tooFormal` — "baca keras-keras": kalimat terlalu panjang (> 40 kata) ATAU rasio kata filler generik tinggi.

- [ ] **Step 1: Tulis test failing**

Buat `backend/tests/socialSeoSlop.service.test.ts`:

```ts
/**
 * REGRESI DETEKSI AI SLOP.
 *
 * Heuristik murni & deterministik — tanpa LLM, tanpa jaringan.
 */

import { describe, expect, it } from "vitest";
import { detectSlop } from "@/services/socialSeoSlop.service";

describe("detectSlop — caption bersih", () => {
  it("tidak menandai caption spesifik sebagai generik", () => {
    const hasil = detectSlop(
      "Renovasi dapur rumah Ibu di Bekasi selesai 12 hari, biaya Rp 8 juta, garansi 2 tahun."
    );
    expect(hasil.flagged).toBe(false);
    expect(hasil.level).toBe("bersih");
  });

  it("tidak menandai caption yang menyebut angka dan kota", () => {
    const hasil = detectSlop("Pengecoran lantai 2 rumah di Bandung, 45 juta, 3 minggu.");
    expect(hasil.findings.some((f) => f.id === "noSpecificDetail")).toBe(false);
  });
});

describe("detectSlop — pembuka generik", () => {
  it("menandai pembuka generik", () => {
    const hasil = detectSlop("Here's what nobody tells you about renovasi rumah. Biaya 5 juta.");
    const finding = hasil.findings.find((f) => f.id === "openingGeneric");
    expect(finding).toBeTruthy();
  });

  it("menandai pembuka 'In today's world'", () => {
    const hasil = detectSlop("In today's world, everyone knows rumah harus nyaman. Biaya 5 juta.");
    expect(hasil.findings.some((f) => f.id === "openingGeneric")).toBe(true);
  });
});

describe("detectSlop — frasa filler AI", () => {
  it("menandai frasa filler generik", () => {
    const hasil = detectSlop(
      "Dalam dunia konstruksi yang semakin berkembang, kami hadir untuk membantu Anda."
    );
    expect(hasil.findings.some((f) => f.id === "genericPhrase")).toBe(true);
  });
});

describe("detectSlop — tanpa detail spesifik", () => {
  it("menandai caption tanpa angka, nominal, atau objek bangunan", () => {
    const hasil = detectSlop("Kami menyediakan jasa konstruksi terbaik untuk Anda.");
    expect(hasil.findings.some((f) => f.id === "noSpecificDetail")).toBe(true);
  });
});

describe("detectSlop — kemiripan dengan post terbaik", () => {
  it("menandai caption yang terlalu mirip post sebelumnya", () => {
    const caption =
      "Renovasi dapur rumah Ibu di Bekasi selesai 12 hari dengan biaya Rp 8 juta dan garansi 2 tahun.";
    const hasil = detectSlop(caption, {
      bestPreviousCaptions: [caption],
    });
    expect(hasil.findings.some((f) => f.id === "tooUniform")).toBe(true);
  });

  it("tidak menandai caption yang berbeda dari post sebelumnya", () => {
    const hasil = detectSlop("Pengecoran lantai 2 rumah di Bandung, 45 juta, 3 minggu.", {
      bestPreviousCaptions: ["Renovasi dapur rumah Ibu di Bekasi selesai 12 hari, biaya Rp 8 juta."],
    });
    expect(hasil.findings.some((f) => f.id === "tooUniform")).toBe(false);
  });
});

describe("detectSlop — level & skor", () => {
  it("skor berada di rentang 0-100", () => {
    const hasil = detectSlop("Halo dunia");
    expect(hasil.score).toBeGreaterThanOrEqual(0);
    expect(hasil.score).toBeLessThanOrEqual(100);
  });

  it("caption generik mendapat level generik", () => {
    const hasil = detectSlop(
      "Dalam dunia konstruksi yang semakin berkembang, kami hadir untuk membantu Anda. Here's what nobody tells you about renovasi."
    );
    expect(hasil.level).toBe("generik");
    expect(hasil.flagged).toBe(true);
  });

  it("tidak melempar error untuk caption kosong", () => {
    const hasil = detectSlop("");
    expect(hasil.level).toBe("bersih");
  });
});
```

> **Catatan — semua string di atas sudah berupa kalimat Indonesia bersih.**
> Dua string yang sebelumnya dibuat berantakan ("formerly …?" dan "evacuate") sudah diganti pada Step 1 di atas. Teks yang tak logis membuat ekspektasi ambigu — korus uji harus jelas.
- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd backend && npx vitest run tests/socialSeoSlop.service.test.ts`
Expected: FAIL — modul belum ada.

- [ ] **Step 3: Implementasikan `socialSeoSlop.service.ts`**

Buat `backend/src/services/socialSeoSlop.service.ts`:

```ts
/**
 * Deteksi "AI slop" pada caption media sosial.
 *
 * YANG DINYATAKAN DI SINI: ini heuristik, bukan klasifikasi sempurna.
 * Yang ia tangkap adalah pola generik yang terdokumentasi (riset 50 sumber),
 * bukan menilai caption secara estetis.
 *
 * Modul murni — tanpa LLM, tanpa jaringan, tanpa database — supaya bisa
 * diuji tanpa layanan apa pun dan hasilnya deterministik.
 */

export type SlopLevel = "bersih" | "perlu-perhatian" | "generik";

export interface SlopFinding {
  id: string;
  label: string;
  message: string;
}

export interface SlopResult {
  level: SlopLevel;
  score: number;
  findings: SlopFinding[];
  flagged: boolean;
}

/** Pembuka generik yang sering dipakai caption AI. */
const OPENING_GENERIC = [
  "here's what nobody tells you",
  "heres what nobody tells you",
  "everyone knows",
  "in today's world",
  "in todays world",
  "you won't believe",
  "you wont believe",
  "let that sink in",
  "this changes everything",
  "wait until you see",
];

/** Frasa filler khas caption AI. */
const GENERIC_PHRASES = [
  "dalam dunia konstruksi yang semakin berkembang",
  "di era yang semakin modern",
  "tak pernah mengecewakan",
  "tidak pernah mengecewakan",
  "solusi terbaik untuk",
  "layanan unggulan kami",
  "kami hadir untuk membantu",
  "bersama-sama kita wujudkan",
  "mari kita wujudkan",
  "komitmen kami terhadap",
];

/** Nama kota Indonesia — dipakai sebagai sinyal detail spesifik. */
const KOTA = [
  "jakarta", "bandung", "surabaya", "medan", "makassar", "semarang", "yogyakarta",
  "sleman", "bogor", "depok", "tangerang", "bekasi", "karawang", "cikarang",
  "purwakarta", "sumedang", "garut", "sukabumi", "ciamis", "denpasar", "badung",
  "gianyar", "mojokerto", "malang", "kediri", "gresik", "sidoarjo", "solo",
  "surakarta", "karanganyar", "sragen", "bantul", "kulon progo", "kebumen",
  "purworejo", "magentang",
];

/** Objek bangunan — sinyal detail spesifik. */
const OBJEK_BANGUNAN = [
  "dapur", "kamar", "atap", "pondasi", "lantai", "denah", "keramik", "plafon",
  "ruang", "dinding", "semen", "bata", "mandor", "tukang", "beton", "pintu",
  "jendela", "garasi", "teras", "tangga", "pembongkaran",
];

/** Kata filler generik — dipakai untuk deteksi "terlalu kaku". */
const KATA_FILLER = [
  "yang", "dengan", "untuk", "dari", "pada", "adalah", "akan", "dapat",
  "telah", "sudah", "hingga", "serta", "juga", "atau", "dalam",
];

function normalisasi(text: string): string {
  return (text ?? "").toLowerCase().trim();
}

/** Menghitung token unik dari teks. */
function tokenize(text: string): string[] {
  return normalisasi(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Menghitung kemiripan token (Jaccard) dua teks. */
function similaritasToken(a: string, b: string): number {
  const setA = new Set(tokenize(a));
  const setB = new Set(tokenize(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let irisan = 0;
  for (const token of setA) {
    if (setB.has(token)) irisan += 1;
  }
  return irisan / (setA.size + setB.size - irisan);
}

/** Mendeteksi apakah teks punya minimal satu detail spesifik. */
function punyaDetailSpesifik(text: string): boolean {
  const haystack = normalisasi(text);
  // Angka (termasuk nominal).
  if (/\d/.test(haystack)) return true;
  // Nominal rupiah.
  if (/\b(rp|rupiah|jt|juta|miliar|ribu)\b/.test(haystack)) return true;
  // Kota.
  if (KOTA.some((kota) => haystack.includes(kota))) return true;
  // Objek bangunan.
  if (OBJEK_BANGUNAN.some((objek) => haystack.includes(objek))) return true;
  return false;
}

/** Deteksi caption generik. */
export function detectSlop(
  caption: string,
  options?: { bestPreviousCaptions?: string[] }
): SlopResult {
  const haystack = normalisasi(caption);
  const findings: SlopFinding[] = [];

  if (!haystack) {
    return { level: "bersih", score: 0, findings: [], flagged: false };
  }

  // 1. Pembuka generik.
  const opening = OPENING_GENERIC.find((frasa) => haystack.includes(frasa));
  if (opening) {
    findings.push({
      id: "openingGeneric",
      label: "Pembuka generik",
      message: `Caption dibuka dengan pola generik "${opening}". Pembuka seperti ini mudah dikenali pembaca sebagai caption AI.`,
    });
  }

  // 2. Frasa filler AI.
  const filler = GENERIC_PHRASES.find((frasa) => haystack.includes(frasa));
  if (filler) {
    findings.push({
      id: "genericPhrase",
      label: "Frasa filler AI",
      message: `Caption memuat frasa generik "${filler}". Ganti dengan detail khusus proyek Anda.`,
    });
  }

  // 3. Tanpa detail spesifik.
  if (!punyaDetailSpesifik(caption)) {
    findings.push({
      id: "noSpecificDetail",
      label: "Tanpa detail spesifik",
      message:
        "Caption tak memuat angka, nominal, nama kota, atau objek bangunan. Tambahkan satu detail nyata agar tak bisa dipakai bisnis lain.",
    });
  }

  // 4. Terlalu mirip post terbaik sebelumnya.
  const pembanding = options?.bestPreviousCaptions ?? [];
  const palingMirip = pembanding.reduce(
    (maks, teks) => Math.max(maks, similaritasToken(caption, teks)),
    0
  );
  if (palingMirip >= 0.8) {
    findings.push({
      id: "tooUniform",
      label: "Terlalu mirip post sebelumnya",
      message: `Caption hamper identik dengan post terbaik sebelumnya (kemiripan ${Math.round(palingMirip * 100)}%). Posting caption yang sama berulang menurunkan engagement.`,
    });
  }

  // 5. Terlalu kaku saat dibaca aloud.
  const token = tokenize(caption);
  const jumlahKata = token.length;
  const kataFiller = token.filter((t) => KATA_FILLER.includes(t)).length;
  const rasioFiller = jumlahKata > 0 ? kataFiller / jumlahKata : 0;
  const kalimatTerlaluPanjang = jumlahKata > 40;
  if (kalimatTerlaluPanjang || rasioFiller >= 0.45) {
    findings.push({
      id: "tooFormal",
      label: "Terlalu kaku",
      message:
        "Caption terlalu panjang atau terlalu banyak kata penghubung — caption sulit dibaca keras-keras.",
    });
  }

  // Skor: tiap temuan menyumbang bobot yang sama.
  const BOBOT_PER_TEMUAN = 25;
  const score = Math.min(100, findings.length * BOBOT_PER_TEMUAN);

  const level: SlopLevel =
    findings.length >= 3 ? "generik" : findings.length >= 1 ? "perlu-perhatian" : "bersih";

  return {
    level,
    score,
    findings,
    flagged: findings.length >= 2,
  };
}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `cd backend && npx vitest run tests/socialSeoSlop.service.test.ts`
Expected: PASS (11 test).

- [ ] **Step 5: Verifikasi tipe**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
Expected: tidak ada error.

- [ ] **Step 6: Commit**

```bash
git add backend/src/services/socialSeoSlop.service.ts \
        backend/tests/socialSeoSlop.service.test.ts
git commit -m "feat(seo): heuristik deteksi AI slop untuk caption media sosial"
```

## Task 5 (bagian 2): Implementasi analyzer Social SEO

> **Bagian 2 dari Task 5** — test sudah ditulis pada Task 5 bagian 1 (Step 1). Bagian ini hanya berisi langkah implementasi. **Urutan eksekusi: Task 6 lebih dulu** agar `SlopResult` sudah tersedia, lalu kembali ke sini. Langkah di bawah bernomor 2–6 agar menyambung dengan Task 5 bagian 1.

**Files:**
- Modify: `backend/src/services/socialSeo.service.ts`
- Test: `backend/tests/socialSeo.service.test.ts`

**Interfaces:**
- Consumes: `SlopResult` dan `detectSlop(caption, { bestPreviousCaptions })` dari `socialSeoSlop.service.ts`.
- Produces: `SocialSeoAnalysis`, `SocialSeoFieldSpec`, `SocialSeoInput`, dan `socialSeoPlatformSpecs()` untuk controller API dan panel frontend.

- [ ] **Step 2: Implementasikan spesifikasi field per platform**

Gunakan satu tabel konfigurasi immutable agar aturan tidak bercabang di banyak `if`. Konfigurasi final harus persis berikut; istilah "wajib" berarti status `bad` bila kosong, sedangkan field profil yang diberi tanda opsional menghasilkan `warning` bila kosong.

| Platform | Field `required` | Field opsional | Batas |
|---|---|---|---|
| `instagram` | `caption`, `altText` | `nameField`, `bio` | hashtag maksimal 5 |
| `tiktok` | `caption`, `subtitle`, `onScreenText` | — | hashtag maksimal 5 |
| `threads` | `postBody` | `bio` | hashtag maksimal 3 |
| `facebook` | `caption`, `altText`, `pageName` | `location` | tidak ada batas hashtag |
| `youtube` | `title`, `description` | — | hashtag maksimal 3; keyword di 5 kata pertama title; description 140–160 karakter |
| `linkedin` | `headline`, `about`, `skills` | — | `about`/tagline yang dipakai checker maksimal 156 karakter |

Field yang tidak tercantum pada platform tidak menghasilkan check. `caption` untuk TikTok/Instagram dan `postBody` untuk Threads diperlakukan sebagai teks utama; helper normalisasi harus trim whitespace, menganggap string emoji-only sebagai kosong, dan tidak mengubah isi yang dikirim kembali ke klien.

> **Penyimpangan dari spec §B.2 yang sudah diputuskan.** Spec menempatkan `nameField` + `bio` (Instagram) dan `bio` (Threads) sebagai field **wajib**; di sini `nameField`/`bio`/`location` menjadi **opsional** (kosong → `warning`, bukan `bad`). Alasannya: field profil sering dikosongkan admin yang sedang fokus pada satu post, dan menjadikannya `bad` membuat skor tak berguna. `caption`/`postBody`/`altText`/`title`/`description`/`headline`/`about`/`skills`/`subtitle`/`onScreenText`/`pageName` tetap wajib.

- [ ] **Step 3: Implementasikan scoring dan heuristik keyword**

Implementasikan fungsi murni berikut di file yang sama:

```ts
function countHashtags(text: string): number;
function containsEmojiOnly(text: string): boolean;
function countPrimaryTopicMentions(text: string, primaryKeyword: string): number;
function buildSocialSeoChecks(input: SocialSeoInput): SocialSeoCheck[];
function scoreChecks(checks: SocialSeoCheck[]): { score: number; grade: SocialSeoAnalysis["grade"] };
```

Aturan yang harus dikunci oleh test:

1. Check field kosong wajib = `bad`, field kosong opsional = `warning`.
2. Field yang terlalu pendek/panjang = `warning`, kecuali field wajib yang kosong tetap `bad`.
3. Check `hashtagCount` = `warning` bila melebihi batas, dan `good` bila tepat di batas.
4. Check `keywordFocus` hanya dibuat ketika `primaryKeyword` terisi. Normalisasi token harus menemukan lebih dari satu topik berbeda (contoh `renovasi dapur` dan `renovasi kamar`) sebagai `warning`; satu topik yang sesuai keyword = `good`.
5. Check `keywordInTitle` hanya untuk YouTube bila `primaryKeyword` terisi; keyword harus muncul pada lima token pertama.
6. Skor memakai bobot tetap: `good = 1`, `warning = 0.5`, `bad = 0`; skor dibulatkan 0–100. Grade `baik` untuk skor ≥80, `cukup` untuk 55–79, dan `kurang` untuk <55. Bila tidak ada check, skor 0 dan grade `kurang`.
7. `slop` berasal dari `detectSlop(textUtama, { bestPreviousCaptions })`. Jangan membaca Prisma atau mengambil caption pembanding dari database di modul ini.
8. `needsAiLabel` berasal dari `requiresAiLabel ?? isAiGenerated ?? false`. Slop yang tinggi memberi peringatan, tetapi tidak mengubah checkbox label AI secara diam-diam.

Tambahkan ke `SocialSeoInput`:

```ts
isAiGenerated?: boolean;
requiresAiLabel?: boolean;
```

`requiresAiLabel` adalah keputusan pengguna yang ditampilkan sebagai checkbox; default UI/API boundary ditentukan pada Task 9. Pada fase ini nilainya adalah metadata checker, bukan kolom `SocialPost` dan bukan instruksi untuk menambahkan teks "AI" ke caption.

- [ ] **Step 4: Jalankan test unit analyzer**

Run: `cd backend && npx vitest run tests/socialSeoSlop.service.test.ts tests/socialSeo.service.test.ts`

Expected: PASS seluruh test slop dan analyzer; kedua service tetap tanpa import Prisma, axios, fs, atau module jaringan.

- [ ] **Step 5: Verifikasi tipe dan batas modul**

Run: `cd backend && npx tsc -p tsconfig.json --noEmit`

Expected: tidak ada error TypeScript. Lakukan pemeriksaan tekstual tambahan:

```bash
cd backend
grep -nE 'from "@/lib/prisma"|from "axios"|from "node:fs"' \
  src/services/socialSeo.service.ts src/services/socialSeoSlop.service.ts
```

Expected: tidak ada output.

- [ ] **Step 6: Commit analyzer**

```bash
git add backend/src/services/socialSeo.service.ts \
        backend/src/services/socialSeoSlop.service.ts \
        backend/tests/socialSeo.service.test.ts \
        backend/tests/socialSeoSlop.service.test.ts
git commit -m "feat(seo): tambah checker social SEO dan gate AI slop"
```

---

## Keputusan Arsitektur Final Bagian B

Keputusan berikut menutup gap builder-check sebelum implementasi endpoint dan UI:

1. **`requiresAiLabel`:** disimpan sebagai field pada payload checker dan state form Social SEO, bukan pada `SocialPost` atau `OmnichannelCampaign` pada iterasi ini. `SocialPost` mencampur post akun sendiri dengan hasil scraping pihak lain; `OmnichannelCampaign.messageTemplate` adalah template lintas kanal, bukan draft aset tunggal. Tidak ada model draft sosial yang dapat menyimpan asal AI dengan aman. UI wajib menampilkan checkbox dan status hasil analisis; publish tidak menyisipkan teks label otomatis karena API platform tidak seragam. Pembuatan model draft/persistensi label menjadi fase terpisah.
2. **`totalViews`:** tidak membuat kolom duplikat. Kolom database yang sudah ada, `SocialPost.viewCount`, adalah sumber total views; API dan UI mengekspos alias `totalViews` agar kontrak B.5 tetap jelas. Tidak melakukan rename/drop data lama.
3. **Kepemilikan metrik:** endpoint metrik hanya menerima post yang ditandai `raw.publishedBy === "sanata-panel"`. Post scraper pihak lain tidak boleh diberi metrik internal Sanata. Daftar post milik sendiri memakai predicate yang sama di service layer.
4. **`searchShare`:** dihitung backend sebagai `searchViews / totalViews * 100`, divalidasi 0–100, disimpan sebagai `Float?`, dan tidak dihitung ulang dari angka yang dikirim frontend. Jika `totalViews` belum tersedia, `searchShare` tetap `null`.
5. **Sumber data:** angka `searchViews`, `totalViews`, dan `searchQueries` dimasukkan manual dari analytics native platform; tidak ada scraping analytics, API lintas platform, atau tebakan angka nol. UI menampilkan catatan keterbatasan untuk platform tanpa data Search.
6. **Lokasi UI:** tab `Media Sosial` berada di `/admin/seo`, sesuai desain. Panel pengukuran manual berada di tab yang sama karena endpoint analyzer dan pengukuran dipakai dalam review konten yang sama; halaman `/admin/social-media` tidak digandakan.
7. **Router:** analyzer tetap dipasang pada `seo-ai.routes.ts` yang sudah dimount sebagai `/api/ai/seo`. Tidak membuat `/api/seo` baru. Metrik post memakai route existing `/api/social` karena resource-nya `SocialPost`.
8. **SEOAIPanel lama:** tidak dihidupkan ulang dalam task ini. Panel itu tidak terhubung ke halaman dan mengaktifkannya akan memperluas scope menjadi alur generate → draft → publish. SocialSeoPanel menerima caption manual atau hasil copy-paste AI, menjalankan gate yang sama, dan menampilkan `requiresAiLabel` secara eksplisit.

---

## Task 7: Endpoint Social SEO pada router existing

**Files:**
- Create: `backend/src/controllers/socialSeo.controller.ts`
- Create: `backend/src/validators/socialSeo.validator.ts`
- Modify: `backend/src/routes/seo-ai.routes.ts`
- Test: `backend/tests/socialSeo.routes.test.ts`

**Interfaces:**
- Consumes: `analyzeSocialSeo(input)` dan `socialSeoAllPlatforms()` dari Task 5; `asyncHandler`, `ApiError`, serta middleware router existing.
- Produces:

  ```ts
  // POST /api/ai/seo/social/analyze
  type SocialSeoAnalyzeResponse = { success: true; data: SocialSeoAnalysis };

  // GET /api/ai/seo/social/platforms
  type SocialSeoPlatformsResponse = {
    success: true;
    data: Array<{ platform: SocialSeoPlatform; fields: SocialSeoFieldSpec[] }>;
  };
  ```

- [ ] **Step 1: Tulis test failing untuk kontrak validator dan controller**

Buat `backend/tests/socialSeo.routes.test.ts` dengan **pola dua lapis** yang sudah dipakai `backend/tests/expense.routes.test.ts`:

1. **Lapis tekstual** — baca `backend/src/routes/seo-ai.routes.ts` dengan `readFileSync` lalu `expect(isi).toContain('router.post("/social/analyze"')` dan `expect(isi).toContain('router.get("/social/platforms"')`. Assertion ini juga membuktikan endpoint **tidak** didaftarkan di router lain: tambahkan `expect(isi).not.toContain("/api/seo")`.
2. **Lapis perilaku** — `vi.hoisted` + `vi.mock("@/services/socialSeo.service")`, lalu panggil controller langsung dengan `req`/`res` tiruan (helper `reqTiruan`/`resTiruan` dari `expense.routes.test.ts`), dan tunggu satu putaran event loop (`await new Promise((r) => setTimeout(r, 0))`) karena `asyncHandler` tak mengembalikan promise.

Assertion minimum:

```ts
it("meneruskan satu payload per platform ke analyzer", async () => {
  // analyzeSocialSeo mock; jalankan controller.analyze dengan body { platform: "instagram", ... }
  // expect(analyzeSocialSeo).toHaveBeenCalledWith(expect.objectContaining({ platform: "instagram" }))
  // expect(terkirim.body).toEqual({ success: true, data: hasilMock })
});

it("menolak platform di luar enam platform checker sebelum service", async () => {
  // platform: "twitter" -> ZodError diteruskan ke next; analyzer tidak dipanggil
});

it("mengembalikan metadata field dari GET platforms", async () => {
  // expect(terkirim.body.data).toHaveLength(6)
});
```

> **Pola mock yang sudah dipakai repo.** `expense.routes.test.ts` memakai `vi.hoisted(() => ({ ... }))` untuk kumpulan mock, lalu `vi.mock("@/services/...")` mengembalikan objek itu. Ikuti persis — jangan mencampur `vi.mock` dan `vi.hoisted` dengan bentuk lain, karena `vi.mock` di-hoist ke atas modul import.

- [ ] **Step 2: Jalankan test route untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialSeo.routes.test.ts`

Expected: FAIL karena controller, validator, dan route baru belum tersedia.

- [ ] **Step 3: Implementasikan validator dan controller**

`socialSeo.validator.ts` mengekspor `socialSeoInputSchema` dan `socialSeoAnalyzeSchema`. Schema menerima enam platform checker, field teks nullable/optional maksimal 10.000 karakter, `primaryKeyword` maksimal 160 karakter, `bestPreviousCaptions` maksimal 3 item masing-masing 10.000 karakter, serta boolean `isAiGenerated` dan `requiresAiLabel`. Gunakan `.strict()` agar field typo tidak masuk ke analyzer.

`socialSeo.controller.ts` mengekspor:

```ts
export const analyze = asyncHandler(async (req, res) => {
  const input = socialSeoAnalyzeSchema.parse(req.body);
  const result = analyzeSocialSeo(input);
  res.json({ success: true, data: result });
});

export const platforms = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: socialSeoAllPlatforms().map((platform) => ({
      platform,
      fields: socialSeoPlatformSpecs(platform),
    })),
  });
});
```

Jika `ZodError`, biarkan middleware error existing mengubahnya ke bad request sesuai konvensi route lain; jangan mengekspos stack trace atau data AI provider.

Tambahkan ke `seo-ai.routes.ts` setelah route middleware existing:

```ts
router.post("/social/analyze", socialSeoController.analyze);
router.get("/social/platforms", socialSeoController.platforms);
```

Jangan menambah import `seo.service.ts` atau memanggil `seoAIService` untuk analyzer deterministik.

> **Jangan sentuh `generatePostSchema`.** Endpoint lama `POST /ai/seo/generate-post` memakai schema sendiri dengan platform `instagram | linkedin | twitter | facebook`. Schema Social SEO punya daftar platform sendiri (enam platform checker) dan **tidak** boleh digabung ke schema lama — kalau digabung, enum lama ikut berubah dan caller existing bisa breakage. Endpoint lama tetap apa adanya.

- [ ] **Step 4: Jalankan test route dan analyzer**

Run: `cd backend && npx vitest run tests/socialSeo.routes.test.ts tests/socialSeo.service.test.ts tests/socialSeoSlop.service.test.ts`

Expected: PASS; payload invalid tidak memanggil service, payload valid mengembalikan `score`, `grade`, `checks`, `slop`, dan `needsAiLabel`.

- [ ] **Step 5: Commit endpoint analyzer**

```bash
git add backend/src/controllers/socialSeo.controller.ts \
        backend/src/validators/socialSeo.validator.ts \
        backend/src/routes/seo-ai.routes.ts \
        backend/tests/socialSeo.routes.test.ts
git commit -m "feat(seo): expose social SEO analyzer melalui route admin"
```

---

## Task 8: Metrik `searchShare` manual untuk SocialPost

**Files:**
- Modify: `backend/prisma/schema.prisma:458-489`
- Create: `backend/prisma/migrations/<YYYYMMDDHHMMSS>_add_social_search_metrics/migration.sql` — folder migration dibuat otomatis oleh `cd backend && npx prisma migrate dev --name add_social_search_metrics`; isi file migration tetap ditulis manual sesuai format repo (lihat Step 3).
- Modify: `backend/src/validators/social.validator.ts`
- Modify: `backend/src/services/social.service.ts`
- Modify: `backend/src/controllers/social.controller.ts`
- Modify: `backend/src/routes/social.routes.ts`
- Test: `backend/tests/socialMetrics.service.test.ts`
- Test: `backend/tests/social.routes.test.ts` — buat bila belum ada; jika sudah ada, tambahkan case tanpa menghapus test existing.

**Interfaces:**
- Consumes: `SocialPost.viewCount` sebagai total views dan marker `raw.publishedBy` dari `publishViaBrowserSession`.
- Produces:

  ```ts
  export interface SocialPostMetricsInput {
    searchViews?: number | null;
    totalViews?: number | null;
    searchQueries?: string[] | null;
  }

  export interface SocialPostMetricsView {
    postId: string;
    searchViews: number | null;
    totalViews: number | null;
    searchQueries: string[] | null;
    searchShare: number | null;
    limitation: string | null;
  }

  export function calculateSearchShare(
    searchViews: number | null,
    totalViews: number | null
  ): number | null;

  export async function updateOwnPostMetrics(
    postId: string,
    input: SocialPostMetricsInput
  ): Promise<SocialPostMetricsView>;
  ```

- [ ] **Step 1: Tulis test failing untuk kalkulasi dan validasi batas**

Buat test murni untuk `calculateSearchShare`:

```ts
it("menghitung persentase search views dengan dua desimal", () => {
  expect(calculateSearchShare(25, 200)).toBe(12.5);
});

it("mengembalikan null bila total views belum ada", () => {
  expect(calculateSearchShare(10, null)).toBeNull();
});

it("menolak search views yang lebih besar dari total views", () => {
  expect(() => calculateSearchShare(201, 200)).toThrow();
});

it("mengembalikan nol bila total views positif dan search views nol", () => {
  expect(calculateSearchShare(0, 200)).toBe(0);
});
```

Tambahkan test service dengan Prisma mock untuk memastikan post tanpa `raw.publishedBy === "sanata-panel"` ditolak sebagai `ApiError`, bukan diperbarui. Uji juga partial update: field yang tidak dikirim mempertahankan nilai lama; `totalViews` yang masuk dipetakan ke `viewCount`.

- [ ] **Step 2: Jalankan test metrik untuk memastikan gagal**

Run: `cd backend && npx vitest run tests/socialMetrics.service.test.ts`

Expected: FAIL karena helper dan service belum ada.

- [ ] **Step 3: Tambahkan kolom database tanpa menduplikasi total views**

Pada `SocialPost` tambahkan:

```prisma
/// Views yang berasal dari sumber Search menurut analytics native.
searchViews   Int?
/// Daftar kueri yang membawa traffic Search.
searchQueries Json?
/// Persentase searchViews terhadap viewCount, 0–100.
searchShare   Float?
```

Jangan menambahkan `totalViews`; `viewCount` tetap dipakai untuk kompatibilitas scraper dan API lama. Buat migrasi SQL dengan `ALTER TABLE "SocialPost" ADD COLUMN ...` yang mengikuti format migrasi repo. Tidak melakukan backfill karena data lama tidak memiliki asal Search yang dapat dipercaya. Jalankan `npx prisma generate` setelah schema berubah.

- [ ] **Step 4: Implementasikan service dan endpoint update**

Di `social.service.ts`, implementasikan `calculateSearchShare` sebagai fungsi tanpa I/O: nilai null menghasilkan null; nilai negatif, non-integer, atau `searchViews > totalViews` ditolak; `totalViews === 0` hanya boleh bila `searchViews` juga 0 dan hasilnya null. Bulatkan ke dua angka desimal sebelum menyimpan.

`updateOwnPostMetrics` harus:

1. mencari `SocialPost` berdasarkan id;
2. menolak bila tidak ada atau marker `raw.publishedBy` bukan `"sanata-panel"`;
3. memakai nilai lama untuk field yang tidak dikirim;
4. menormalisasi `searchQueries` dengan trim, buang string kosong, deduplikasi case-insensitive, maksimal 50 item;
5. menghitung `searchShare` dari nilai final di backend;
6. melakukan satu `prisma.socialPost.update` dan mengembalikan bentuk alias `totalViews: row.viewCount`;
7. mengembalikan `limitation` untuk `THREADS` dan `FACEBOOK`: data Search native tidak tersedia/seragam. Untuk platform checker lain yang tidak ada di enum `SocialPlatform`, jangan membuat post palsu — platform tersebut hanya dianalisis, bukan diukur melalui endpoint ini.

Tambahkan validator `socialPostMetricsSchema` ke `social.validator.ts`:

```ts
z.object({
  searchViews: z.number().int().nonnegative().nullable().optional(),
  totalViews: z.number().int().nonnegative().nullable().optional(),
  searchQueries: z.array(z.string().trim().min(1).max(160)).max(50).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Minimal satu metrik wajib diisi")
```

Tambahkan controller `updatePostMetrics` yang mem-parse body, memanggil service, dan mengembalikan `{ success: true, data }`. Tambahkan route setelah `GET /posts`:

```ts
router.patch("/posts/:id/metrics", socialController.updatePostMetrics);
```

Route tetap dijaga middleware ADMIN/EDITOR di level router. Jangan menerima `searchShare` dari body; nilai itu selalu hasil kalkulasi server.

- [ ] **Step 5: Tambahkan `isOwnedBySanata` pada daftar post tanpa membocorkan raw**

Di mapper `listPosts`, hitung `isOwnedBySanata` dari `row.raw` dan kirim field boolean itu bersama alias metrik berikut:

```ts
{
  ...postView,
  isOwnedBySanata,
  searchViews: row.searchViews,
  totalViews: row.viewCount,
  searchQueries: normalisasiQueries(row.searchQueries),
  searchShare: row.searchShare,
}
```

Jangan mengirim `raw` ke frontend. Tambahkan test bahwa post pihak lain tetap terlihat di daftar umum bila memang sudah ada, tetapi `isOwnedBySanata` false dan tidak dapat diedit lewat endpoint metrik.

- [ ] **Step 6: Uji route, migration schema, dan response alias**

Run:

```bash
cd backend
npx prisma generate
npx vitest run tests/socialMetrics.service.test.ts tests/social.routes.test.ts tests/projectMonitor/schema.test.ts
npx tsc -p tsconfig.json --noEmit
```

Expected: test metrik dan route PASS; `searchShare` tidak bisa dipalsukan dari payload; `totalViews` muncul di response sebagai alias `viewCount`; generated Prisma Client mengenali tiga field baru.

Sebelum migration diterapkan pada database bersama, jalankan `npm run verify:env` dari root dan gunakan `npx prisma migrate deploy` pada environment target. Jangan mencetak nilai `.env` atau melakukan `migrate reset`.

- [ ] **Step 7: Commit metrik**

```bash
git add backend/prisma/schema.prisma \
        backend/prisma/migrations/*_add_social_search_metrics/migration.sql \
        backend/src/validators/social.validator.ts \
        backend/src/services/social.service.ts \
        backend/src/controllers/social.controller.ts \
        backend/src/routes/social.routes.ts \
        backend/tests/socialMetrics.service.test.ts \
        backend/tests/social.routes.test.ts
git commit -m "feat(social): simpan metrik traffic search pada post milik sendiri"
```

---

## Task 9: Tab Media Sosial dan input metrik pada halaman SEO

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/seo/components/SeoDashboardTabs.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/seo/components/SocialSeoPanel.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/seo/components/SocialSeoPanel.test.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/seo/page.tsx`
- Modify: `frontend-next/src/lib/adminResources.ts` atau create `frontend-next/src/lib/socialSeoResources.ts` untuk fungsi browser-only yang diperlukan
- Modify: `frontend-next/package.json` bila script `test` belum tersedia
- Read before edit: `frontend-next/AGENTS.md`

**Interfaces:**
- Consumes: props server SEO yang sudah dipakai `page.tsx`; `adminFetch` hanya dari Client Component; endpoint Task 7 dan Task 8.
- Produces: tab `Ringkasan` dan `Media Sosial`, form per platform, panel hasil analyzer, checkbox `requiresAiLabel`, dan form metrik manual.

- [ ] **Step 1: Tulis test failing untuk tab, payload, dan feedback**

Buat test `SocialSeoPanel.test.tsx` menggunakan Testing Library + jsdom yang sudah terpasang. Mock `@/lib/adminApi.client` atau resource client, bukan `fetch` global yang mengabaikan wrapper auth. Minimal assertions:

```tsx
it("menampilkan field yang berubah saat platform berpindah", async () => {
  // Instagram menampilkan caption/altText/nameField/bio;
  // YouTube menampilkan title/description dan batas karakter.
});

it("mengirim satu payload per platform ke endpoint analyzer", async () => {
  // klik Analisis; expect adminFetch("/ai/seo/social/analyze", { method: "POST", ... })
  // body memuat platform, primaryKeyword, bestPreviousCaptions, requiresAiLabel.
});

it("menampilkan bad, warning, dan good dari response tanpa menghitung ulang skor", async () => {
  // badge memakai checks[].status dan menampilkan score/grade dari backend.
});

it("default checkbox label AI aktif untuk sumber caption AI", async () => {
  // pilih sumber AI; expect checkbox requiresAiLabel checked; uncheck menampilkan peringatan.
});

it("menyimpan metrik manual tanpa mengirim searchShare", async () => {
  // body hanya searchViews, totalViews, searchQueries; response menampilkan searchShare server.
});

it("menampilkan catatan keterbatasan dan tidak menganggap data kosong sebagai nol", async () => {
  // limitation tampil; searchShare null ditampilkan "belum tersedia".
});
```

Tambahkan test render tab dari `SeoDashboardTabs`: render awal tetap menunjukkan konten ringkasan server, klik `Media Sosial` menampilkan panel client, dan panel tidak mengakses `document.cookie` dari Server Component.

- [ ] **Step 2: Jalankan test frontend untuk memastikan gagal**

Run: `cd frontend-next && npx vitest run "src/app/admin/(dashboard)/seo/components/SocialSeoPanel.test.tsx"`

Expected: FAIL karena tab dan panel belum ada.

- [ ] **Step 3: Ekstrak state tab tanpa mengubah page menjadi Client Component**

Buat `SeoDashboardTabs.tsx` dengan directive `"use client"`. `page.tsx` tetap `async` Server Component dan tetap mengambil statistik/settings di server. Pindahkan hanya state tab ke wrapper client; props ringkasan harus berupa serializable data. Jangan import `adminApi.client` ke `page.tsx`, karena helper itu membaca cookie browser dan akan gagal/401 di Server Component.

Struktur render:

```tsx
<SeoDashboardTabs
  overview={<OverviewContent ... />}
  social={<SocialSeoPanel />}
/>
```

Gunakan tombol tab yang aksesibel (`role="tab"`, `aria-selected`, `aria-controls`) dan pertahankan tema/utility class yang sudah dipakai halaman SEO; jangan membuat route baru.

- [ ] **Step 4: Implementasikan `SocialSeoPanel` per platform**

Panel harus menyimpan `platform`, field input sesuai metadata platform, `primaryKeyword`, `bestPreviousCaptions` maksimal tiga, `isAiGenerated`, dan `requiresAiLabel`. Metadata field boleh berasal dari konstanta frontend yang identik dengan response backend agar form dapat dirender sebelum request; jangan menganggap metadata frontend sebagai sumber aturan validasi akhir.

Alur submit:

1. validasi field wajib yang diketahui di client untuk feedback cepat;
2. kirim satu payload ke endpoint analyzer melalui `adminFetch` dengan **path relatif** `/ai/seo/social/analyze` — `adminFetch` sudah menambah prefix `NEXT_PUBLIC_API_URL` (yang berakhiran `/api`), jadi path absolut `/api/ai/seo/...` akan jadi dobel prefix;
3. render `checks`, `score`, `grade`, `slop.findings`, dan `needsAiLabel` dari response server;
4. bila `slop.flagged`, status menjadi "Perlu ditulis ulang" — bukan disable permanen dan bukan auto-rewrite;
5. bila `requiresAiLabel` dicentang, tampilkan badge "Wajib label AI" dan catatan bahwa checkbox adalah metadata review, bukan penambahan teks caption;
6. cegah double submit, tampilkan error API tanpa membocorkan stack trace, dan reset hasil hanya ketika pengguna mengganti platform atau menekan reset.

Komponen harus berupa functional component React 19, tidak memakai Server Action untuk endpoint ini, dan tidak mengimpor `SEOAIPanel` lama.

- [ ] **Step 5: Tambahkan form pengukuran manual pada panel yang sama**

Sediakan picker post milik sendiri dari endpoint daftar post (`adminFetch` path relatif `/social/posts`; prefix `/api` ditambahkan otomatis oleh wrapper) yang hanya menampilkan entri `isOwnedBySanata: true` yang dikirim backend. Form metrik:

- `totalViews` (dipetakan backend ke `viewCount`) integer ≥0;
- `searchViews` integer ≥0 dan tidak boleh melebihi total views;
- `searchQueries` textarea satu kueri per baris;
- tombol Simpan mengirim metrik ke endpoint `PATCH` dengan path relatif `/social/posts/:id/metrics` (prefix `/api` otomatis dari `adminFetch`);
- kolom `searchShare` hanya read-only dari response;
- Threads/Facebook menampilkan limitation yang jelas dan tidak memberi default 0.

Setelah save, baca response endpoint dan render ulang row yang sama; jangan mengklaim tersimpan hanya karena request resolve. Bila endpoint mengembalikan 404/400, pertahankan input pengguna dan tampilkan pesan kesalahan.

- [ ] **Step 6: Tambahkan script test frontend bila perlu dan jalankan test**

Jika `frontend-next/package.json` belum memiliki script `test`, tambahkan `"test": "vitest run"`; jangan mengubah konfigurasi lint/build yang ada. Jalankan:

```bash
cd frontend-next
npx vitest run "src/app/admin/(dashboard)/seo/components/SocialSeoPanel.test.tsx"
npx tsc --noEmit
```

> **Path test memakai tanda kurung.** Folder `(dashboard)` adalah route group Next.js — path test-nya `src/app/admin/(dashboard)/seo/components/SocialSeoPanel.test.tsx`. Tulis dalam tanda kutip agar shell tak memperlakukan kurung sebagai subshell.

Expected: PASS test panel/tab dan tidak ada error TypeScript. Setelah itu jalankan `npm run lint` pada frontend untuk menangkap import Client/Server yang salah.

- [ ] **Step 7: Commit UI Social SEO**

```bash
git add "frontend-next/src/app/admin/(dashboard)/seo/page.tsx" \
        "frontend-next/src/app/admin/(dashboard)/seo/components/" \
        frontend-next/src/lib/adminResources.ts \
        frontend-next/package.json
git commit -m "feat(seo): tambah tab social SEO dan input metrik search"
```

---

## Task 10: Integrasi end-to-end Project Monitor dan regresi lintas modul

**Files:**
- Modify only if tests expose a gap: `backend/src/services/projectMonitor/*`, `backend/src/controllers/projectMonitor.controller.ts`, `backend/src/validators/projectMonitor.validator.ts`, `frontend-next/src/app/admin/(dashboard)/growth-engine/components/ProjectWatchPanel.tsx`, `frontend-next/src/lib/projectMonitorResources.ts`
- Test additions: existing tests under `backend/tests/projectMonitor/` and `frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx`

**Interfaces:**
- Consumes: output Task 1–4 (`createWatch`, `deriveWatchTags`, role/intensity classifier, `deadlineMs`, shared session) dan source discovery yang sudah ada.
- Produces: alur UI `Buat Pantauan → Jalankan → hasil parsial/selesai → promosi/delete` yang dapat diverifikasi tanpa browser publik atau kredensial.

- [ ] **Step 1: Jalankan test unit dan integration Project Monitor sebelum perubahan tambahan**

Run:

```bash
cd backend
npx vitest run tests/projectMonitor/signals.test.ts \
  tests/projectMonitor/service.test.ts \
  tests/projectMonitor/scheduler.test.ts \
  tests/projectMonitor/discovery.test.ts \
  tests/projectMonitor/discovery.index.test.ts \
  tests/projectMonitor/schema.test.ts
```

Expected: PASS untuk test yang terkait. Bila baseline sudah memiliki kegagalan, catat file gagal dan bandingkan dengan baseline `git stash --keep-index` tanpa menghapus perubahan pengguna.

- [ ] **Step 2: Verifikasi korpus 16 kalimat peran dan gate signal**

Test regresi `backend/tests/projectMonitor/signals.role.test.ts` harus memuat nilai eksplisit berikut, bukan hanya `role !== undefined`:

| Teks | Role | Label | Signal |
|---|---|---|---|
| Rumah saya di Bekasi, minat renovasi dapur | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Punya rumah di Bekasi, minat renovasi dapur, berapa biayanya? | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Butuh mandor untuk bangun rumah 2 lantai | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Cari borongan tukang buat renovasi kamar | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Renovasi rumah saya budget 350 juta, sudah pondasi | `PEMILIK_PROYEK` | `HOT_LEAD` | `true` |
| Saya kontraktor, kami terima bangun borongan | `KONTRAKTOR` | `GENERAL_DISCUSSION` | `false` |
| Mandor berpengalaman, saya terima bangun rumah di Bekasi | `KONTRAKTOR` | `GENERAL_DISCUSSION` | `false` |
| Kami borongan mulai 3 juta per meter, portofolio bisa dilihat | `KONTRAKTOR` | `GENERAL_DISCUSSION` | `false` |
| Jasa renovasi kitchen dan kamar mandi, hubungi saya | `KONTRAKTOR` | `ASKING_INFO` | `true` |
| Distributor besi ready stok, harga bangun rumah paling murah | `MATERIAL` | `GENERAL_DISCUSSION` | `false` |
| 10 tips bangun rumah murah untuk pemula | `KOMENTATOR` | `GENERAL_DISCUSSION` | `false` |
| Rumah ku masih kosong, sekarang mau di renovasi total | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Tanah saya 200 meter, mau dibangun rumah 2 lantai | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Renovasi rumah nenek di Semarang, cari tukang berpengalaman | `PEMILIK_PROYEK` | `ASKING_INFO` | `true` |
| Jual semen dan bata ready stok gudang material | `MATERIAL` | `GENERAL_DISCUSSION` | `false` |
| Rumah di Arlington itu kelihatan aneh, ya? | `KOMENTATOR` | `GENERAL_DISCUSSION` | `false` |

Tabel di atas memuat 16 kasus — sama dengan `KORPUS` di Task 2. Setiap kasus harus menegaskan evidence phrase, domain-object token, dan penolakan instructional marker. Pastikan `analyzeSignal(text)` boleh memberi skor analitis, tetapi `isProjectSignal(text)` menjadi satu-satunya gate sebelum persist/contact.

- [ ] **Step 3: Verifikasi form dan deadline secara terpisah**

Run:

```bash
cd frontend-next
npx vitest run "src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx"
cd ../backend
npx vitest run tests/projectMonitor/service.test.ts tests/projectMonitor/scheduler.test.ts
```

Expected: submit form memanggil `createWatch` dengan tags hasil algoritma backend; run default memakai 180.000 ms, custom deadline 10.000–900.000 ms diterima, nilai di luar batas ditolak, dan hasil parsial menyimpan outcome yang sudah selesai tanpa menandai source yang belum selesai sebagai sukses.

- [ ] **Step 4: Verifikasi shared browser session dan satu loading post**

Run: `cd backend && npx vitest run tests/projectMonitor/discovery.test.ts tests/projectMonitor/discovery.index.test.ts tests/projectMonitor/discovery.openSources.test.ts tests/projectMonitor/hostThrottle.test.ts`

> **Jangan pakai wildcard di argumen `vitest run`** — filter CLI adalah pencocokan substring, bukan glob shell. Tulis nama file lengkap satu per satu seperti di atas.

Expected: satu browser/session dipakai per run/source, tab dibuka/ditutup sesuai lifecycle, tidak ada `launch()` di dalam loop post, dan caption/detail/comment untuk satu URL diambil melalui satu alur pemuatan. Test harus memakai mock loader; tidak membuka situs publik.

- [ ] **Step 5: Commit integrasi Project Monitor**

```bash
git add backend/src/services/projectMonitor \
        backend/src/controllers/projectMonitor.controller.ts \
        backend/src/validators/projectMonitor.validator.ts \
        "frontend-next/src/app/admin/(dashboard)/growth-engine/components/" \
        frontend-next/src/lib/projectMonitorResources.ts \
        backend/tests/projectMonitor/ \
        "frontend-next/src/app/admin/(dashboard)/growth-engine/components/WatchForm.test.tsx"
git commit -m "feat(project-monitor): tuntaskan discovery prospek dan deadline run"
```

---

## Task 11: Gate verifikasi akhir dan acceptance criteria

**Files:**
- No production file by default — unless a gate below fails and the fix touches a file named in that gate's task.
- Modify: hanya test/dokumen yang gagal pada gate di atas; jangan sentuh perubahan working-tree milik pekerjaan lain.

**Interfaces:**
- Consumes: semua output Task 1–10.
- Produces: bukti command aktual, migrasi yang dapat diterapkan, dan daftar acceptance criteria yang seluruhnya terverifikasi.

- [ ] **Step 1: Audit perubahan dan isolasi scope**

Run:

```bash
git status --short
git diff --check
git diff --stat
```

Pastikan perubahan fitur hanya berada pada file yang disebut plan. Jangan `git add -A`; stage file per task agar perubahan site-content/theme atau pekerjaan pengguna lain tidak ikut commit.

- [ ] **Step 2: Jalankan gate environment tanpa mencetak secret**

Run: `npm run verify:env`

Expected: exit code 0. Jika gagal karena environment, perbaiki hanya template/config yang memang menjadi scope; jangan mencetak isi `.env`, token, password, atau connection string.

- [ ] **Step 3: Jalankan seluruh backend verification**

Run:

```bash
cd backend
npx prisma generate
npx tsc -p tsconfig.json --noEmit
npx vitest run
```

Expected: typecheck dan seluruh test backend PASS. Bila ada kegagalan baseline, jalankan ulang baseline tanpa perubahan fitur dan laporkan himpunan file gagal; jangan mengubah acceptance menjadi "test yang relevan saja" tanpa catatan.

- [ ] **Step 4: Jalankan seluruh frontend verification**

Run:

```bash
cd frontend-next
npx tsc --noEmit
npx vitest run
npm run lint
npm run build
```

Expected: semua command exit code 0. Build harus menggunakan satu proses Next pada satu waktu; jangan menjalankan build paralel dengan server yang menahan file output.

- [ ] **Step 5: Verifikasi kontrak endpoint secara tekstual**

Run:

```bash
cd backend
grep -R -n 'social/analyze\|social/platforms' src/routes/seo-ai.routes.ts
grep -R -n 'posts/:id/metrics' src/routes/social.routes.ts
```

Expected: endpoint analyzer hanya berada di `seo-ai.routes.ts` di bawah `/api/ai/seo`; endpoint metrik berada di `/api/social`; tidak ada `seo.routes.ts` atau `/api/seo` baru.

- [ ] **Step 6: Checklist acceptance**

Nyatakan task selesai hanya bila seluruh baris berikut dibuktikan oleh test atau inspeksi runtime:

- [ ] Admin dapat membuat watch dari UI; payload berisi `name`, `keywords`, handle yang sudah dinormalisasi, dan tags deterministik.
- [ ] `isProjectSignal` menolak tutorial/instructional marker dan kontraktor yang sedang menawarkan jasa; pemilik proyek dengan bukti domain lolos.
- [ ] Satu run default memiliki deadline 180 detik, menyimpan hasil parsial secara eksplisit, dan tidak menggantung karena source lambat.
- [ ] Discovery memakai browser/session bersama dan tidak membuka browser per post; sumber terlarang tetap ditolak.
- [ ] Social SEO analyzer menerima satu payload satu platform, memeriksa field yang benar-benar relevan, batas hashtag, primary phrase, keyword title/description, dan mengembalikan score/checks.
- [ ] AI slop detector murni, deterministik, memiliki lima heuristik, dan hanya memberi flag/peringatan; tidak memanggil LLM.
- [ ] `requiresAiLabel` terlihat sebagai checkbox/metadata review dan default aktif untuk input bertanda AI; tidak disembunyikan atau disisipkan diam-diam ke caption.
- [ ] `searchViews`, alias `totalViews`, `searchQueries`, dan `searchShare` dapat disimpan melalui form manual untuk post milik Sanata; `searchShare` dihitung server dan tidak bisa dikirim langsung dari klien.
- [ ] UI menampilkan keterbatasan Threads/Facebook sebagai "belum tersedia", bukan angka nol.
- [ ] Semua route baru memakai auth/role existing dan tidak mencetak secret atau raw payload berlebihan.
- [ ] Backend typecheck/test dan frontend typecheck/test/lint/build lulus dari output tool terbaru.

- [ ] **Step 7: Commit dokumentasi plan/hasil verifikasi bila diperlukan**

Jangan membuat commit kosong. Jika implementer menambahkan catatan hasil verifikasi ke dokumen, stage hanya dokumen tersebut:

```bash
git add docs/superpowers/plans/2026-12-10-pencarian-prospek-dan-social-seo.md
git commit -m "docs(plan): lengkapi rencana discovery prospek dan social SEO"
```

<!-- END -->



