# Konten Situs Dinamis — Desain Perbaikan

**Tanggal:** 2026-12-06
**Status:** Menunggu persetujuan pengguna
**Lingkup:** Menu admin "Situs & Konten → Konten Situs" dan seluruh halaman publik yang consumes it.

---

## 1. Tujuan

Menu **Konten Situs** harus menjadi satu-satunya sumber kebenaran untuk teks dan
daftar yang tampil di beranda serta halaman publik. Setiap perubahan yang
disimpan admin harus **langsung terlihat** di situs publik.

Hari ini menu itu **tidak bekerja sama sekali** untuk form Pengaturan: admin
mengubah nilai, menekan "Simpan Pengaturan", dan **tidak terjadi apa pun** —
nilai di database tidak berubah sama sekali. Ditambah lagi, sebagian besar teks
yang tampil di situs publik **tidak punya pintu masuk admin sama sekali**
(kunci setting tak terdaftar), dan 7 koleksi menyimpan data yang tak pernah
dibaca halaman mana pun yang hidup.

---

## 2. Metode Audit

Audit dilakukan terhadap kode dan runtime sungguhan (bukan asumsi):

1. **Inventaris kunci setting** —bandingkan kunci yang dipanggil `setting(...)`
   di seluruh `frontend-next/src` vs `SITE_SETTING_DEFAULTS` di
   `backend/src/config/siteContent.ts`.
2. **Audit koleksi** — bandingkan kunci `collection(...)` vs `SITE_COLLECTIONS`,
   lalu telusuri apakah halaman yang membacanya benar-benar route yang hidup.
3. **Uji API nyata** — login admin (`admin@sanatagroup.id`), baca
   `GET /site-content/public`, coba simpan setting terdaftar & tak terdaftar,
   baca ulang, kembalikan nilai semula.
4. **Uji browser (Chromium, CDP)** — buka `/admin/site-content`, isi field
   `contact.email`, klik "Simpan Pengaturan", lalu periksa apakah nilai
   berubah di DB dan di halaman publik. Uji yang sama pada editor koleksi
   (`/admin/site-content/faq`) untuk membandingkan perilaku.
5. **Audit DOM** — periksa apakah `<button type="submit">` berada di dalam
   `<form>` pada setiap halaman admin yang memakai `useActionState`.
6. **Konsultasi Context7** — semantik `updateTag` vs `revalidateTag` pada
   Next.js 16.2.12.

### 2.1 Bukti eksekusi

```
[LOGIN] status=200  token ok: True
[READ] sebelum: contact.email='Rumamesra@santarasbc.com'
[ADMIN GET settings] status=200 jumlah=98
[ADMIN GET settings] 'home.about.heading' terdaftar: False
[PUT setting tak terdaftar] status=400
  body={"success":false,"message":"Unknown setting key(s): home.about.heading"}
[PUT contact.email] status=200
[READ] sesudah: contact.email='uji-otomatis@example.com'   <- API jalan, UI tidak
[PUT restore] status=200
[READ] restore: 'Rumamesra@santarasbc.com'
```

Uji browser — admin mengubah `contact.email` jadi `uji-ui@example.com` lalu
menekan "Simpan Pengaturan":

```
DB/public contact.email = Rumamesra@santarasbc.com     <- TIDAK BERUBAH
public homepage contains uji-ui@example.com : False
```

Uji browser — editor koleksi FAQ (punya `<form>` betulan):

```
clicked -> "Uji FAQ Otomatis" muncul di payload publik  : True
public /faq contains 'Uji FAQ Otomatis'                  : True
```

Audit DOM — apakah tombol submit berada di dalam `<form>`:

```
FILE                                    actionVar   inForm  forms
admin/(dashboard)/site-content/SettingsForm.tsx  formAction  False  0   <-- BUG
admin/(dashboard)/site-content/[collection]/CollectionEditor.tsx formAction True 1
admin/(dashboard)/ahsp/AhspTable.tsx   formAction  True    2
admin/(dashboard)/contents/ContentsTable.tsx formAction True 2
admin/(dashboard)/products/ProductsTable.tsx formAction True 2
admin/(dashboard)/users/UsersBoard.tsx formAction  True    1
admin/login/LoginForm.tsx              formAction  True    1
(… 11 file lain: semua inForm=True)
```

---

## 3. Temuan (fakta terverifikasi)

### 3.1 Cacat kritis

