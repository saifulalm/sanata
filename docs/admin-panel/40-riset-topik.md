# 40. Riset Topik Media Sosial

**URL**: `/admin/social-topics`
**Peran**: ADMIN, EDITOR
**Auth**: `requireAdminRole("ADMIN", "EDITOR")` di page + `requireAuth`/`requireRole` di router backend
**Menu**: Prospek → Riset Topik

---

## Gambaran Umum

Panel riset topik lintas sumber untuk mencari ide konten. Hasil pencarian bisa
langsung disimpan sebagai **topik tersimpan** sehingga dapat dipakai kembali
saat menyusun kalender konten atau menulis artikel.

Berbeda dengan menu **Media Sosial** (yang mengelola akun & posting), menu ini
hanya **mencari & menyimpan topik** — tidak butuh login ke akun mana pun.

---

## Sumber Riset

| Sumber | Metode | Butuh Login |
|---|---|:---:|
| Instagram | Halaman hashtag publik | ❌ |
| Threads | Halaman hashtag publik | ❌ |
| Google News | RSS feed `news.google.com/rss/search` | ❌ |
| Facebook | Hanya scraping URL manual | ❌ |
| Web | Scrape satu URL halaman publik | ❌ |

---

## Endpoint Backend

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/social-topics/sources` | Daftar sumber + kemampuannya |
| `POST` | `/api/social-topics/search` | Cari topik pada beberapa sumber sekaligus |
| `POST` | `/api/social-topics/scrape` | Scrape satu URL halaman publik |
| `GET` | `/api/social-topics` | Daftar topik tersimpan (filter `search`, `platform`, `limit`) |
| `DELETE` | `/api/social-topics/:id` | Hapus satu topik tersimpan |

Body `POST /search`:

```json
{
  "keyword": "renovasi rumah",
  "sources": ["INSTAGRAM", "THREADS", "GOOGLE_NEWS"],
  "limit": 20,
  "save": true
}
```

> Endpoint `search` & `scrape` mengembalikan `errors[]` — sumber yang gagal
> dilaporkan sebagai peringatan, bukan dilempar sebagai exception. Satu sumber
> down tidak menggagalkan seluruh pencarian.

---

## Client Frontend

| Berkas | Peran |
|---|---|
| `frontend-next/src/lib/socialTopicApi.ts` | Server-side fetch (`adminApi`, cookie JWT) |
| `frontend-next/src/lib/socialTopicClient.ts` | Client-side fetch (`adminApi.client`, cookie + header) |
| `frontend-next/src/lib/socialTopicResources.ts` | Tipe domain + `buildTopicQuery()` |

**Aturan:** Server Component **wajib** memakai `socialTopicApi`. `socialTopicClient`
membaca `document.cookie` yang tidak ada di server → request terkirim tanpa header
`Authorization` → backend membalas 401 → halaman gagal dimuat.

---

## Komponen

| Komponen | Peran |
|---|---|
| `page.tsx` | Server Component — ambil sumber & topik, terapkan filter dari `searchParams` |
| `components/SocialTopicSearch.tsx` | Client — form pencarian multi-sumber + hasil |
| `components/SocialTopicTable.tsx` | Client — tabel topik tersimpan + hapus |

Filter (`search`, `platform`, `page`) dikirim ke server lewat query string
(`form method="get"`), bukan polling dari browser.

---

## Batasan

| Item | Status | Catatan |
|---|:---:|---|
| Instagram/Threads dari IP server | ⚠️ | Meta memblokir IP datacenter untuk *scraping login*. Pencarian hashtag publik tetap bisa, tapi hasil bisa kosong. |
| Publish langsung ke platform | ❌ | Tidak ada di menu ini — publish lewat menu Media Sosial / Broadcast. |
| Jadwal pencarian otomatis | ❌ | Belum diimplementasikan; pencarian dipicu manual dari panel. |
| SSR pada `POST /scrape` | ⚠️ | Perlu allowlist domain untuk deployment internet-facing (anti-SSRF). |
