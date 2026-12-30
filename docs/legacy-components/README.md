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

## Kenapa.components ini tidak bisa "dihidupkan" lagi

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

## Komponen lain yang mati (belum dipindahkan)

Ditemukan pada audit yang sama. Keduanya **juga** 0 pemakai, tapi sengaja
belum dipindahkan karena masih punyaplan yang belum selesai:

| File | Catatan |
|------|---------|
| `components/layout/Footer.tsx` | Versi lebih lama dari `EnhancedFooter`. Sudah diganti, tapi `EnhancedFooter` mengekspor alias `Footer` — jadi nama `Footer` masih hidup di barrel itu. |
| `components/layout/Header.tsx` | Versi lebih lama dari `SiteHeader`. |
| `components/layout/BlueprintChatWrapper.tsx` | Tidak dipakai; `PublicChatWidget` melakukan `dynamic import` langsung ke `BlueprintChatWidget`. |
| `components/layout/BlueprintChatWidgetLazy.tsx` | Sudah jadi stub (`export const BlueprintChatWidgetLazy = null`) — penjelasan di dalam berkasnya sendiri. |

---

## Cara memverifikasi ulang

```bash
cd /root/projects/sanata

# Harus hanya menyodorkan berkas berkasnya sendiri, tanpa baris "import"
grep -rn "SanataFooter\|SanataHeader" frontend-next backend --include=*.tsx --include=*.ts
```

---

*Dokumen ini dibuat saat komponen di atas dipindahkan dari
`frontend-next/src/components/layout/` ke folder arsip ini.*