| # | Cacat | Bukti | Dampak |
|---|---|---|---|
| **C1** | `SettingsForm.tsx` tidak punya elemen `<form>` sama sekali — `useActionState` mengembalikan `formAction` yang tak pernah dipasang ke `<form action={...}>` | `formsOnPage: 1`, `hasFormAncestor: false`, `inputInForm: false` | **Tombol "Simpan Pengaturan" mati total.** Admin tak bisa menyimpan satu pun teks/kontak. Ini persis keluhan pengguna. |
| **C2** | 23 kunci setting dipanggil `setting(...)` di kode tapi **tidak terdaftar** di `SITE_SETTING_DEFAULTS` | `PUT /site-content/settings` → 400 `Unknown setting key(s): home.about.heading` (dilempar di **service** `siteContent.service.ts:181`, bukan validator) | Teks itu **selalu hardcoded** di fallback. Admin tak punya akses sama sekali. Rincian: `home.about.heading`, `home.about.body`, `about.visi`, `about.misi`, `services.brand.*` (3), `services.sanata.*` (8), `services.rumamesra.*` (8). |

### 3.2 Koleksi mati & salah nama

| # | Temuan | Bukti | Dampak |
|---|---|---|---|
| **C3** | 8 koleksi menyimpan data di DB tapi **tak pernah dibaca halaman yang hidup**: `home_stats`, `home_hero_scenes`, `building_floors`, `home_services`, `home_why`, `certificates`, `sanata_services`, `rumahesra_services` | Hanya `FuturisticHomePage.tsx` yang membacanya — dan file itu **tidak di-mount** ke route mana pun (`(public)/page.tsx` memakai `HomeWire*`) | Admin menyimpan isi Statistik Hero / Hero Scene / Ringkasan Layanan → **tidak ada yang berubah di beranda**. |
| **C4** | 3 kunci koleksi **salah nama** sehingga selalu kosong: kode baca `services_sanata`, `services_rumamesra`, dan `rumamesra_services`; registry mendefinisikan `sanata_services` dan `rumahesra_services` (ejaan satu "m") | `services/sanata/page.tsx:53`, `services/rumamesra/page.tsx:53`, `FuturisticHomePage.tsx:184-186` vs `config/siteContent.ts:185,191` | Halaman `/services/sanata` & `/services/rumamesra` **selalu** pakai teks fallback, walau admin sudah mengisi daftar layanan. `rumamesra_services` bahkan **tidak bisa diisi** lewat API — `collectionItemSchema` memakai `z.enum(COLLECTION_KEYS)` sehingga key tak terdaftar ditolak. |

### 3.3 Kendali palsu (setting terdaftar tapi tak pernah dipakai)

9 setting tampil di form admin dan **tidak pernah dibaca kode mana pun** —
admin percaya ada kendali yang sebenarnya tidak ada:

`brand.primary_color`, `brand.secondary_color`, `brand.font_display`,
`brand.font_weight_headline`, `brand.font_weight_subheadline`,
`brand.font_weight_body`, `home.hero.headline`, `home.hero.subheadline`,
`contact.hours`

> `contact.hours` punya masalah tambahan: nilainya ("Senin - Jumat, 08.00 - 17.00 WIB")
> adalah jam operasional perusahaan, sementara `contact.whatsapp_hours_start` /
> `_end` sudah dipakai widget WhatsApp untuk logika online/offline. Keduanya
> tumpang tindih.

---

## 4. Keputusan Desain

### 4.1 C1 — Form Pengaturan mati

**Pilihan A:** Bungkus input + tombol dalam satu `<form action={formAction}>`.
**Pilihan B:** Ganti `useActionState` jadi `useTransition` + pemanggilan action manual dengan payload JSON.

**Keputusan: A.** Alasan:
- Bentuknya konsisten dengan 11 halaman admin lain yang sudah benar
  (`AhspTable`, `ContentsTable`, `ProductsTable`, `UsersBoard`, `CollectionEditor`).
- `useActionState` memberi state sukses/error gratis; `useTransition` harus
  manages pesan error sendiri.
- `readForm()` di `actions.ts` sudah berbasis `FormData` — B akan menulis ulang
  jalur itu.

**Detail penting:** `<button>` "Simpan Pengaturan" saat ini hidup di
`Panel`'s `actions` slot — **di luar** area children. Form harus membungkus
seluruh area input, dan tombolnya harus **berada di dalam form itu**.

