# Penyesuaian DBM (Cash Advance Adjustment) — Desain

Tanggal: 2026-12-06
Status: disetujui untuk masuk penyusunan plan (keputusan default, lihat §9)

## 1. Tujuan

Modul DBM (uang muka) sudah lengkap: pengajuan, persetujuan atasan, pencairan,
dan pemotongan otomatis dari termin. Yang belum ada adalah **cara mengoreksi
uang muka yang ternyata salah**.

Kondisi nyata di lapangan:

| Situasi | Perilaku sekarang | Tanpa penyesuaian |
|---|---|---|
| DBM 10% dicairkan, ternyata transfer hanya 8% | salah 2% | tak ada jalur koreksi |
| Klien mengembalikan sebagian uang muka | tak representable | tak ada jalur koreksi |
| DBM disetujui, ternyata pekerjaan dikurangi | harus batal + buat baru | nomor lama hangus |
| DBM `CAIR` dibatalkan | mustahil (`CAIR: []`) | tak ada jalur koreksi |

Akibatnya nilai `advanceOffset` yang membebani setiap termin berikutnya salah
**tanpa batas waktu** — salah Rp 2 juta pada proyek Rp 500 juta akan muncul
di setiap termin yang terbit sampai proyek selesai.

Modul ini menambahkan **dokumen penyesuaian**: nilai uang muka yang sebenarnya
dibayarkan berbeda dari yang dideklarasikan, dicatat sebagai dokumen sendiri
dengan jejak persetujuan penuh.

## 2. Keputusan yang sudah dikunci

| Pertanyaan | Keputusan |
|---|---|
| Bentuk koreksi | Dokumen penyesuaian tersendiri (bukan kolom pada DBM, bukan batal+buat baru) |
| Cakupan koreksi | Selisih antara uang muka **yang sebenarnya dicairkan** dan yang dideklarasikan |
| Arah | Dua arah: `TAMBAH` (sesungguhnya lebih besar) dan `KURANG` (sesungguhnya lebih kecil / ada pengembalian) |
| Alur persetujuan | Sama seperti DBM: `DRAFT → SUBMITTED → APPROVED_INTERNAL → REJECTED / CANCELLED`, lalu `CAIR` |
| Pengaruh ke termin | **Forward-only** — hanya termin yang terbit setelah penyesuaian `CAIR` yang memikul selisihnya |
| DBM asal | Tidak pernah dimutasi; nominal dan riwayat pencairannya tetap utuh |
| Peny Trails | Penyesuaian punya pengaju, pemeriksa, tanggal, alasan, dan nomor dokumen sendiri |

## 3. Model data

Model baru `CashAdvanceAdjustment` (tabel `cash_advance_adjustments`).

```
CashAdvanceAdjustment
  id              String   @id @default(cuid())
  number          String   @unique                // ADJ-DBM/001/XII/2026
  cashAdvanceId   String                          // DBM yang dikoreksi
  rabId           String                          // denormalisasi induk proyek
  direction       AdjustmentDirection             // TAMBAH | KURANG
  amount          Decimal  @db.Decimal(18, 2)     // selalu positif; tanda dibawa `direction`
  reason          String                          // alasan koreksi — wajib
  status          CashAdvanceAdjustmentStatus @default(DRAFT)
  requestDate     DateTime
  disbursedAt     DateTime?
  transferRef     String?
  notes           String?
  requestedById   String
  reviewedById    String?
  reviewedAt      DateTime?
  reviewNote      String?
  submittedAt     DateTime?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
```

Enum `CashAdvanceAdjustmentStatus`: `DRAFT`, `SUBMITTED`, `APPROVED_INTERNAL`,
`REJECTED`, `CANCELLED`, `CAIR`.

Enum `AdjustmentDirection`: `TAMBAH`, `KURANG`.

