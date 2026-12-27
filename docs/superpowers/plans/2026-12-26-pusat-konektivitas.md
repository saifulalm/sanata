# Pusat Konektivitas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu menu `/admin/devices` bernama Konektivitas mengelola semua akun kanal, scraping, publikasi, dan kredensial tanpa menduplikasi pengelolaan di Broadcast atau Growth Engine.

**Architecture:** Pertahankan API, model Prisma, server actions, dan komponen formulir yang sudah ada. Server Component `/admin/devices` memuat seluruh data; `DevicesCenter` menjadi orkestrator kategori. Broadcast dan Growth Engine tetap memakai data akun untuk fungsi operasional, tetapi tidak lagi memuat UI manajemen koneksi.

**Tech Stack:** Next.js 16.2.12, React, TypeScript, Express, Prisma/PostgreSQL, Vitest, Testing Library.

**Spec:** Permintaan pengguna 2026-12-26: satu menu untuk seluruh konektivitas WhatsApp/media sosial/lainnya; QR/kode pairing hanya langkah otorisasi internal WhatsApp, bukan menu terpisah.

## Global Constraints

- Jangan mengubah skema Prisma, endpoint backend, worker radar/broadcast, inbox, atau CMS.
- Jangan menimpa perubahan lokal lain; khususnya `Palette` dan `bg-paper` yang sudah ada.
- QR/kode pairing tetap berada dalam dialog otorisasi WhatsApp.
- Kredensial tidak pernah ditampilkan penuh atau dicetak ke log.
- Komentar inline baru memakai Bahasa Indonesia.

## Review Focus

- Koneksi WhatsApp tidak dirender dua kali bersama daftar pengirim non-WhatsApp — tes `DevicesCenter`.
- Pembuat kampanye tetap menjadi tampilan awal Broadcast — tes `BroadcastCenter`.
- Radar dan kampanye Growth tetap tersedia setelah tab akun dipindahkan — tes `GrowthEngineCenter`.
- Kegagalan salah satu API tidak mengosongkan seluruh pusat konektivitas — pertahankan `.catch()` per sumber di `devices/page.tsx`.
- Form rahasia tetap memakai komponen lama tanpa perubahan payload — diff hanya komposisi/props; typecheck dan smoke browser.

---

### Task 1: Kunci perilaku dengan tes gagal

**Files:**
- Create: `frontend-next/src/app/admin/(dashboard)/devices/DevicesCenter.test.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/social-media/SocialMediaCenter.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/social-media/page.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/social-media/SocialMediaCenter.test.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/broadcasts/BroadcastCenter.test.tsx`
- Create: `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.test.tsx`
- Modify: `frontend-next/src/components/admin/navRegistry.test.ts`

- [ ] Tulis tes: satu menu bernama Konektivitas; DevicesCenter memuat kanal, sosial, radar, registry, kredensial; WhatsApp tidak diduplikasi; Broadcast membuka Kampanye; Growth tidak lagi memiliki tab Akun/Akun Terpadu.
- [ ] Jalankan empat file Vitest tersebut dan pastikan kegagalan sesuai perilaku yang belum diimplementasikan.

### Task 2: Pusatkan pengelolaan konektivitas

**Files:**
- Modify: `frontend-next/src/components/admin/navRegistry.ts`
- Modify: `frontend-next/src/app/admin/(dashboard)/devices/deviceMeta.ts`
- Modify: `frontend-next/src/app/admin/(dashboard)/devices/page.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/devices/DevicesCenter.tsx`

**Interfaces:**
- Consumes: `getAutomationAccounts()`, `getChannelAccounts()`, `getBroadcastOverview()`, `getBroadcastSocialAccounts()`, `getSocialAccounts()`, kredensial existing.
- Produces: satu `DevicesCenter` dengan props akun kanal/automation/registry; komponen formulir existing tetap menjadi pemilik mutasi.

- [ ] Ubah label navigasi dan metadata menjadi Konektivitas.
- [ ] Muat akun automation dan registry dengan fallback terpisah.
- [ ] Render WhatsAppPanel, SenderAccountsPanel untuk koneksi non-WhatsApp, AddConnectionPanel, SocialAccountsPanel, AccountManager, ChannelAccountPanel, CredentialsPanel dalam kategori pada satu halaman.
- [ ] Pertahankan QR dialog existing; jangan ubah payload aksi atau format rahasia.
- [ ] Jalankan tes DevicesCenter/navRegistry sampai hijau.

### Task 3: Hapus duplikasi manajemen dari modul operasional

**Files:**
- Modify: `frontend-next/src/app/admin/(dashboard)/broadcasts/BroadcastCenter.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/broadcasts/page.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/GrowthEngineCenter.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/growth-engine/page.tsx`

- [ ] Broadcast: hapus tab Perangkat/form pengirim/QR; default `compose`; pertahankan kampanye, antrean, audiens, template, OSS.
- [ ] Growth: hapus tab Akun/Akun Terpadu dan pemuatan registry; pertahankan radar, Pantau Proyek, broadcast, statistik, socket.
- [ ] Jalankan tes BroadcastCenter/GrowthEngineCenter sampai hijau.
- [ ] Publikasi Sosial: hapus form/tabel manajemen akun; sediakan selector akun untuk publish dan tautan Konektivitas; pertahankan scraping/arsip post.

### Task 4: Verifikasi menyeluruh

**Files:**
- Verify only; perbaiki hanya regresi yang disebabkan perubahan ini.

- [ ] Jalankan Vitest terkait devices, broadcasts, growth-engine, account registry, dan navigasi.
- [ ] Jalankan `npm run typecheck`, `npm run lint`, dan pemeriksaan backend TypeScript.
- [ ] Jalankan build frontend produksi tanpa proses build paralel.
- [ ] Smoke browser bersih untuk `/admin/devices`, `/admin/broadcasts`, `/admin/growth-engine`: halaman termuat, tidak ada duplikasi manajemen, tidak ada hydration mismatch.
- [ ] Laporkan perintah dan hasil nyata; jangan klaim login platform atau pengiriman pesan berhasil tanpa mengujinya terhadap layanan nyata.