> **Jangan pakai atribut HTML `form="<id>"`.** `SaveButton` memakai
> `useFormStatus()` (`SettingsForm.tsx:14-25`), yang membaca konteks React
> `<form>` terdekat. Atribut `form=` **tidak** menyediakan konteks itu, jadi
> tombol akan selalu menampilkan "Simpan Pengaturan" tanpa status "Menyimpan..."
> dan `disabled` tak pernah aktif.

Pendekatan yang dipakai: `Panel` mendapat **prop opsional baru**
(`formId`), lalu `children` dibungkus `<form id={formId} action={formAction}>`.
Perilaku default `Panel` **tidak berubah** — `Panel` dipakai 121 kali di 69
file, jadi mengubah perilaku default-nya berisiko tinggi.

Alternatif yang lebih sederhana dan tanpa menyentuh `Panel`: `SettingsForm`
tidak memakai `Panel` untuk area form-nya, melainkan merender `<form>` +
`<section>` sendiri dengan struktur visual yang sama.

### 4.2 C2 — Kunci setting tak terdaftar

Tambah semua 23 kunci yang hilang ke `SITE_SETTING_DEFAULTS`, dengan grup dan
label yang mengikuti pola yang sudah ada. Nilai bawaan = teks fallback yang
saat ini ter-hardcode, sehingga tampilan situs **tidak berubah** sebelum admin
mengeditnya.

Nilai bawaan diambil langsung dari argumen `setting(...)` yang ada di kode —
bukan dikarang ulang — supaya tidak ada teks yang berbeda antara fallback kode
dan nilai awal DB.

Daftar lengkap 23 kunci + nilai bawaannya (disalin persis dari fallback kode
yang sedang berjalan):

| Kunci | Grup | Nilai bawaan |
|---|---|---|
| `home.about.heading` | Beranda | `Dua Brand, Satu Standar Pengerjaan` |
| `home.about.body` | Beranda | `SANATA - Your Building Partner menangani structural engineering, civil engineering, dan pembangunan fasilitas olahraga dengan standar teknik yang terukur. Dilengkapi RUMAMESRA untuk interior fit out finishing, kami menuntaskan proyek dari struktur hingga detail ruangan.` |
| `about.visi` | Halaman Tentang | `Menjadi mitra bangun tepercaya di Indonesia — penyedia solusi structural, civil, dan sport facilities kelas enterprise, sekaligus specialist interior fit out dan finishing melalui RUMAMESRA.` |
| `about.misi` | Halaman Tentang | `Menghadirkan solusi konstruksi presisi dengan standar keselamatan dan kualitas tertinggi: melayani kebutuhan structural, civil, dan sport facilities melalui SANATA, serta interior fit out dan finishing melalui RUMAMESRA.` |
| `services.brand.eyebrow` | Halaman Layanan | `Pilih Brand Kami` |
| `services.brand.title` | Halaman Layanan | `Choose Your Brand` |
| `services.brand.description` | Halaman Layanan | `SANATA menangani rekayasa konstruksi dan sipil, sementara RUMAMESRA berfokus pada interior fit out & finishing. Pilih brand sesuai kebutuhan proyek Anda.` |
| `services.sanata.hero.eyebrow` | Halaman Layanan | `Our Services` |
| `services.sanata.hero.title` | Halaman Layanan | `SANATA Services` |
| `services.sanata.hero.description` | Halaman Layanan | `Solusi rekayasa struktur, sipil, dan fasilitas olahraga yang dikerjakan presisi oleh tim insinyur SANATA.` |
| `services.sanata.section.eyebrow` | Halaman Layanan | `Lini Layanan` |
| `services.sanata.section.title` | Halaman Layanan | `Layanan Engineering Kami` |
| `services.sanata.section.description` | Halaman Layanan | `Setiap lini layanan dikerjakan dengan perhitungan yang cermat, pengawasan mutu, dan komunikasi proyek yang transparan.` |
| `services.sanata.related.eyebrow` | Halaman Layanan | `Pekerjaan Terkait` |
| `services.sanata.related.title` | Halaman Layanan | `Proyek & Produk SANATA` |
| `services.rumamesra.hero.eyebrow` | Halaman Layanan | `Our Services` |
| `services.rumamesra.hero.title` | Halaman Layanan | `RUMAMESRA Services` |
| `services.rumamesra.hero.description` | Halaman Layanan | `Layanan interior fit out & finishing untuk ruang yang rapi, fungsional, dan berkarakter — dari konsultasi hingga penataan akhir.` |
| `services.rumamesra.section.eyebrow` | Halaman Layanan | `Interior Fit Out & Finishing` |
| `services.rumamesra.section.title` | Halaman Layanan | `Layanan Interior Kami` |
| `services.rumamesra.section.description` | Halaman Layanan | `RUMAMESRA menangani perancangan, pelaksanaan, hingga finishing ruang interior secara menyeluruh dan terkoordinasi.` |
| `services.rumamesra.related.eyebrow` | Halaman Layanan | `Pekerjaan Terkait` |
| `services.rumamesra.related.title` | Halaman Layanan | `Proyek & Produk RUMAMESRA` |

