# Komponen Layout Legacy (Arsip)

Folder ini berisi komponen yang **sudah tidak dipakai** di mana pun, tapi
dipertahankan sebagai arsip supaya riwayatnya bisa ditelusuri.

Arsip di sini **bukan bagian dari build**. Tidak ada file `.tsx` aktif yang
mengimpornya, jadi `next build` dan `tsc` tidak pernah menyentuhnya.

---

## Isi folder

| File | Asal | Status |
|------|------|--------|
| `SanataFooter.tsx.archived` | `frontend-next/src/components/layout/SanataFooter.tsx` | Mati — 0 pemakai |
| `SanataHeader.tsx.archived` | `frontend-next/src/components/layout/SanataHeader.tsx` | Mati — 0 pemakai |
| `Footer.tsx.archived` | `frontend-next/src/components/layout/Footer.tsx` | Mati — 0 pemakai |
| `Header.tsx.archived` | `frontend-next/src/components/layout/Header.tsx` | Mati — 0 pemakai |
| `BlueprintChatWrapper.tsx.archived` | `frontend-next/src/components/layout/BlueprintChatWrapper.tsx` | Mati — 0 pemakai |
| `BlueprintChatWidgetLazy.tsx.archived` | `frontend-next/src/components/layout/BlueprintChatWidgetLazy.tsx` | Mati — 0 pemakai |

Semua file di atas sudah dicek **tiga lapis** sebelum dipindahkan:

1. Import statis (`import { X } from "..."`) — di seluruh `frontend-next/src`.
2. Import dinamis (`import("./X")`) — hasilnya cuma `BlueprintChatWidget`,
   yang **masih dipakai** dan tidak dipindahkan.
3. String-based / barrel — folder `components/layout/` **tidak punya**
   `index.ts`, jadi tak ada barrel yang bisa menyembunyikan pemakai.