Relasi: `CashAdvance.adjustments`, `Rab.cashAdvanceAdjustments`,
`User.cashAdvanceAdjustmentsRequested`, `User.cashAdvanceAdjustmentsReviewed`.
FK `cashAdvanceId` → `CashAdvance.id` `onDelete: Cascade` (dokumen DBM hilang
bersama penyesuaiannya), `rabId` → `Rab.id` `onDelete: Cascade`.

**`amount` selalu positif.** Tanda tidak disimpan di angka, melainkan di
`direction`. Menyimpan angka bertanda membuat laporan "total penyesuaian"
hilang arahnya, dan membuat penjumlahan prone kesalahan tanda.

**Tidak ada field snapshot nilai kontrak.** Module ini tidak mengukur
penyesuaian terhadap nilai kontrak — mengukur terhadap nominal DBM induknya
(§4.2). Karena itu tidak ada yang perlu dibekukan, dan penyesuaian tetap
wajar setelah RAB berubah.

**`rabId` adalah denormalisasi yang disengaja.** Nilainya bisa diturunkan
dari `cashAdvanceId`, tapi penyesuaian hampir selalu ditanya per proyek
(daftar penyesuaian proyek, kuota per proyek, peringatan termin), jadi
menyimpannya menghindari satu join pada setiap query. Nilainya dijaga sinkron
dengan milik DBM induk saat penyesuaian dibuat — dan tidak pernah berubah
karena DBM induknya juga tidak pernah berubah proyeknya.

## 4. Perhitungan

Semua rumus berikut memakai `signed(penyesuaian)` yang bernilai **positif** untuk
arah `TAMBAH` dan **negatif** untuk arah `KURANG`. Nominal di kolom `amount`
selalu positif; arahnya dibawa field terpisah.

### 4.1 Nilai efektif uang muka satu DBM

```
effectiveOffset(dbm) = dbm.amount + SUM(signed(adj) untuk adj milik dbm)
```

Penyesuaian yang dihitung hanya yang berstatus `CAIR` — uang yang benar-benar
sudah bergerak. Penyesuaian `APPROVED_INTERNAL` belum pernah diterima
kontraktor, jadi memotong termin darinya berarti menagih klien kurang dari
yang seharusnya (pola yang sama dengan DBM).

### 4.2 Batas bawah — per DBM, bukan per proyek

```
effectiveOffset(dbm) >= 0
```

Batas ini **per DBM**. Alasannya: nominal yang dipotong termin adalah
`effectiveOffset(dbm)` milik masing-masing DBM, jadi DBM Rp 3 juta tidak boleh
dikoreksi turun melebihi Rp 3 juta — meskipun proyek yang sama punya DBM lain
bernominal Rp 10 juta. Kalau batasnya per proyek, satu DBM bisa dihapus
semuanya sehingga DBM lain jadi menggantung dan histogram "uang muka per DBM"
tidak lagi bisa dipercaya.

Batas bawah dihitung **per status** — jadi yang diperiksa:

| Status penyesuaian | Dihitung dalam batas bawah? |
|---|---|
| `DRAFT`, `SUBMITTED` | Tidak — belum ada komitmen |
| `APPROVED_INTERNAL` | Ya — sudah disetujui atasan, belum bisa batal |
| `CAIR` | Ya |

Practicalnya: pemeriksaan batas bawah berjalan **dua kali** — saat pembuatan
dan saat persetujuan — dan **keduanya memakai penyumbang yang sama**: seluruh
penyesuaian milik DBM itu yang berstatus `APPROVED_INTERNAL` atau `CAIR`.
Penyesuaian yang sedang dinilai tidak perlu dikecualikan eksplisit, karena
statusnya `DRAFT` saat pembuatan dan `SUBMITTED` saat persetujuan — dua-duanya
di luar penyumbang.

Pemeriksaan diulang saat persetujuan karena sejak proposal dibuat, penyesuaian
lain pada DBM yang sama bisa saja sudah disetujui dan dicairkan. Dua proposal
`KURANG` yang sama-sama menunggu keputusan tidak boleh sama-sama lolos —
kalau keduanya lolos, offset efektifnya jadi negatif.

### 4.3 Batas atas — kuota nilai kontrak

