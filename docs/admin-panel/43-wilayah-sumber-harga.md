# 43. Wilayah & Sumber Harga

**URL**: `/admin/referensi-harga/wilayah`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")`

---

## Gambaran Umum

Halaman ini mengelola dua master data yang dipakai modul **Referensi Harga AHSP**:

| Tab | Isi | Tabel DB |
|-----|-----|----------|
| **Daerah** | Kota/kabupaten beserta provinsi & pulau | `Region` |
| **Sumber Harga** | Asal data harga (manual, import Excel, scraping) | `HargaSource` |

Kedua endpoint backend sudah tersedia sejak awal; halaman ini adalah lapisan UI
yang sebelumnya belum ada — tanpa halaman ini, user tidak bisa menambah daerah
baru dari panel dan hanya bisa rely on seed data.

---

## Tab: Daerah

### Kolom Tabel

| Kolom | Keterangan |
|-------|------------|
| **Kode** | Kode unik 3 huruf (mis. `JKT`). Otomatis uppercase. Maks 10 karakter |
| **Nama Daerah** | Nama kota/kabupaten (mis. `Jakarta`) |
| **Provinsi** | Opsional |
| **Pulau** | Opsional — dipakai untuk pengelompokan/urutan daftar |
| **Status** | Badge `Aktif` / `Nonaktif` |
| **Aksi** | Aktif/nonaktif · Ubah (pencil) · Hapus (trash) |

### Form Tambah / Ubah

| Field | Wajib | Aturan |
|-------|-------|--------|
| Kode | ✅ | Unik. Konflik → pesan "Region dengan kode X sudah ada" |
| Nama | ✅ | Maks 100 karakter |
| Provinsi | — | Maks 100 karakter |
| Pulau | — | Maks 50 karakter |

### Aturan Hapus

Backend menolak penghapusan bila region masih dipakai harga referensi:

```
Tidak dapat menghapus: region ini digunakan oleh N harga referensi
```

Delete region **wajib** lewat dialog konfirmasi (`ConfirmDialog`).

---

## Tab: Sumber Harga

### Kolom Tabel

| Kolom | Keterangan |
|-------|------------|
| **Nama** | Nama sumber data |
| **Jenis** | `Manual` · `Import Excel` · `Scraping` |
| **Base URL** | URL sumber untuk scraping (opsional) |
| **Scraping Terakhir** | Waktu scrape terakhir, `—` bila belum pernah |
| **Status** | Badge `Aktif` / `Nonaktif` |
| **Aksi** | Aktif/nonaktif · Ubah (pencil) · Hapus (trash) |

### Form Tambah / Ubah

| Field | Wajib | Aturan |
|-------|-------|--------|
| Nama | ✅ | Maks 100 karakter |
| Jenis | — | Enum `SourceType`: `MANUAL` / `EXCEL_IMPORT` / `SCRAPED` |
| Base URL | — | Harus URL valid |
| CSS Selectors | — | String bebas, mis. `harga: .price, satuan: .unit` |

---

## API Endpoints

Semua di bawah `requireAuth` + `requireRole("ADMIN", "EDITOR")`.

### Daerah

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| `GET` | `/api/harga-referensi/regions/list` | Daftar daerah aktif (diurutkan pulau → nama) |
| `GET` | `/api/harga-referensi/regions/list?includeInactive=1` | Daftar daerah aktif **dan** nonaktif |
| `POST` | `/api/harga-referensi/regions` | Tambah daerah |
| `PUT` | `/api/harga-referensi/regions/:id` | Ubah daerah (termasuk `isActive`) |
| `DELETE` | `/api/harga-referensi/regions/:id` | Hapus daerah (butuh role ADMIN) |

### Sumber Harga

| Method | Endpoint | Keterangan |
|--------|----------|------------|
| `GET` | `/api/harga-referensi/sources/list` | Daftar sumber aktif |
| `GET` | `/api/harga-referensi/sources/list?includeInactive=1` | Daftar sumber aktif **dan** nonaktif |
| `POST` | `/api/harga-referensi/sources` | Tambah sumber |
| `PUT` | `/api/harga-referensi/sources/:id` | Ubah sumber (termasuk `isActive`) |
| `DELETE` | `/api/harga-referensi/sources/:id` | Hapus sumber (butuh role ADMIN) |

### Aktivasi / Nonaktivasi

Tombol status memakai `PUT` dengan body `{ "isActive": false }`. Halaman
pengelolaan wilayah memanggil daftar **dengan** `includeInactive=1` supaya
daerah/sumber yang dinonaktifkan tetap terlihat dan bisa diaktifkan kembali —
tanpa itu, item nonaktif akan hilang dari UI dan mustahil dipulihkan.

---

## Catatan Teknis

### Dua sumber kebenaran untuk tipe data

`Region`, `HargaSource`, `HargaReferensi`, `HargaStatistics`, dan `HargaComparison`
didefinisikan **sekali** di `frontend-next/src/lib/hargaClient.ts`. `adminResources.ts`
hanya meng-`import type` dari sana — tidak mendefinisikan salinan. Kalau kedua file
mendefinisikan tipe yang sama, build gagal dengan error "not assignable".

