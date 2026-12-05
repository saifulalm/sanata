# Deklarasi Cash Advance (DBM) — Desain

Tanggal: 2026-12-05
Status: disetujui untuk masuk penyusunan plan

## 1. Tujuan

Sanata butuh satu tempat untuk mendeklarasikan **cash advance / uang muka (DBM)**
pada sebuah proyek: berapa persen dari nilai kontrak yang dimuka, siapa yang
mengaju, siapa yang menyetujui, kapan uangnya dicairkan, dan — yang paling penting
akuntansi — bagaimana uang muka itu **dipotong dari termin pertama** supaya klien
tidak ditagih ganda.

Module ini berdiri sendiri, bukan栏目 tambahan di `ProjectSubmission`: yang
dibutuhkan adalah nilai kontrak, persentase, dan pencairan — bukan daftar barang
maupun perpanjangan waktu.

## 2. Keputusan yang sudah dikunci

| Pertanyaan | Keputusan |
|---|---|
| Cakupan | Menu + halaman daftar/form lengkap, dengan backend & basis data |
| Keterkaitan | Per proyek — wajib memilih RAB, seperti pengajuan saat ini |
| Alur persetujuan | Berhenti di atasan: `DRAFT → SUBMITTED → APPROVED_INTERNAL → REJECTED / CANCELLED` |
| Nilai | Persentase dari nilai kontrak; sisa dipotong dari termin pertama, otomatis |
| Pencairan | Ada status `CAIR` + tanggal pencairan + nomor referensi transfer |
| Lokasi halaman | Menu global di samping "Pengajuan" + tab per proyek |

## 3. Model data

Model baru `CashAdvance` (tabel `CashAdvance`), enum `CashAdvanceStatus`.

```
CashAdvance
  id              String   @id @default(cuid())
  number          String   @unique            // DBM/001/VIII/2026
  rabId           String
  percent         Decimal  @db.Decimal(5, 2)   // 10 = 10% dari nilai kontrak
  amount          Decimal  @db.Decimal(18, 2)  // hasil hitungan, dihitung server
  contractValue   Decimal  @db.Decimal(18, 2)  // snapshot nilai kontrak saat申请
  requestDate     DateTime
  disbursedAt     DateTime?
  transferRef     String?
  status          CashAdvanceStatus @default(DRAFT)
  notes           String?
  requestedById   String
  reviewedById    String?
  reviewedAt      DateTime?
  reviewNote      String?
  submittedAt     DateTime?
  createdAt / updatedAt
  @@index([rabId]) @@index([status])
```

Enum `CashAdvanceStatus`: `DRAFT`, `SUBMITTED`, `APPROVED_INTERNAL`, `REJECTED`,
`CANCELLED`, `CAIR`.

Snapshot `contractValue` dibekukan karena nilai kontrak RAB bisa berubah
setelah DBM terbit; riwayat yang sudah disetujui tidak boleh ikut berubah.

## 4. Perhitungan

- **Nilai kontrak** = `Rab.subtotal` (nilai pekerjaan **sebelum** PPN), bukan
  `Rab.total`. Alasannya: pemotongan DBM berlaku terhadap nilai termin, dan
  nilai termin juga dihitung dari basis sebelum PPN (`ProgressBilling.currentValue`
  belum PPN). Kalau DBM dihitung dari nilai setelah PPN, potongannya tak pernah
  habis tepat dan tagihan akhir jadi tidak simetris — klien ditagih kurang dari
  pekerjaan yang sudah dikerjakan.
- **Nominal DBM** = `nilai kontrak × persen ÷ 100`, dihitung server (helper murni
  `computeAdvanceAmount`). Nilai dari klien tidak pernah dipercaya.
- **Batas** = total DBM berstatus `APPROVED_INTERNAL`/`CAIR` pada satu proyek tidak
  boleh melebihi nilai kontrak RAB saat ini.
- **Potong termin** = hanya DBM berstatus **`CAIR`** (uangnya benar-benar sudah
  keluar) yang diperlakukan sebagai "sudah ditagih" dihitung bersama `currentValue`
  termin yang sudah terbit. Akibatnya termin pertama otomatis berkurang sebesar
  DBM yang dicairkan.
- **ResERVASI** = DBM berstatus `APPROVED_INTERNAL` belum memotong termin, tetapi
  tetap membatasi total DBM yang boleh disetujui berikutnya.

> **Kenapa potong baru berlaku setelah CAIR:** uang muka yang disetujui tetapi belum
> dicairkan belum pernah diterima kontraktor. Menguranginya dari termin berarti
> menagih klien kurang dari yang seharusnya — kesalahan yang baru ketahuan saat
> penagihan akhir, jauh setelah angkanya tak bisa dibetulkan.

## 5. Alur

```
DRAFT ──submit──▶ SUBMITTED ──setujui──▶ APPROVED_INTERNAL ──cairkan──▶ CAIR
  ▲                    │                          │
  └──revisi── REJECTED ┘                          └──batalkan──▶ CANCELLED
```

- Editor (site engineer) membuat & mengirim; Admin memeriksa, menyetujui/menolak,
  dan mencatat pencairan.
- Setelah `APPROVED_INTERNAL`, isi DBM tidak bisa diubah — persetujuan tidak boleh
  menempel pada dokumen yang isinya sudah berubah.
- `CAIR` hanya bisa dicapai dari `APPROVED_INTERNAL`, dan wajib menyertakan
  `disbursedAt` + `transferRef`.

## 6. Antarmuka

**Backend** — `GET/POST/PUT/DELETE /api/cash-advances`, plus
`POST /api/cash-advances/:id/{submit,review,disburse,cancel}`.
Rangkaian nomor baru: `DBM` (tanpa kode perusahaan, seperti `AJU-*`).

**Frontend**
- Menu global "Cash Advance (DBM)" di grup Proyek, sebelah "Pengajuan".
- Tab "Cash Advance" di `ProjectTabs`.
- Halaman global: daftar seluruh DBM lintas proyek + penyaring status/proyek.
- Halaman proyek: daftar DBM proyek itu + tombol buat.

## 7. Yang di luar lingkup (non-goal)

- Membuat surat KWITANSI otomatis saat DBM dicairkan.
- Potongan terminacross beberapa termin (hanya termin pertama yang terpengaruh).
- Multi-mata uang (selalu IDR).

## 8. Risiko yang sudah diantisipasi

| Risiko | Mitigasi |
|---|---|
| DBM disetujui tapi belum dicairkan ikut mengurangi termin | Potong hanya berlaku pada status `CAIR`; status pencairan tetap terpisah |
| Termin jadi nol/negatif karena DBM besar | Validasi batas total DBM ≤ nilai kontrak; pesan galat menyebut DBM |
| RAB diubah setelah DBM terbit | `contractValue` dibekukan |
| Nomor dokumen bentrok | Seri `DBM` memakai `DocumentCounter` yang sama dengan dokumen lain |