Kuota DBM pada satu proyek:

```
kuota(proyek) = SUM over dbm berstatus APPROVED_INTERNAL|CAIR of
                  (dbm.amount + SUM(signed(adj) untuk adj milik dbm
                                     berstatus APPROVED_INTERNAL|CAIR))
```

Tiga keputusan yang harus ditegaskan, karena tiga implementasi berbeda bisa
semuanya "sesuai dokumen":

**(a) Penyesuaian mana yang memesan kuota.** Hanya penyesuaian berstatus
`APPROVED_INTERNAL` dan `CAIR` yang memesan kuota. `DRAFT` dan `SUBMITTED`
tidak memesan kuota — sama seperti DBM: DBM yang masih draf tidak membatasi
DBM berikutnya. Jadi sebuah proposal penyesuaian **tidak** ikut memesan kuota
saat dibuat, dan baru memesannya begitu atasan menyetujuinya.

**(b) Penyumbang baseline.** Kuota dibandingkan terhadap **`Rab.subtotal` saat
ini** — persis seperti `reservedAmount` yang dipakai modul DBM sekarang.
Bukan `contractValue` beku milik DBM. Alasannya: kuota adalah "porsi nilai
kontrak yang sudah terpakai", dan porsi itu harus dibandingkan dengan nilai
kontrak yang berlaku sekarang. Memakai nilai beku membuat kuota DBM lama
terkunci pada nominal RAB lama sementara RAB-nya sendiri sudah berubah —
lalu kuota menjadi tidak masuk akal relatif terhadap RAB sekarang.

Nominal beku DBM (`contractValue`) tetap dipakai untuk **menentukan nominal DBM
itu sendiri** — itu sudah terkunci di spec DBM §4 dan tidak diubah modul ini.

**(c) Arah `KURANG` membebaskan kuota, bukan memakainya.** `KURANG` mengurangi
nilai kuota. Karena itu:
- `KURANG` tidak pernah ditolak karena "melebihi nilai kontrak" — justru
  sebaliknya, `KURANG` membuat kuota longgar.
- `KURANG` hanya bisa ditolak oleh **batas bawah** (§4.2): pengembalian yang
  melebihi nominal DBM itu sendiri.
- `TAMBAH` memakai kuota, dan bisa ditolak karena kuota habis.

Ringkasnya: batas atas hanya bisa menolak proposal `TAMBAH`; batas bawah hanya
bisa menolak proposal `KURANG`.

**Rumus saat pembuatan.** Kuota dihitung dari DBM dan penyesuaian yang sudah
berstatus `APPROVED_INTERNAL` atau `CAIR` — proposal yang sedang dibuat
(statusnya `DRAFT`) tidak ikut. `TAMBAH` dengan nilai `x` lolos bila:

```
kuota_terpakai + x <= Rab.subtotal
```

`KURANG` tidak pernah diuji terhadap rumus ini.

**Rumus saat persetujuan.** Diperiksa ulang, karena kuota bisa saja sudah
terpakai oleh penyesuaian lain yang disetujui lebih dulu. Penyesuaian yang
sedang dinilai (masih `SUBMITTED`) tidak ikut terhitung sebagai penyumbang:

```
kuota_terpakai + signed(penyesuaian_yang_dinilai) <= Rab.subtotal
```

dengan `signed` bernilai positif untuk `TAMBAH` dan negatif untuk `KURANG`.
Karena `KURANG` bernilai negatif, rumus ini otomatis melonggarkan kuota — dan
itulah kenapa `KURANG` tak pernah ditolak oleh batas atas.

### 4.4 Pemotongan termin

`billedSoFar` di `backend/src/services/billing.service.ts` menghitung:

```
advanceOffset = SUM(dbm.amount untuk dbm berstatus CAIR)
              + SUM(signed(adj) untuk adj berstatus CAIR)
```

Penyesuaian ikut dikunci baris RAB yang sama seperti DBM, supaya pencairan
penyesuaian tidak menyelinap di antara pembacaan dan penulisan termin.