### Server vs client API

| Konteks | Fungsi yang dipakai |
|---------|-------------------|
| Server Component (`page.tsx`) | `adminFetch` dari `@/lib/adminApi` (cookie server-side) |
| Client Component (`WilayahPanel.tsx`) | `adminFetch` dari `@/lib/adminApi.client` (cookie + header Authorization) |

`adminApi.client` membaca `document.cookie` — tidak ada di server. Memakainya di
Server Component berarti request tanpa header Authorization → 401.

### Pitfall: `NEXT_PUBLIC_API_TOKEN` mati

Dulu `referensi-harga/compare`, `referensi-harga/online`, dan
`referensi-harga/[id]/edit` mengirim header:

```ts
Authorization: `Bearer ${process.env.NEXT_PUBLIC_API_TOKEN || ""}`
```

Variabel itu **tidak pernah didefinisikan** di env mana pun (`.env`, `.env.local`,
`.env.example`). Akibatnya setiap request terkirim dengan `Bearer ` kosong dan
backend membalas **401 "Missing access token"** — seluruh halaman tersebut tidak
fungsional, bukan cuma satu tombol.

Perbaikan: semua panggilan memakai fungsi dari `@/lib/hargaClient` yang sudah
mengambil token dari cookie `admin_access`.

### Pitfall: `regionId: "default"`

`referensi-harga/online` menyimpan hasil scraping dengan `regionId: "default"` —
literal yang **tidak ada** di tabel `Region`. Foreign key violation → 500.

Perbaikan: halaman scraping kini punya dropdown "Region tujuan penyimpanan" yang
diisi dari `GET /harga-referensi/regions/list`, default ke region pertama.

### Pitfall: `useConfirm(true)` membuat dialog hapus tidak bisa dipakai

`useConfirm(pending)` memakai argumen `pending` untuk menentukan apakah tombol
konfirmasi tampil sebagai "Memproses..." (dan `disabled`). Kalau dipanggil
dengan `true` statis, dialog langsung tampil "Memproses..." dan tombol
konfirmasinya **tidak bisa diklik** — user tidak pernah bisa menyetujui
penghapusan.

Pola yang benar (dipakai seluruh halaman admin lain):

```tsx
const [isPending, startTransition] = useTransition();
const { ask, dialogProps } = useConfirm(isPending);
```

### Pitfall: `PUT` diam-diam membuang `isActive`

Controller menyalin field secara manual dari body hasil `zod.parse`. Field
yang tidak ikut disalin akan hilang — termasuk `isActive`, sehingga tombol
aktif/nonaktif tampak jalan tetapi statusnya tidak pernah berubah.

### Pitfall: validator menolak `null` untuk field opsional

Frontend mengirim `null` untuk field opsional yang dikosongkan (`province`,
`island`, `baseUrl`, `selectors`). Kalau schema hanya mengizinkan
`string | undefined`, request ditolak **422 "Expected string, received null"** —
user tidak bisa menyimpan daerah tanpa provinsi.

Perbaikan: `z.string().max(N).optional().nullable()`.

Catatan: nilai `null` **tidak boleh** di-transform jadi `undefined`
(`.transform(v => v ?? undefined)`), karena saat update nilai `null` akan
hilang dan user tidak bisa mengosongkan field yang sebelumnya terisi.
Service yang menerima `null` harus menyimpannya sebagai `null`.

### Pitfall: streaming Next.js butuh tab browser dalam keadaan visible

Halaman Next.js streamed (`template[id^="B:"]` + `div[id^="S:"]`) hanya
di-reveal lewat `requestAnimationFrame`. Browser yang sedang ter-minimise /
tab tersembunyi **tidak pernah menjalankan rAF**, sehingga halaman tertahan di
skeleton selamanya — bukan bug aplikasi.

Gejalanya: HTML sudah berisi isi halaman (`div` tersembunyi), tapi `main`
kosong dan spinner berputar tanpa henti. Solusi saat menguji: pastikan tab
browser aktif (`document.visibilityState === "visible"`).

---

## Troubleshooting

| Gejala | Penyebab | Solusi |
|--------|---------|--------|
| 401 saat memuat halaman | Cookie `admin_access` habis/kedaluwarsa | Logout lalu login ulang |
| "Host ... tidak ada di daftar izin scraping" | `SCRAPE_ALLOWED_HOSTS` diisi tapi host tidak ada di daftar | Tambahkan hostnya ke env, atau kosongkan nilainya |
| Hapus daerah ditolak | Region masih dipakai harga referensi | Hapus/tindahkan harga referensinya dulu |
| "Kode region sudah digunakan" | Kode duplikat | Gunakan kode berbeda |
| Daftar daerah kosong | Seed region belum dijalankan | `cd backend && npx tsx prisma/seed.ts` |

---

*Untuk detail menu Referensi Harga utama, lihat [Harga Satuan](#19-harga-satuan)
dan bagian Referensi Harga di README utama.*