Label admin (label yang tampil di form) ditulis dalam Bahasa Indonesia, mengikuti
pola label yang sudah ada, contoh: `Judul Hero`, `Deskripsi Hero`,
`Judul Seksi Layanan`, `Deskripsi Seksi Layanan`, `Judul Related`, `Eyebrow Hero`.

### 4.3 C3 — Koleksi mati

**Keputusan (dipilih pengguna): sambungkan komponen `HomeWire*` ke koleksi CMS.**

Urutan seksi beranda (dipilih pengguna):
**Hero → About → Layanan (SANATA + RUMAMESRA) → Statistik → Ringkasan Layanan →
Kenapa Memilih Kami → Proyek → Berita**

| Koleksi | Ditampilkan di | Komponen |
|---|---|---|
| `home_hero_scenes` | Beranda — carousel hero | `HomeWireHero` |
| `home_stats` | Beranda — seksi Statistik | `HomeWireStats` (baru) |
| `home_services` | Beranda — seksi Ringkasan Layanan | `HomeWireServiceGrid` (baru) |
| `home_why` | Beranda — seksi Kenapa Memilih Kami | `HomeWireWhy` (baru) |
| `sanata_services` | Beranda — kartu brand SANATA | `BrandPillars` |
| `rumahesra_services` | Beranda — kartu brand RUMAMESRA | `BrandPillars` |
| `certificates` | Halaman **Tentang** — seksi Sertifikasi | `HomeWireAbout` / komponen baru di `about/page.tsx` |

Koleksi `building_floors` (Model 3D exploded) **tidak** disambungkan — butuh
canvas 3D yang belum ada di wireframe beranda. Koleksi ini tetap dikelola di
admin.

### 4.3.1 Bug enum aksen yang ditemukan saat audit

`backend/src/config/siteContent.ts:82` mendefinisikan
`HERO_SCENE_ACCENTS = ["cyan", "indigo", "amber", "emerald"]`, sedangkan
`frontend-next/src/components/home/SceneArtwork.tsx:146` mendefinisikan
`SCENE_ACCENT_CLASSES` dengan key `desert | sand | amber | bronze`. **Hanya
"amber" yang sama** — jadi 3 dari 4 pilihan aksen yang ditawarkan admin
menghasilkan kelas yang tidak ada, dan `sceneAccentClass()` jatuh ke fallback.

Perbaikan: samakan `HERO_SCENE_ACCENTS` backend dengan key frontend
(`desert`, `sand`, `amber`, `bronze`). Data lama di DB memakai
`cyan`/`indigo`/`emerald` (koleksi `building_floors`), jadi pemetaannya harus
mempertahankan Nilai lama itu sebagai warna yang valid — atau mepetakan
`cyan`→`desert`, `indigo`→`bronze`, `emerald`→`sand` saat normalisasi agar
data lama tak hilang.

### 4.4 C4 — Kunci koleksi salah nama

Kode diubah agar membaca nama yang **sudah terdaftar di registry dan sudah punya
isi di DB**:

| Lokasi | Key lama (rusak) | Key baru (benar) |
|---|---|---|
| `services/sanata/page.tsx:53` | `services_sanata` | `sanata_services` |
| `services/rumamesra/page.tsx:53` | `services_rumamesra` | `rumahesra_services` |
| `FuturisticHomePage.tsx:184-186` | `rumamesra_services` | `rumahesra_services` |

`rumahesra_services` (ejaan satu "m") adalah kanon — itu yang terdaftar di
registry dan yang isinya sudah ada di DB. Key `rumamesra_services` (dua "m")
**tidak terdaftar**, sehingga `collectionItemSchema` (`z.enum(COLLECTION_KEYS)`)
menolaknya — key itu tidak bisa diisi lewat API sama sekali. Alternatifnya — menambah
key baru ke registry — akan menggandakan data dan membuat admin melihat dua
menu untuk isi yang sama.

### 4.5 C3-2 — 9 kendali palsu