Rincian `advanceOffset` dipecah lagi di snapshot termin menjadi dua komponen
supaya berita acara bisa membedakan "uang muka DBM" dari "koreksi uang muka":

```
snapshot.advanceOffset            = total (tetap, kompatibilitas ke belakang)
snapshot.advanceOffsetDbm         = SUM(dbm.amount CAIR)
snapshot.advanceOffsetAdjustment  = SUM(signed(adj) CAIR)
```

Termin yang terbit SEBELUM penyesuaian ada tetap menyimpan snapshot lama
(tanpa kedua field baru). Serializer memakai nilai bawaan, sama seperti
`snapshot?.previousBillingValue ?? toDecimal(b.previousValue)` yang sudah ada.

## 5. Aturan Main

1. **Hanya DBM berstatus `CAIR` yang bisa dikoreksi.** DBM yang belum dicairkan
   belum pernah ada uang yang bergerak — nominalnya masih bisa disunting lewat
   alur DBM yang sudah ada. DBM `CAIR` juga tidak punya transisi keluar
   (`CAIR: []` di `ALLOWED_TRANSITIONS`), jadi syarat ini tidak bisa berganti
   status di tengah jalan.
2. **`reason` wajib.** Koreksi uang tanpa alasan tertulis tidak bisa diaudit.
   Panjang maksimum 500 karakter.
3. **Setelah `APPROVED_INTERNAL`, isi penyesuaian tidak bisa diubah.**
4. **`CAIR` hanya dari `APPROVED_INTERNAL`**, dan wajib menyertakan
   `disbursedAt` + `transferRef` — sama seperti pencairan DBM.
5. **Penyesuaian `CAIR` tidak bisa dibatalkan.** Uang sudah bergerak; koreksi
   terhadap koreksi dibuat sebagai penyesuaian baru (atau kombinasi dua
   penyesuaian), bukan dengan menghapus riwayat.
6. **Penyesuaian `APPROVED_INTERNAL` hanya bisa dibatalkan Admin** — pembatalan
   melepas kuota nilai kontrak, sama seperti argumen pada `cancelCashAdvance`.
7. **`amount` dari klien diperiksa server, bukan dipercaya.** Berbeda dengan
   DBM (yang persentasenya dihitung dari nilai kontrak), penyesuaian memang
   menyebut nominal rupiah — jadi server memeriksa: nilai bukan nol, arah
   sah, batas bawah (§4.2), dan batas atas (§4.3). Nilai uang diterima sebagai
   **string desimal** dan dibulatkan dengan `money()` (2 desimal, setengah ke
   atas) — konvensi yang sama dengan seluruh nilai uang di repo ini.
8. **Tanpa pencairan, tanpa pengaruh.** Penyesuaian baru memotong termin setelah
   statusnya `CAIR`.

### 5.1 Peta kewenangan

Meniru rantai wewenang modul DBM. Perbedaannya hanya satu: **penyesuaian boleh
diajukan siapa pun yang punya akses**, bukan hanya pengaju DBM aslinya —
karena koreksi biasanya berasal dari lapangan, bukan dari orang yang membuat
DBM.

| Aksi | Editor | Admin |
|---|---|---|
| Membuat proposal penyesuaian | Ya | Ya |
| Mengirim proposal | Ya (miliknya) | Ya (miliknya) |
| Menyetujui / menolak | **Tidak** | Ya |
| Mencatat pencairan | **Tidak** | Ya |
| Membatalkan proposal `DRAFT`/`SUBMITTED`/`REJECTED` | Ya (miliknya) | Ya |
| Membatalkan proposal `APPROVED_INTERNAL` | **Tidak** | Ya |
| Menghapus proposal `DRAFT` | Ya (miliknya) | Ya |

Yang ditegaskan:

- **Pemisahan tugas tidak ditegakkan.** Admin boleh mengajukan sekaligus
  menyetujui penyesuaian miliknya sendiri. Ini konsisten dengan modul DBM
  sekarang, yang juga tidak memisahkan pengaju dan pemeriksa.
