# Modul Pengeluaran Proyek — Design Doc

**Tanggal:** 2026-12-07
**Status:** scope dijawab pengguna lewat klarifikasi; keputusan sisanya dicatat di bawah

## Intent & Why

Pengawas lapangan mencatat pengeluaran nyata (pembelian material, transportasi,
konsumsi pekerja, sewa alat) dalam tabel manual seperti:

```
No. | Uraian Pengeluaran | Qty | Satuan | Harga
1   | Pembelian material | 2   | Pcs    | Rp50.000
2   | Transportasi       | 1   | Kali   | Rp100.000
3   | Konsumsi pekerja    | 5   | Orang  | Rp25.000
                                          Total
```

Hari ini catatan itu tidak punya tempat di sistem: grep di seluruh backend,
frontend, dan skema Prisma menemukan **nol** untuk `pengeluaran`/`expense`/
`realisasi biaya`. Modul Cash Advance (`CashAdvanceItem`) punya kolom yang mirip
tetapi berbeda makna: itu rincian *ration* uang muka — baris yang sudah didanai
dari DBM — bukan catatan belanja lapangan yang belum tentu berasal dari uang muka.

Jadi modul ini **baru**: satu dokumen "Pengeluaran" per proyek (RAB), berisi
banyak baris, dipakai lapangan sebagai sumber catatan kas keluar.

## Goals

- Mencatat pengeluaran lapangan per proyek dengan kolom persis seperti tabel
  acuan: nama kebutuhan, uraian penggunaan, volume, satuan, harga satuan, total
  (dihitung server), keterangan.
- Satu baris **Total** di kaki tabel — persis seperti tabel acuan.
- Rekap di layar: total pengeluaran, jumlah baris, dan pecahan per kategori.
- Bisa disunting dan dihapus bebas oleh editor (tanpa alur persetujuan atasan).

## Non-goals

- **Bukan PDF.** Tidak ada dokumen cetak bertanda tangan.
- **Bukan alur persetujuan.** Tidak ada status draft/submit/review. Langsung
  tersimpan.
- **Bukan modul global.** Tidak ada halaman admin-level lintas proyek.
  Semuanya terikat satu RAB.
- **Bukan pengganti DBM.** Tidak ada foreign key ke `CashAdvance`.
- Tidak ada ekspor CSV, tidak ada lampiran/foto bukti, tidak ada kolom tanggal
  per baris (kolom tanggal tidak ada di tabel acuan).

## Constraints (dari codebase yang sudah ada)

- Backend **CommonJS**, TypeScript strict, alias `@` → `backend/src`.
- Angka uang **selalu string** ke frontend (`Decimal.toString()`).
- Total baris **selalu dihitung server** dari `quantity × unitPrice`; nilai dari
  klien tak pernah dipercaya (pola `CashAdvanceItem`).
- Role `ADMIN` dan `EDITOR` boleh menulis. Route memakai `requireAuth` +
  `requireRole("ADMIN", "EDITOR")` + `writeLimiter` untuk mutasi.
- Semua mutasi mencatat `recordAudit`.
- Route statis/prefix **wajib** didaftarkan di atas route ber-parameter.
- Migration SQL **idempoten** (`DO $$ ... EXCEPTION WHEN duplicate_object`).
- Komentar kode & penjelasan logika bisnis dalam **Bahasa Indonesia**.

## Approaches

**A. Modul terpisah dengan tabel sendiri (DIPILIH).**
Model `Expense` (lembar catatan, satu per proyek) + `ExpenseItem` (baris).
Relasi 1-banyak. Endpoint per-proyek di router `/rab`, tab baru "Pengeluaran" di
`ProjectTabs`.

Trade-off: dua tabel baru, tapi tiap baris punya identitas sendiri, bisa
difilter per kategori, dan rekap per kategori jadi hitungan sederhana.