**Keputusan (dipilih pengguna): sambungkan ke situs.**
- `home.hero.headline` & `home.hero.subheadline` → dipakai `HomeWireHero`.
  Format headline: baris dipisah `|` (sesuai label admin yang sudah ada).
- `brand.primary_color` / `brand.secondary_color` → warna aksen & dasar situs.
- `brand.font_display` + 3 bobot font → diterapkan lewat CSS variable runtime.
- `contact.hours` → ditampilkan di halaman **Kontak** (jam operasional perusahaan).

**Keputusan cakupan brand (dipilih pengguna): override GLOBAL** — berlaku untuk
situs publik **dan** panel admin. Konsekuensinya disadari: mengubah
`brand.primary_color` mengubah tombol CTA, badge, dan aksen di seluruh aplikasi.
Nilai bawaan saat ini (`#C9AD82` / `#20282C`) **persis sama** dengan token CSS
yang ada, jadi selama admin tidak mengeditnya, tidak ada perubahan visual sama
sekali.

### 4.6 Warna & font dari CMS — pendekatan

Tailwind v4 sudah memakai CSS variable untuk tokennya
(`bg-desert-400{background-color:var(--color-desert-400)}`,
`font-semibold{font-weight:var(--font-weight-semibold)}`), jadi override
runtime cukup menimpa variable-nya — **tanpa** menulis ulang utility class.

Override dipasang **global** di `app/layout.tsx` (root), supaya berlaku untuk
situs publik dan panel admin sekaligus. Diterapkan lewat `<style>` yang
di-render server-side, bukan lewat class Tailwind.

- **Warna**: `brand.primary_color` → `--color-desert-400` (aksen).
  `brand.secondary_color` → `--color-charcoal-600` (dasar).
  Override ditulis pada `html` (bukan `.public-layout`) supaya blok
  `[data-theme="light"] .public-layout` yang menetapkan ulang
  `--color-desert-400` **tidak** menimpa override brand — spesifisitas blok
  light-mode lebih tinggi, jadi override harus berada di luar `.public-layout`.
- **Font**: `brand.font_display` → menyisipkan nilai ke rantai
  `--font-display` yang sudah ada (`"Avenir", var(--font-avenir), ui-sans-serif,
  system-ui, sans-serif`) — **bukan** menggantinya, agar fallback tetap utuh.
  `brand.font_weight_headline` / `_subheadline` / `_body` → ditulis sebagai
  class utility terpisah (`font-display-heading` dst.), **bukan** menimpa
  `--font-weight-bold` global, karena utility `font-bold`/`font-semibold`
  dipakai di seluruh situs dan override global akan mengubah tipografi
  semua halaman, bukan cuma headline.

**Nilai bawaan**: `brand.primary_color` = `#C9AD82` (persis `--color-desert-400`)
dan `brand.secondary_color` = `#20282C` (persis `--color-charcoal-600`).
Override dengan nilai yang sama → nol perubahan visual.

### 4.7 Pipeline cache

Rantai simpan → terbit yang sudah ada **terbukti bekerja** untuk koleksi item:
`updateTag(SITE_CONTENT_TAG)` di Server Action + cache tag
`site-content` di `getSiteContent()`.

Yang bermasalah: `getSiteContent()` memakai `next: { revalidate: 300, tags: [...] }`
dan **backend** juga cache 300 detik via Redis. Karena Redis **tidak aktif**
di lingkungan ini (`isRedisAvailable() === false`), cache backend tidak
bermasalah — tapi kalau Redis aktif, `bumpCacheVersion` yang dipakai sudah
menangani invalidasi.

`updateTag` sudah benar dipakai (dikonfirmasi Context7: hanya boleh dari
Server Action, memberi semantik read-your-own-writes). **Tidak diubah.**

### 4.8 Celah: baris default hanya dibuat saat admin membuka halaman

`listSettings()` (`siteContent.service.ts:139-148`) adalah satu-satunya tempat
yang membuat baris `SiteSetting` yang hilang (`createMany`) — dan ia dipanggil
**hanya** dari `GET /site-content/settings`, yaitu saat admin membuka halaman
Konten Situs.

`getPublicSiteContent()` (`:29-55`) **tidak** memanggilnya — ia hanya membaca
baris yang sudah ada. Artinya setelah deploy, selama admin belum membuka
`/admin/site-content`, ke-23 setting baru **tidak ada di DB**, dan halaman
publik tetap memakai fallback kode.