- **Kepemilikan dijaga untuk dokumen milik orang lain.** Editor tidak boleh
  menyunting, mengirim, membatalkan, atau menghapus proposal milik Editor lain
  — kecuali Admin. Pattern `assertOwnership` pada `cashAdvance.service.ts`
  dipakai ulang.
- **Pengecekan kewenangan per status berada di service, bukan di route.**
  Route hanya mengatur "Admin dan Editor boleh masuk" dan "persetujuan serta
  pencairan khusus Admin". Aturan "hanya Admin yang boleh membatalkan
  penyesuaian yang sudah disetujui" ditegakkan di service, karena hanya di sana
  status dokumen dan peran pelaku diketahui bersamaan.

### 5.2 Perilaku setelah ditolak

Meniru DBM: menyunting proposal berstatus `REJECTED` mengembalikannya ke
`DRAFT` dan **mengosongkan** `reviewedById`, `reviewedAt`, dan `reviewNote`.
Alasannya: keputusan lama tidak boleh menempel pada isi yang sudah berubah —
kalau jejaknya dibiarkan, panel akan menampilkan alasan penolakan lama seolah-olah
menjadi alasan atas revisi yang sekarang.

## 6. Pengaruh ke termin (forward-only)

Penyesuaian bersifat **forward-only** secara alami, bukan lewat aturan tambahan:

- `billedSoFar` membaca status `CAIR` **saat termin dibuat**.
- Termin yang sudah terbit menyimpan `advanceOffset` di dalam `snapshot` — nilai
  itu dibekukan dan tidak dihitung ulang.

Akibatnya, termin yang terbit sebelum penyesuaian `CAIR` tetapvalued persis
seperti yang dikirim ke klien, dan selisihnya dipikul termin berikutnya.

**Konsekuensi yang harus diterima, bukan disembunyikan:** antara penyesuaian
`CAIR` dan termin berikutnya, total tagihan ke klien belum sama dengan nilai
pekerjaan. Panel admin harus menampilkan peringatan ini, dan panel CSV/BAP
termemo harus menyebutkan penyesuaian secara terpisah — sama seperti DBM.

Aturan ini **tidak** mengubah termin yang sudah terbit. Kalau di kemudian hari
diperlukan penerbitan ulang invoice, itu pekerjaan terpisah di modul
invoice/BAP, bukan bagian dari penyesuaian DBM.

## 7. Antarmuka

### 7.1 Backend

Semua endpoint penyesuaian hidup di router DBM yang sama
(`/api/cash-advances`), karena penyesuaian selalu milik sebuah DBM.

```
GET    /api/cash-advances/:id/adjustments          daftar penyesuaian satu DBM
POST   /api/cash-advances/:id/adjustments          buat proposal (draf)
GET    /api/cash-advances/adjustments              daftar lintas proyek (kotak masuk atasan)
GET    /api/cash-advances/adjustments/:adjId       detail satu penyesuaian
PUT    /api/cash-advances/adjustments/:adjId       sunting draf
POST   /api/cash-advances/adjustments/:adjId/submit
POST   /api/cash-advances/adjustments/:adjId/review
POST   /api/cash-advances/adjustments/:adjId/disburse
POST   /api/cash-advances/adjustments/:adjId/cancel
DELETE /api/cash-advances/adjustments/:adjId       hapus draf
```

**Urutan rute wajib dijaga.** `/adjustments` adalah segmen statis, dan
`/:id` adalah rute ber-parameter. Kalau `/adjustments/...` didaftarkan setelah
`/:id`, Express akan menganggap `adjustments` sebagai `id` dan seluruh
permintaan penyesuaian akan mendarat di handler detail DBM. Jadi di dalam
`cashAdvance.routes.ts`, blok rute penyesuaian **wajib** didaftarkan sebelum
blok `/:id`.

Penyesuaian yang di bawah DBM (`:id/adjustments`) dan penyesuaian global
(`/adjustments`) memakai router yang sama, jadi pemisahnya adalah segmen
statis `/adjustments` — bukan prefiks router berbeda.