**B. Memakai `CashAdvanceItem` yang ada.**
Hanya menambah kolom kategori. Ditolak: `CashAdvanceItem` terikat pada satu
DBM (dana yang sudah dicairkan), sedangkan pengeluaran lapangan adalah catatan
*bebas* — tidak selalu dari uang muka. Menggabungkannya membuat "pengeluaran
tanpa DBM" mustahil dicatat dan mengubah makna DBM.

**C. JSON di dalam satu tabel `Rab`.**
Ditolak: tidak bisa difilter per kategori, tidak bisa diurutkan, dan rekap per
kategori harus dihitung di memori aplikasi.

## Keputusan yang saya ambil sendiri

**Tidak ada foreign key ke `CashAdvance`.** Alasan: (1) tidak ada alur
persetujuan, jadi tidak ada momen "sudah diperiksa" yang bisa membenarkan
keterkaitan; (2) sebagian besar pengeluaran lapangan dibayar langsung, bukan
dari uang muka; (3) sebuah FK akan membatasi penghapusan DBM dan menambah
kopel yang belum diminta. Bila suatu saat dibutuhkan, kolom teks bebas `note`
sudah cukup untuk menulis nomor DBM; kalau kelak butuh structured link, itu
perubahan terpisah.

**Tanpa kolom tanggal per baris.** Tabel acuan tidak punya kolom tanggal, dan
rekap yang diminta pemakai ("total, jumlah baris, per kategori") tak
memerlukan waktu. Menambahkannya berarti mengarang semantik yang tak ada di
dokumen acuan.

**Satu lembar per proyek, bukan satu lembar per tanggal.** Pemakai menjawab
"Modul baru: satu dokumen 'Pengeluaran' per proyek (RAB), berisi banyak baris".
Jadi `Rab` punya paling banyak satu `Expense`, dan `Expense` itu adalah lembar
catatan pengeluaran proyek tersebut. Semua baris adalah miliknya. Ini juga
memberi tempat untuk judul dan catatan umum tanpa mengarang struktur bertingkat.

## Model data

### `Expense` — lembar catatan pengeluaran satu proyek

| Field | Tipe | Catatan |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `rabId` | `String` | FK → `Rab.id`, `onDelete: Cascade`, **unik** — satu lembar per proyek |
| `title` | `String` | nama lembar, mis. "Pengeluaran Proyek" |
| `notes` | `String?` | catatan umum lembar |
| `createdAt` / `updatedAt` | `DateTime` | |
| `createdById` | `String?` | FK → `User.id`, `onDelete: SetNull` |

Relasi baru: `Rab.expenses Expense[]`, `User.expensesCreated Expense[]`.

### `ExpenseItem` — satu baris tabel pengeluaran

Kolom persis mengikuti tabel acuan:

| Field | Tipe | Kolom acuan |
|---|---|---|
| `id` | `String @id @default(cuid())` | |
| `expenseId` | `String` | FK → `Expense.id`, `onDelete: Cascade` |
| `order` | `Int @default(0)` | No. |
| `itemName` | `String` | Nama kebutuhan |
| `usage` | `String?` | Uraian penggunaan |
| `quantity` | `Decimal @db.Decimal(15, 3)` | Volume/Qty |
| `unit` | `String` | Satuan |
| `unitPrice` | `Decimal @db.Decimal(18, 2)` | Harga satuan |
| `total` | `Decimal @db.Decimal(18, 2)` | Total biaya (dihitung server) |
| `category` | `ExpenseCategory` | pengelompokan |
| `note` | `String?` | Keterangan |
| `createdAt` / `updatedAt` | `DateTime` | |

### `enum ExpenseCategory`

`MATERIAL`, `TENAGA`, `TRANSPORTASI`, `PERALATAN`, `LAINNYA`

Label Indonesia: Material, Tenaga Kerja, Transportasi, Peralatan, Lainnya.

## API

