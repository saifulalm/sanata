# Arsip Skrip Probe & Debug

Folder ini berisi skrip investigasi **satu kali pakai** yang dipakai saat
membangun integrasi Growth Engine dan jalur publish media sosial berbasis
cookie sesi browser.

## Kenapa diarsipkan, bukan dihapus

Skrip-skrip ini mendokumentasikan **bukti empiris** yang tidak bisa
diderivate ulang dari kode produksi. Contohnya:

- `probe-instagram-versions.ts` — membuktikan Meta menolak
  `instagram-private-api` pada 10 nomor versi aplikasi berbeda dengan pesan
  *"Your version of Instagram is out of date"*.
- `probe-threads-bypass-qesync.ts` / `probe-threads-bloks-token-hunt.ts` —
  membuktikan endpoint `qe/sync` Threads sudah 404 dan alur login Bloks
  membalas `CAA_LOGIN_FALLBACK:fallback_triggered` sehingga tidak ada token.
- `probe-puppeteer-*-login.ts` — mendokumentasikan alur DOM login Meta yang
  dipakai `src/services/socialBrowserAuth.service.ts`.
- `verify-account-onboarding.ts` / `verify-browser-auth.ts` — skrip verifikasi
  pertama sebelum jalur publish berbasis cookie sisi server selesai.

Kalau suatu saat Meta mengembalikan kompatibilitas lama, skrip-skrip ini
adalah titik awal untuk menguji ulang tanpa menulis ulang dari nol.

## Aturan pemakaian

- **Jangan** diedit sebagai bagian fitur — arsip hanya dibaca.
- **Jangan** dijalankan otomatis di CI; butuh jaringan luar & akun uji.
- Skrip probe bawaan repo yang masih aktif tetap berada di
  `backend/scripts/*.ts` (level atas). Hanya skrip yang sudah selesai
  tugasnya dipindahkan ke sini.

## Skrip verifikasi yang TIDAK diarsipkan

Keduanya dipakai sebagai gerbang rilis dan harus tetap berada di level atas:

| Skrip | Fungsi |
|---|---|
| `backend/scripts/verify-growth-engine.ts` | Menguji 14 endpoint Growth Engine (CRUD akun, radar, kampanye, log, preview template) |
| `backend/scripts/verify-social-account-onboarding.ts` | Menguji alur tambah akun media sosial: buat → masuk → sinkron → publish → hapus, plus daftar kapabilitas platform |

## Cara menjalankan (untuk debugging manual)

```bash
cd backend
npx tsx scripts/_archive/probes/probe-instagram-versions.ts
```

Sebagian skrip butuh env var (kredensial uji, `PUPPETEER_EXECUTABLE_PATH`).
Lihat komentar di kepala masing-masing file.