Akibatnya urutan pengujian V4 ("buka form admin, cari `home.about.heading`")
hanya bisa lolos karena membuka form admin itu sendiri yang memicu pembuatan
baris.

**Perbaikan:** `getPublicSiteContent()` ikut memastikan baris default ada —
dengan cara yang sama seperti `listSettings()` (createMany + bumpCacheVersion),
dijalankan sebelum query. Alternatifnya: jalankan `listSettings()` sekali
setelah deploy lewat migrasi. Yang pertama lebih tahan banting karena
menutup kasus "instance baru/DB kosong".

---

## 5. Rencana Perubahan

### 5.1 Backend

| File | Perubahan |
|---|---|
| `backend/src/config/siteContent.ts` | Tambah 23 kunci setting baru ke `SITE_SETTING_DEFAULTS` (grup yang sesuai + label Bahasa Indonesia). Samakan `HERO_SCENE_ACCENTS` dengan key frontend. Sesuaikan `page` pada `certificates` → "Tentang". |
| `backend/src/services/siteContent.service.ts` | `getPublicSiteContent()` memastikan baris default ada (lihat §4.8). |

Tidak ada perubahan skema DB — tabel `SiteSetting` sudah generic
(`key` unik + `value`). Service `listSettings()` sudah otomatis membuat baris
yang hilang (`createMany`) dan menyinkronkan metadata label/group dari registry.

### 5.2 Frontend — perbaikan cacat

| File | Perubahan |
|---|---|
| `app/admin/(dashboard)/site-content/SettingsForm.tsx` | **Tambah `<form action={formAction}>`** membungkus seluruh input + tombol Simpan. Tombol dipindah dari slot `Panel.actions` ke dalam form. |
| `app/(public)/services/sanata/page.tsx` | `collection(content, "services_sanata")` → `"sanata_services"` |
| `app/(public)/services/rumamesra/page.tsx` | `collection(content, "services_rumamesra")` → `"rumahesra_services"` |
| `app/(public)/services/page.tsx` | Ikut tercakup — 6 panggilan `setting(...)` (`services.hero.*`, `services.brand.*`). Tidak perlu perubahan kode, tapi **verifikasi** bahwa nilainya kini bisa diedit. |

### 5.3 Frontend — penyambungan CMS

| File | Perubahan |
|---|---|
| `components/home/HomeWireHero.tsx` | Terima props `scenes`, `headline`, `subheadline`, `label`, `intervalMs`. Hilang hardcode `HERO_SCENES`. |
| `components/home/HomeWireServices.tsx` | Terima props `sanataServices`, `rumamesraServices`. |
| `components/home/BrandPillars.tsx` | Terima props `pillars` (brand, tagline, items). Dipakai juga `about/page.tsx:174` — prop baru harus opsional agar halaman Tentang tak berubah. |
| `components/home/HomeWireAbout.tsx` | Terima props `highlights` (dari `home_why`). |
| `app/(public)/page.tsx` | Ambil semua koleksi & setting, teruskan ke komponen. |
| Komponen baru `components/home/HomeWireStats.tsx` | Seksi statistik dari `home_stats`. |
| Komponen baru `components/home/HomeWireServiceGrid.tsx` | Kartu "Ringkasan Layanan" dari `home_services`. |
| Komponen baru `components/home/HomeWireWhy.tsx` | Seksi "Kenapa Memilih Kami" dari `home_why`. |
| `app/(public)/about/page.tsx` | Tambah seksi Sertifikasi dari `certificates`. |
| `app/layout.tsx` | Sisipkan `<style>` berisi override CSS variable brand dari CMS (root layout → berlaku global). |
| `app/globals.css` | Tambah class utility `font-display-heading` / `-subheadline` / `-body` yang membaca variable brand. |

### 5.4 Normalisasi data CMS

Buat modul normalisasi bersama di file baru
`frontend-next/src/lib/siteContentNormalize.ts` (helper `normalizeHeroScenes`,
`normalizeStats`, `normalizeServiceItems`, `normalizeWhyItems`).

> **Jangan taruh helper ini di `lib/siteContent.ts`** kalau ia butuh import
> dari `components/home/SceneArtwork` — akan terjadi siklus import
> (`components/home` → `lib/siteContent` → `components/home`).

Helper `normalizeHeroScenes`/`normalizeStats`/`normalizeServices` yang sudah ada
di `FuturisticHomePage.tsx:570-644` dipindah ke modul ini supaya tidak ada dua
salin yang berbeda.