Semua di bawah `/api/rab/:rabId/expenses` — endpoint per-proyek, mengikuti pola
logbook & pengajuan yang sudah ada.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/rab/:rabId/expenses` | lembar + baris + rekap |
| POST | `/api/rab/:rabId/expenses` | buat lembar (kosong) |
| PUT | `/api/rab/:rabId/expenses/:expenseId` | ubah judul/catatan lembar |
| DELETE | `/api/rab/:rabId/expenses/:expenseId` | hapus lembar (baris ikut hilang) |
| POST | `/api/rab/:rabId/expenses/:expenseId/items` | tambah baris |
| PUT | `/api/rab/:rabId/expenses/:expenseId/items/:itemId` | ubah baris |
| DELETE | `/api/rab/:rabId/expenses/:expenseId/items/:itemId` | hapus baris |

Query GET: `category` (filter kategori, opsional). Tanpa filter semua kategori
tampil dan rekap mencakup seluruh baris.

## Bentuk respons GET

```ts
{
  rab: { id, number, title, clientName },
  expense: ExpenseDocument | null,   // null = belum ada lembar
  summary: {
    totalAmount: string,             // jumlah seluruh baris (setelah filter)
    totalItems: number,              // jumlah baris
    byCategory: {                    // hanya kategori yang punya baris
      MATERIAL: { itemCount: number, amount: string },
      ...
    }
  }
}
```

`ExpenseDocument`:

```ts
{
  id: string,
  rabId: string,
  title: string,
  notes: string | null,
  createdByName: string | null,
  items: Array<{
    id: string,
    order: number,
    itemName: string,
    usage: string | null,
    quantity: string,
    unit: string,
    unitPrice: string,
    total: string,
    category: ExpenseCategory,
    note: string | null
  }>
}
```

Semua angka uang dan bilangan volume dikirim sebagai **string**
(`Decimal.toString()`), sama seperti `CashAdvanceItem` — presisi rupiah tak
boleh lewat `number` JS.

## Tampilan

Tab baru "Pengeluaran" di `ProjectTabs`, kelompok "Pelaporan", ikon
`HandCoins` (lucide-react — sudah terpasang).

Halaman `/admin/rab/[rabId]/expenses`:
- `StatCard` × 2: Total Pengeluaran, Jumlah Baris.
- Tabel: No | Nama Kebutuhan | Uraian | Qty | Satuan | Harga Satuan | Total |
  Kategori | Keterangan | Aksi.
- Baris **Total** di kaki tabel (`<tfoot>`), menjumlah seluruh baris yang
  ditampilkan (setelah filter).
- Editor baris inline (`ExpenseItemEditor`), dengan pratinjau total di peramban
  sebagai bantuan baca saja — total yang tersimpan dihitung server.
- Filter kategori lewat `Toolbar`.
- Rekap per kategori sebagai tabel kecil di bawah tabel utama.

## Review Focus (lima kondisi yang paling mungkin menggigit pengguna nyata)

1. **Jumlah pecah (mis. 1,5 Gln) salah total** karena pembulatan per-baris vs
   per-dokumen. → helper `expenseTotal` diuji untuk qty desimal.
2. **Total dari klien dipercaya** → keamanan uang. → service mengabaikan
   `total` dari payload; test service memastikan `total` tersimpan =
   `quantity × unitPrice` walau klien mengirim angka lain.
3. **Baris milik lembar lain bisa disunting lewat ID** → integritas data. →
   service memverifikasi item benar-benar milik `expenseId` yang diminta;
   test service.
4. **Baris yatim setelah lembar dihapus** → data tidak konsisten. → cascade
   diuji di level skema dengan PrismaClient nyata (bukan mock).
5. **Kategori tak dikenal lolos** → rekap per kategori salah diam-diam. →
   validator menolak nilai di luar enum; test validator.

## Anti-goals yang ditegakkan

- Tidak menambah endpoint global lintas proyek.
- Tidak menambah status/alur persetujuan ke model.
- Tidak menambah kolom `cashAdvanceId` ke `ExpenseItem`.
- Tidak menambah kolom tanggal per baris.
- Tidak menambah ekspor CSV/PDF.