Plus: `grep -rn "\bFooter\b"` untuk memastikan alias `Footer` yang dulu
diekspor dari `EnhancedFooter` juga tak ada pemakainya (lihat "Catatan
soal alias `Footer`" di bawah).

---

## Yang aktif sekarang (jangan diarsipkan)

| Kebutuhan | Komponen aktif |
|-----------|----------------|
| Header publik | `SiteHeader` → `EnhancedHeader` |
| Footer publik | `EnhancedFooter` |
| Routing/markup SANATA vs RUMAMESRA | `BrandScope` |
| Tombol chat mengambang | `PublicChatWidget` → `WhatsAppWidget` |
| Widget AI chat | `BlueprintChatWidget` (dipakai `PublicChatWidget` secara dinamis) |
| Hero halaman | `PageHero` |
| WhatsApp melayang | `WhatsAppFloat`, `WhatsAppWidget` |

`BlueprintChatWidget.tsx` **tetap ada** di `components/layout/` — hanya
dua pembungkus redundancy-nya (`BlueprintChatWrapper`,
`BlueprintChatWidgetLazy`) yang diarsipkan.

---

## Mengapa dipindahkan, bukan dihapus

Kedua komponen ini adalah versi pertama header/footer publik, ditulis
sebelum ada komponen yang membaca konten dari CMS.

Keduanya **menyimpan nilai brand sebagai hex literal**:

```tsx
// SanataFooter.tsx
className="bg-[#20282C] text-white/70"
className="text-[10px] tracking-[0.3em] text-[#C9AD82] uppercase"
```

Warna `#20282C` (Charcoal) dan `#C9AD82` (Desert) itu memang sesuai dengan
Brand Guideline SANATA — tapi **nilainya tersembunyi di dalam JSX**. Kalau
admin mengubah warna brand lewat CMS (`brand.primary_color`), komponen ini
tetap menampilkan warna lamanya.

Perbandingan dengan komponen yang aktif:

| | Komponen aktif (`EnhancedFooter`, `SiteHeader`) | Komponen arsip |
|---|---|---|
| Sumber warna | Token CSS + nilai CMS | Hex literal di JSX |
| Nomor telepon / WhatsApp | Dibaca dari CMS, dinormalkan | Nomor contoh yang mati (`+62 21 1234 5678`) |
| Tautan sosial | Alamat asli | `href="#"` (tautan mati) |
| Tautan legal | `/privacy`, `/terms`, `/sitemap` | `href="#"` (tautan mati) |

---

## Kenapa komponen ini tidak bisa "dihidupkan" lagi

1. **Nomor kontak contoh.** `SanataFooter` memakai `+62 21 1234 5678` dan
   `info@sanatagroup.id` sebagai data contoh. Komponen aktif membaca nomor
   asli dari CMS lewat `getSiteContent()` dan menormalkannya supaya tautan
   `tel:` dan `wa.me` benar-benar bisa dipakai.

2. **Tautan mati.** `href="#"` di tiga tautan sosial dan dua tautan legal.
   Mengembalikannya berarti menghidupkan kembali tautan yang sudah rusak.

3. **Duplikasi tanggung jawab.** `EnhancedFooter` dan `SiteHeader` sudah
   menutup fungsinya, dan keduanya dipakai oleh
   `frontend-next/src/app/(public)/layout.tsx`.

---

## Catatan soal alias `Footer`

`EnhancedFooter` dulu mengekspor alias:

```tsx
// dihapus
export { EnhancedFooter as Footer };
```

Tujuannya kompatibilitas dengan importer lama. Setelah `Footer.tsx` sendiri
diarsipkan, alias ini **tidak ada pemakainya** — sudah dicek:

```bash
grep -rE "import \{[^}]*\bFooter\b[^}]*\} from ['\"][^'\"]*EnhancedFooter" frontend-next/src
# → kosong
```

Jadi aliasnya ikut dihapus. Kalau nanti ada importer lama yang muncul,
`sed -n 's/^export function EnhancedFooter/export { EnhancedFooter as Footer };/p'`
adalah cara paling aman mengembalikannya.

---

## Kenapa `Footer.tsx` & `Header.tsx` diarsipkan

Keduanya versi paling awal dari header/footer publik:

- `Footer.tsx` (107 baris) — sudah membaca sebagian konten dari CMS
  (`getSiteContent`), tapi link group-nya masih hard-coded (About Us,
  Featured Projects, Latest News) dan tampilannya digantikan oleh
  `EnhancedFooter`, yang juga menormalkan nomor WhatsApp dan memakai
  token warna brand, bukan hex literal.
- `Header.tsx` (145 baris) — versi lama dengan animasi Framer Motion dan
  menu mobile sendiri. Digantikan `SiteHeader` → `EnhancedHeader`.

---

## Kenapa `BlueprintChatWrapper.tsx` & `BlueprintChatWidgetLazy.tsx` diarsipkan

Keduanya pembungkus yang sudah jadi redundancy:

- `BlueprintChatWrapper.tsx` (113 baris) — punya condition sendiri
  (CMS `blueprint_chat_enabled` + AI terkonfigurasi) lalu memuat
  `BlueprintChatWidget` secara dinamis. **Fungsinya sekarang ada di
  `PublicChatWidget`**, yang jadi satu-satunya widget chat mengambang
  di situs publik: kalau AI siap, asisten yang tampil dan WhatsApp
  tersedia di dalam panelnya; kalau tidak, widget WhatsApp yang tampil
  sendiri. Sebelumnya ada dua tombol `fixed` di pojok kanan bawah yang
  saling menimpa.
- `BlueprintChatWidgetLazy.tsx` (17 baris) — sudah jadi stub sejak lama:
  `export const BlueprintChatWidgetLazy = null;`. Penjelasannya ada di
  dalam berkasnya sendiri.

`BlueprintChatWidget.tsx` (komponen aslinya) **tidak** diarsipkan — masih
dipakai `PublicChatWidget` lewat `dynamic import`.

---

## Cara memverifikasi ulang

```bash
cd /root/projects/sanata

# Semua nama di bawah harus HANYA muncul sebagai definisi di folder arsip.
# Kalau muncul baris "import" di frontend-next/src atau backend, berarti
# ada pemakai yang terlewat — JANGAN dipindahkan sebelum dicek.
grep -rn "SanataFooter\|SanataHeader\|BlueprintChatWrapper\|BlueprintChatWidgetLazy" \
  frontend-next backend --include=*.tsx --include=*.ts

# Alias Footer di EnhancedFooter juga harus lenyap
grep -rE "import \{[^}]*\bFooter\b[^}]*\} from ['\"][^'\"]*EnhancedFooter" frontend-next/src
```

---

*Dokumen ini dibuat saat komponen di atas dipindahkan dari
`frontend-next/src/components/layout/` ke folder arsip ini.*