Aturan normalisasi yang perlu diperhatikan:
- `meta.variant` → `isSceneVariant()` (tower/transit/subsea).
- `meta.accent` → `sceneAccentClass()`; **aksen DB yang lama** (`cyan`,
  `indigo`, `emerald`) dipetakan ke kelas yang ada (`cyan`→`desert`,
  `indigo`→`bronze`, `emerald`→`sand`) agar data lama tak menghasilkan slide
  tanpa gaya.
- `home_stats`: angka di-parse dari `title` (`"120+"` → 120), sufiks dari
  `subtitle`, label dari `body` — persis seperti `normalizeStats` yang ada.
- `home_why`: ikon di-resolve lewat `resolveIcon(item.icon, fallback)`.
  Perhatikan `ICONS` di `lib/siteContent.ts` **tidak** memuat `Briefcase`/`Users`
  (yang dipakai `defaultStats` lama) — hanya `Users2`. Jangan pakai nama ikon
  di luar `ICON_NAMES`.

---

## 6. Verifikasi

| # | Uji | Cara | Lolos bila |
|---|---|---|---|
| V1 | Simpan Pengaturan via UI | Browser: ubah `contact.email`, klik Simpan | Nilai berubah di DB **dan** di payload publik |
| V2 | Simpan via UI tak merusak nilai lain | Bandingkan payload publik sebelum/sesudah | Hanya field yang diubah yang berubah |
| V3 | Koleksi item tetap jalan | Tambah item FAQ via UI, cek `/faq` | Item muncul di halaman publik |
| V4 | Kunci baru bisa diedit | Buka form admin, cari `home.about.heading` | Field ada & tersimpan |
| V5 | Koleksi tak salah nama | `/services/sanata` & `/services/rumamesra` | Teks CMS tampil (bukan fallback) |
| V6 | Hero scene CMS | Ubah judul scene, cek beranda | Judul baru tampil di carousel |
| V7 | Warna & font CMS | Ubah `brand.primary_color`, cek beranda **dan** panel admin | Aksen berubah di keduanya |
| V7b | Warna brand survive mode terang | Toggle tema terang, cek beranda | Aksen tetap mengikuti `brand.primary_color` |
| V8 | Build frontend | `npx next build` | `EXIT=0` **dan** `.next/BUILD_ID` berubah |
| V9 | Lint | `npm run lint` di `frontend-next` | Exit 0 |
| V10 | Typecheck | `npx tsc --noEmit` | Exit 0 (abaikan error generated di `.next/types/`) |
| V11 | Build backend | `cd backend && npm run build` | Semua `.js` ada di `dist/` |
| **V12** | Default row tanpa buka admin | Hapus baris `about.misi` di DB, panggil `GET /site-content/public` **dua kali** (request kedua dilayani dari cache) | Baris dibuat ulang & `about.misi` ada di payload |
| **V13** | Simpan tak menimpa nilai lain (lost-update) | Ubah `brand.primary_color` lewat API luar, lalu simpan dari tab admin yang snapshot-nya basi | `brand.primary_color` tetap nilai baru; hanya field yang diubah yang tersimpan |

---

## 6.1 Cacat tambahan yang ditemukan saat verifikasi (V12–V13)

Kedua cacat ini **bukan** bagian dari desain awal §3 — keduanya muncul
karena implementasi §4 diuji dengan skenario nyata (bukan hanya inspeksi
kode), dan keduanya punya dampak data.

### 6.1.1 C5 — Baris default tak pernah dibuat ulang saat cache hit

`ensureDefaultSettingRows()` awalnya diletakkan **di dalam** fungsi yang
di-cache (`withCache(CACHE_NS, "public", ...)`). Fungsi itu hanya
dijalankan saat cache miss — jadi setiap request yang dilayani dari cache
melompatinya.

Bukti:

```
1. baris setelah hapus: 0
2. setelah request #1: 0          <- baris TIDAK dibuat ulang
3. setelah request #2 (cache hit): 0
```

Perbaikan: pindahkan `await ensureDefaultSettingRows()` ke **luar**
`withCache` — baris default dijamin ada pada setiap request, sementara
payload tetap di-cache.

### 6.1.2 C6 — Lost-update: form admin menimpa nilai yang lebih baru

`updateSettingsAction` mengirim **seluruh 121 setting** dari snapshot saat
halaman dirender, lalu backend menimpa semua baris itu. Kalau nilai di
database lebih baru (diedit admin lain, atau lewat tab lain), nilainya
ditimpa kembali dengan snapshot basi.