Rangkaian nomor baru: `ADJ-DBM` (tanpa kode perusahaan, seperti `DBM`).
Kunci pada `DOCUMENT_SERIES` adalah `ADJ_DBM`, kodenya `"ADJ-DBM"`.

Semua mutasi wajib `recordAudit` dengan `entity: "CashAdvanceAdjustment"`,
menikuti `cashAdvance.controller.ts`.

### 7.2 Frontend

Tiga permukaan, dan **semua** memakai komponen papan penyesuaian yang sama:

| Permukaan | Isi |
|---|---|
| `/admin/cash-advances/adjustments` (global) | Kotak masuk atasan: daftar penyesuaian lintas proyek, dengan saringan status seperti halaman DBM global, dan paginasi (`PAGE_SIZE = 15`, `parsePagination`/`buildMeta` di backend) |
| `/admin/rab/[id]/cash-advances` (per-proyek) | Penyesuaian ditampilkan **di dalam tab Cash Advance** yang sudah ada — bukan tab baru. Alasannya: penyesuaian adalah bagian dari DBM, dan tab baru memecah satu dokumen menjadi dua halaman yang harus disinkronkan |
| Papan DBM | Kolom **"Efektif"**: nominal setelah seluruh penyesuaian `CAIR` milik DBM itu |

Kolom "Efektif" dihitung di backend dan dikirim sebagai field terpisah pada
tipe DBM, bukan dihitung di peramban — supaya angka yang tampil dan angka yang
memotong termin dijamin sama.

### 7.3 Peringatan termin yang belum memikul penyesuaian

§6 menyatakan bahwa antara penyesuaian `CAIR` dan termin berikutnya, total
tagihan ke klien belum sama dengan nilai pekerjaan. Panel admin harus
menyampaikan ini secara terbuka.

**Definisi peringatan:** sebuah penyesuaian berstatus `CAIR` yang **belum ada
termin yang terbit setelah pencairannya**. Pencairan penyesuaian dicatat pada
`disbursedAt`; jadi peringatan muncul bila tidak ada `ProgressBilling` dengan
`status != CANCELLED` dan `createdAt > disbursedAt` untuk RAB tersebut.

Definisi ini sengaja memakai `createdAt` termin (kapan termin benar-benar
diterbitkan), bukan `periodEnd` (batas periode opname). Alasannya persis
seperti aturan pencocokan waktu pada DBM: `disbursedAt` dan `periodEnd` tak
punya korelasi, dan yang menentukan sebuah termin memotong penyesuaian atau
bukan adalah **urutan penerbitannya**, bukan periode yang dicakup.

Peringatan ditampilkan di **halaman proyek** (tab Cash Advance) — di situlah
atsan yang akan menerbitkan termin berikutnya bisa melihatnya. Halaman global
tidak menampilkannya, karena di sana tidak ada konteks proyek untuk
menghitungnya tanpa permintaan tambahan per baris.

## 7.4 Berita acara CSV dan kompatibilitas ke belakang

CSV BAP (`billingToCsv`) mendapat **baris baru** untuk komponen penyesuaian,
supaya berita acara tidak menampilkan uang muka sebagai satu angka bulat yang
tahu asal-usulnya:

```
"Sudah ditagih sebelumnya (termin)",       <previousBillingValue>
"Uang muka DBM yang sudah dicairkan",      <advanceOffsetDbm>
"Penyesuaian DBM yang sudah dicairkan",     <advanceOffsetAdjustment>
"Nilai termin ini",                        <currentValue>
```

Baris lama **tetap dipertahankan** — CSV termin yang sudah terbit sebelumnya
harus tetap bisa direproduksi persis. Termin yang terbit SEBELUM modul ini
tidak punya `advanceOffsetAdjustment` di snapshot-nya, jadi serializer memakai
nilai bawaan `"0"` dan baris barunya muncul sebagai `0`.