Bukti (reproduksi nyata):

```
ubah brand.primary_color di luar form admin -> #DDBB99
tab admin masih punya snapshot lama           -> #C9AD82
admin ubah contact.email lalu Simpan
HASIL SEBELUM PERBAIKAN: brand.primary_color = #C9AD82   <- HILANG
HASIL SESUDAH PERBAIKAN: brand.primary_color = #DDBB99   <- AMAN
```

Perbaikan: setiap field kini membawa nilai snapshot-nya sebagai input
tersembunyi `setting-base:<key>`. Server Action hanya mengirim key yang
nilainya **berbeda** dari snapshot tersebut — jadi penyimpanan tidak pernah
menimpa nilai yang berubah di luar form.

Konsekuensi: aksi "Simpan" tanpa perubahan kini mengembalikan pesan
"Tidak ada perubahan untuk disimpan" (bukan error), dan cache tetap
di-invalidate supaya tab lain melihat kondisi terbaru.

---

## 7. Non-Goals

- Tidak mengubah desain visual beranda — hanya mengganti sumber teksnya dengan CMS.
- Tidak menghapus `FuturisticHomePage.tsx` (dipakai `ExplodedFloorSection`/
  `BuildingSceneCanvas`); hanya tak di-mount sebagai route.
- Tidak menambah fitur baru di luar menu Konten Situs (mis. pratinjau sebelum/sesudah).
- Tidak mengubah skema DB.
- Tidak menyambungkan `site.company_name`, `site.tagline`, `site.since_year` —
  sudah terdaftar & terpakai, tapi nilainya masih hardcoded di banyak tempat.
  Perlu keputusan tersendiri.
- Tidak menambah riwayat/rollback untuk nilai setting yang salah diubah admin.

---

## 8. Risiko

| Risiko | Mitigasi |
|---|---|
| Override warna brand/global mengubah seluruh aplikasi | Cakupannya disadari & disetujui user (global). Nilai bawaan identik dengan token CSS → nol perubahan sampai admin mengedit. Override dipasang di luar `.public-layout` agar blok light-mode tak menimpanya. |
| Nilai bawaan 23 kunci baru mengubah tampilan situs | Nilai bawaan **salin persis** dari fallback kode yang ada → tampilan identik sebelum admin mengedit. Pengecualian: `home.hero.headline`/`subheadline` — nilainya disetel ke teks H1 live ("SANATA - Your Building Partner"). |
| `updateTag` tak ada efek kalau Server Action tak jalan | Perbaikan C1 membuat Server Action benar-benar terpanggil — itu prasyarat. |
| Build `.next` dipakai `next start` yang masih jalan | Restart `next start` setelah build; verifikasi `BUILD_ID` berubah. |
| Override bobot font global merusak tipografi semua halaman | Bobot font diterapkan lewat class utility terpisah, bukan menimpa `--font-weight-*` global. |
| Form admin jadi sangat panjang (98 + 23 = 121 field) | Field sudah dikelompokkan per grup. Bila masih tak nyaman, tambahkan filter grup — **di luar lingkup implementasi ini**. |

---

## 9. Yang Perlu Diketahui Builder

1. **Jangan lupa**: `SettingsForm` juga dipakai halaman **SEO**
   (`app/admin/(dashboard)/seo/page.tsx`). Perbaikan C1 otomatis memperbaiki
   halaman itu juga — tapi pastikan `<form>` tidak menduplikasi `name` field
   yang sama di dua halaman (tak akan, karena hanya satu form per halaman).
2. **`Panel.actions`**: tombol Simpan dipindah keluar dari slot `actions` ke
   dalam `<form>`. **Jangan pakai atribut HTML `form=`** — `SaveButton` memakai
   `useFormStatus()` yang butuh konteks `<form>` React. Pilihan teraman:
   `Panel` dapat prop opsional baru (`formId`), perilaku default tak berubah.
3. **Tailwind harus tetap bisa memindai kelas**: nilai `meta.accent`/
   `meta.variant` dipetakan ke string kelas **statis** (Tailwind v4 tidak
   memindai string dinamis). Jangan tulis `bg-${accent}-400`.
4. **Komentar kode dalam Bahasa Indonesia** — sesuai konvensi repo.
5. **Jangan sentuh** `backend/src/config/siteContent.ts` urutan/format existing
   yang sudah rapi; sisipkan kunci baru di grup yang sesuai.