`snapshot.advanceOffset` (total) tetap ada dan tidak berubah maknanya, supaya
kolom `previousValue` di basis data dan baris termin lama tidak berubah
artinya.

## 8. Yang di luar lingkup (non-goal)

- Menghitung ulang termin yang sudah terbit (§6).
- Menerbitkan ulang invoice/BAP ke klien.
- Penyesuaian pada DBM yang belum dicairkan — sudah ada jalur sunting nominal.
- Otomatis menentukan arah penyesuaian dari selisih transfer — angka selisihnya
  diinput manusia, bukan ditebak sistem.
- Multi-mata uang (selalu IDR).

## 9. Keputusan default yang diambil tanpa konfirmasi

Dua pertanyaan klarifikasi dijadwalkan tapi tidak dijawab (waktu tunggu habis).
Keputusan berikut diambil sebagai default, dan **semuanya masih bisa dibalik**
sebelum implementasi. Builder-check lanjutan kemudian mengunci beberapa
rumus yang tadinya ambigu (lihat §4.2, §4.3, §5.1, §7.1, §7.3).

| Pertanyaan | Default yang diambil | Alasan |
|---|---|---|
| Bentuk koreksi | Dokumen penyesuaian tersendiri | Satu-satunya bentuk yang bisa merepresentasikan pengembalian sebagian sekaligus menyimpan jejak koreksi berulang |
| Pengaruh ke termin | Forward-only | Termin sudah terbit sudah dilihat klien; penerbitan ulang invoice adalah pekerjaan terpisah |
| Alur penyesuaian | Sama seperti DBM (rantai lengkap) | Pemeriksa harusnya bukan pengaju; koreksi dari lapangan perlu keputusan atasan |
| Arah | `TAMBAH` / `KURANG` | Amount selalu positif; arah di field terpisah |
| Penyesuaian `CAIR` | Tidak bisa dibatalkan | Uang sudah bergerak; koreksi dibuat sebagai penyesuaian baru |
| Batas bawah | **Per DBM**, bukan per proyek | Yang dipotong termin adalah `effectiveOffset` per DBM |
| Batas atas | Dibanding `Rab.subtotal` saat ini | Kuota adalah porsi nilai kontrak yang terpakai, harus relatif terhadap RAB sekarang |
| `KURANG` dan kuota | Membebaskan kuota | `KURANG` hanya bisa ditolak batas bawah, bukan batas atas |
| Pemisahan tugas | Tidak ditegakkan | Konsisten dengan modul DBM sekarang |
| Pelokasi permukaan | Di dalam tab Cash Advance (bukan tab baru) | Penyesuaian adalah bagian dari DBM, bukan dokumen terpisah secara UX |
| Arah enum | `TAMBAH` / `KURANG` (nilai non-ASCII) | Bahasa Indonesia di seluruh UI; nilai enum bukan identifier, jadi aman |


## 10. Risiko dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Koreksi ganda membuat kuota melampaui nilai kontrak | Kuota diperiksa saat pembuatan **dan** saat persetujuan, di dalam transaksi yang mengunci baris RAB |
| KURANG melebihi nominal DBM | Batas bawah per DBM (§4.2): `effectiveOffset >= 0`, pesan galat menyebut nominal DBM |
| Penyesuaian disetujui tapi belum cair ikut memotong termin | Hanya status `CAIR` yang memotong — pola yang sama dengan DBM |
| Termin yang sudah terbit jadi tidak sinkron | Disampaikan terbuka di UI (§7.3) — bukan disembunyikan |
| Riwayat penyesuaian hilang saat DBM dihapus | DBM `CAIR` tidak bisa dihapus (`deleteCashAdvance` hanya menerima `DRAFT`) |
| Rute `/adjustments` tertangkap `/:id` | Rute statis didaftarkan sebelum rute ber-parameter (§7.1); ada test yang memeriksa posisinya |
| Termin lama tanpa field snapshot baru | Serializer memakai nilai bawaan `"0"`, pola yang sama seperti `previousBillingValue` (§7.4) |
