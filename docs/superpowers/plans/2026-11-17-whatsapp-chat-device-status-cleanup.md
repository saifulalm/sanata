# Plan Implementasi: Perbaikan Percakapan WhatsApp, Status Perangkat, Pembersihan Data Dummy & Dokumentasi

> **Untuk agentic worker:** gunakan `superpowers:executing-plans` atau
> `superpowers:subagent-driven-development` untuk mengerjakan plan ini
> task-per-task. Langkah memakai checkbox (`- [x]`).

**Goal:** Menutup 8 temuan terverifikasi (RC-1..RC-8) sehingga panel percakapan
WhatsApp menampilkan percakapan nyata, status perangkat konsisten di semua menu,
data dummy hilang dari DB + repo, dan dokumentasi admin lengkap dan terbangun
otomatis.

**Architecture:** Perbaikan terkunci di backend (satu sumber kebenaran: gateway
OpenWA) dan satu pembaruan tipe/UI di frontend. Tidak ada perubahan arsitektur
aplikasi. Dokumentasi dibangun dari berkas per-menu lewat skrip publisher,
bukan ditulis manual.

**Tech Stack:** Express + TypeScript + Prisma + PostgreSQL, Socket.IO, Next.js 16
(App Router) + React 19 + TailwindCSS 4.

**Spec:** `docs/superpowers/specs/2026-11-16-whatsapp-chat-device-status-cleanup-design.md`

## Global Constraints

- Bahasa: semua komentar kode dan penjelasan logika bisnis dalam **Bahasa Indonesia**.
- Tanpa dependensi baru. Tanpa library markdown baru (publisher menulis konverter sendiri).
- ID session OpenWA = UUID; `accountKey` koneksi DB = **nama** session.
- `accountKey` WA harus cocok `/^[A-Za-z0-9-]{1,50}$/` (underscore ditolak gateway).
- Room Socket.IO `marketing-chat` hanya untuk ADMIN + EDITOR (setara `requireRole("ADMIN","EDITOR")`).
- Data **nyata** (thread percakapan, kontak bertag `whatsapp-inbound`, koneksi WA tertaut) tidak boleh dihapus.
- Berkas `.xlsx` di root hanya dilepas dari version control, tetap ada di disk lokal.
- Skrip verifikasi harus idempoten dan membersihkan data ujinya sendiri.

## Review Focus

1. Pesan inbound dengan pengirim `@lid` yang pemetaan nomornya gagal → percakapan
   tetap harus muncul, dengan nomor terisi bila pemetaan berhasil belakangan.
2. Webhook `session.status` memakai UUID session → status koneksi WA harus benar-benar
   berubah di DB tanpa perlu polling manual.
3. Token portal klien → tidak boleh bisa bergabung ke room `marketing-chat`.
4. Menu Kampanye harus menampilkan status koneksi pengirim (bukan hanya `isEnabled`).
5. `prisma seed` dijalankan ulang → tidak boleh resurrect data dummy.

---

### Task 1: Penjagaan role room `marketing-chat` (RC-4)

**Files:**
- Modify: `backend/src/lib/socket.ts:696-708`
- Test: `backend/scripts/verify-marketing-chat-socket-guard.ts` (sudah ada)

**Interfaces:**
- Consumes: `resolveSenderType(payload)` → `SenderType` (`"CLIENT" | "PROJECT_MANAGER" | "ADMIN" | "USER"`) di `backend/src/lib/socket.ts:30`.
- Produces: helper internal `canJoinMarketingChat(userType: SenderType | undefined): boolean` — true hanya untuk `"ADMIN"` dan `"PROJECT_MANAGER"`.

- [x] **Step 1: Terapkan penjagaan role**

  Ganti blok `socket.on("marketing-chat:join", ...)` dengan:

  ```ts
  socket.on("marketing-chat:join", () => {
    if (!canJoinMarketingChat(userType)) {
      logger.warn(
        `Socket.IO: ${userType} ${userId} ditolak join room ${MARKETING_CHAT_ROOM}`
      );
      return;
    }
    void socket.join(MARKETING_CHAT_ROOM);
    logger.debug(
      `Socket.IO: ${userType} ${userId} joined room ${MARKETING_CHAT_ROOM}`
    );
  });
  ```

  Tambahkan fungsi helper di atas blok `initSocketIO`:

  ```ts
  /**
   * Room percakapan marketing hanya untuk ADMIN dan EDITOR.
   * Sama dengan `requireRole("ADMIN", "EDITOR")` di jalur REST.
   */
  function canJoinMarketingChat(userType: SenderType | undefined): boolean {
    return userType === "ADMIN" || userType === "PROJECT_MANAGER";
  }
  ```

- [x] **Step 2: Typecheck backend**

  Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
  Expected: tanpa error.

- [x] **Step 3: Uji guard**

  Run: `cd backend && npx tsx scripts/verify-marketing-chat-socket-guard.ts`
  Expected: `[PASS] Klien DITOLAK join room marketing-chat`.

---

### Task 2: Sinkronisasi status koneksi dari webhook `session.status` (RC-3)

**Files:**
- Modify: `backend/src/gateway/openwaClient.ts` — tambah `findSessionById`/listing session
- Modify: `backend/src/services/openwaWebhook.service.ts:365-392` — `syncConnectionStatus`

**Interfaces:**
- Consumes: `openwa.findSessionByName(name)` yang sudah ada; gateway balas array session
  dengan field `id` (UUID) dan `name`.
- Produces: `export async function listOpenwaSessions(): Promise<OpenwaSession[]>` di
  `openwaClient.ts` (GET `/sessions`, tanpa filter nama) dan
  `resolveAccountKeyBySessionId(sessionId): Promise<string | null>` di
  `openwaWebhook.service.ts` — mengembalikan **nama** session (= `accountKey`).

- [x] **Step 1: Tambah `listOpenwaSessions`**

  ```ts
  /** Daftar semua session OpenWA. Dipakai untuk memetakan id -> nama. */
  export async function listOpenwaSessions(): Promise<OpenwaSession[]> {
    const result = await request<OpenwaSession[]>("GET", "/sessions");
    return Array.isArray(result) ? result : [];
  }
  ```

- [x] **Step 2: Perbaiki `syncConnectionStatus`**

  Ganti cara menentukan `accountKey` menjadi dua jalur:

  1. `const sessions = await listOpenwaSessions()` lalu cari `sessions.find(s => s.id === openwaSessionId)` → `accountKey = found.name`.
  2. Bila gateway tidak mengembalikan session (sudah dihapus), fallback ke
     `findSessionByName(openwaSessionId)` dan `accountKey = found[0]?.name ?? openwaSessionId`.

  Semua kegagalan gateway harus ditangkap (`.catch`) sehingga webhook tidak 500 —
  status DB tidak berubah, tapi event tetap `HANDLED`.

- [x] **Step 3: Pastikan `lastCheckedAt` diperbarui**

  Assertion: setelah event `session.status` diterima, `BroadcastChannelConnection.lastCheckedAt`
  untuk `accountKey` tersebut berubah ke waktu saat ini.

- [x] **Step 4: Uji**

  Run: `cd backend && npx tsx scripts/verify-openwa-webhook.ts`
  Expected: semua PASS, termasuk pemeriksaan update status koneksi.

---

### Task 3: Rekonsiliasi identitas LID → nomor +شيرkasan kontak kembar (RC-1, RC-2)

**Files:**
- Modify: `backend/src/services/marketingChat.service.ts` — `recordInboundMessage`,
  `ensureThread`, `createInboundContact`
- Test: `backend/scripts/verify-marketing-chat-lid.ts` (sudah ada)

**Interfaces:**
- Consumes: `resolveSender(sessionId, jid)` dari `backend/src/services/waIdentity.service.ts`
  → `{ chatId: string; phone: string | null; isLid: boolean }`.
- Produces: `recordInboundMessage()` sekarang mengembalikan
  `{ threadId: string | null; contactId: string | null; phone: string | null }`
  (menambah field `phone`), dan mengisi `thread.phone` serta `contact.phone`
  begitu nomor berhasil dipetakan.

- [x] **Step 1: Isi nomor pada thread & kontak yang sudah ada**

  Di `recordInboundMessage`, setelah `resolved` dihitung:

  ```ts
  const phone = resolved.phone;
  ```

  Saat thread ditemukan lewat `waChatId` dan kontak thread punya `phone === null`
  sementara `phone` (dari resolusi) tersedia → update `marketingContact.phone`
  dan `marketingChatThread.phone`. Bila kontak thread punya nomor **beda** dari
  `phone`, log peringatan konfliktal dan **jangan** menimpa nomor kontak yang ada.

- [x] **Step 2: Cegah kontak kembar**

  Sebelum `createInboundContact`, cari kontak yang sudah ada dengan nomor yang
  sama persis (`prisma.marketingContact.findFirst({ where: { phone } })`) —
  bila ada, pakai kontak itu dan jangan buat baru. Bila tidak, baru buat.

- [x] **Step 3: Perbarui return value**

  `return { threadId: thread.id, contactId: contact.id, phone: contact.phone }`
  pada semua jalur return yang berhasil.

- [x] **Step 4: Jalankan backfill Thread "Saiful"**

  Run: `cd backend && npx tsx scripts/backfill-marketing-chat-lid.ts`
  Expected: thread `230528410251287@lid` punya `phone` terisi dan kontak
  "Saiful" tanpa nomor (@lid) dihapus atau digabung.

- [x] **Step 5: Uji**

  Run: `cd backend && npx tsx scripts/verify-marketing-chat-lid.ts`
  Expected: PASS.

---

### Task 4: Status koneksi tampil di menu Kampanye (RC-5)

**Files:**
- Modify: `frontend-next/src/lib/marketing.ts` — `MarketingConnection`
- Modify: `backend/src/services/marketing.service.ts` — `listCampaigns` sertakan relasi `connection`
- Modify: `frontend-next/src/app/admin/(dashboard)/marketing/campaigns/new/CampaignForm.tsx`
- Modify: `frontend-next/src/app/admin/(dashboard)/marketing/campaigns/page.tsx`

**Interfaces:**
- Consumes: `GET /api/broadcasts/connections` → `data[]` berisi `status`,
  `statusMessage`, `lastCheckedAt` (sudah dikirim backend lewat `mapConnectionMetrics`).
- Produces:
  ```ts
  export interface MarketingConnection {
    id: string;
    channel: BroadcastChannelKey;
    provider: string;
    accountKey: string;
    label: string;
    senderIdentity: string | null;
    isEnabled: boolean;
    isPrimary: boolean;
    status: string;              // CONNECTED | DISCONNECTED | ERROR | ...
    statusMessage: string | null;
    lastCheckedAt: string | null;
  }
  ```
  dan `getMarketingConnections()` **tidak lagi** memfilter hanya `isEnabled`,
  tetapi mengembalikan semua koneksi; pemanggil yang butuh akun siap kirim
  memakai filter baru `isUsableForSending(connection)`.

- [x] **Step 1: Perbarui tipe frontend**

  Tambahkan `status`, `statusMessage`, `lastCheckedAt` pada `MarketingConnection`.

- [x] **Step 2: Ubah `getMarketingConnections`**

  Kembalikan semua koneksi (tanpa filter `isEnabled`) supaya admin melihat
  akun yang bermasalah beserta alasannya, bukan "Belum ada akun pengirim aktif".

- [x] **Step 3: Tambah helper pemilihan akun**

  ```ts
  /** Koneksi yang benar-benar bisa dipakai untuk mengirim pesan. */
  export function isUsableForSending(connection: MarketingConnection): boolean {
    return connection.isEnabled && connection.status === "CONNECTED";
  }
  ```

- [x] **Step 4: Sertakan relasi koneksi pada daftar kampanye**

  Di `listCampaigns` (backend), tambahkan `connection: true` pada `include`
  dan kembalikan `connectionLabel`, `connectionStatus` di setiap baris.

- [x] **Step 5: Tampilkan status di UI**

  - `CampaignForm.tsx`: opsi akun menampilkan status (mis. `Tersambung`,
    `Terputus`, `Perlu perhatian`); akun yang tidak bisa dipakai ditandai dan
    menjelaskan alasannya.
  - `campaigns/page.tsx`: kolom baru "Akun Pengirim" berisi label + badge status.

- [x] **Step 6: Typecheck + build frontend**

  Run: `cd frontend-next && npx tsc --noEmit && npx next build`
  Expected: sukses.

---

### Task 5: Pembersihan data dummy & sampah repo (RC-6)

**Files:**
- Modify: `backend/prisma/seed.ts` — hapus pembuatan data marketing dummy
- Modify: `backend/package.json` — `prisma.seed` tidak lagi membuat data marketing dummy
- Create: `backend/scripts/cleanup-marketing-dummy.ts` — penghapus data dummy idempoten
- Modify: `.gitignore` — masukkan berkas `.xlsx` root dan skrip sekali pakai
- Delete (dari index git, file tetap di disk): 4 `.xlsx` root, `nul`,
  `frontend-next/write_file.ps1`, `frontend-next/src/components/admin/ImageAnnotator.tsx.new`
- Delete (untracked): `backend/scripts/tmp-*.ts`

**Interfaces:**
- Consumes: skema Prisma di `backend/prisma/schema.prisma`.
- Produces: `backend/scripts/cleanup-marketing-dummy.ts` yang menghapus hanya
  data dummy (kontak tanpa tag `whatsapp-inbound` dan tanpa `inquiryId`,
  kampanye `SENT` tanpa penerima, daftar broadcast, template marketing,
  `BroadcastContact` bermerek demo/uji, `BroadcastCampaign` DRAFT, event inbound
  `event="test"`, notifikasi uji) dan **mempertahankan** data nyata.

- [x] **Step 1: Tulis skrip cleanup idempoten**

  Skrip mencetak ringkasan jumlah baris yang dihapus per tabel, dan menerima
  flag `--dry-run`.

- [x] **Step 2: Jalankan skrip**

  Run: `cd backend && npx tsx scripts/cleanup-marketing-dummy.ts --dry-run`
  Expected: daftar data yang akan dihapus, tanpa perubahan.
  Run: `cd backend && npx tsx scripts/cleanup-marketing-dummy.ts`
  Expected: data dummy hilang; thread percakapan & kontak `whatsapp-inbound` utuh.

- [x] **Step 3: Hilangkan sumber data dummy dari seed**

  Di `backend/prisma/seed.ts`, hapus blok pembuatan `broadcastContact`,
  `broadcastCampaign`, `marketingContact` dummy, `marketingTemplate`,
  `broadcastList`, `marketingCampaign` yang berasal dari seed lama.

- [x] **Step 4: Bersihkan repo**

  Jalankan `git rm --cached` untuk berkas yang harus tetap ada di disk, dan
  hapus `backend/scripts/tmp-*.ts` (untracked, tidak pernah dipakai lagi).

- [x] **Step 5: Pastikan seed idempoten**

  Run: `cd backend && npx tsx prisma/seed.ts`
  Expected: tidak ada data marketing dummy yang kembali.

---

### Task 6: Dokumentasi admin terbangun otomatis + menu chat (RC-7)

**Files:**
- Create: `backend/scripts/build-admin-docs.ts` — publisher konsolidasi
- Create: `docs/admin-panel/49-percakapan-whatsapp.md` — dokumentasi menu chat
- Modify: `docs/admin-panel/SANATA_ADMIN_PANEL_DOKUMENTASI.md` — hasil build
- Modify: `docs/admin-panel/SANATA_ADMIN_PANEL_DOKUMENTASI.html` — hasil build
- Modify: `docs/admin-panel/README.md` — sama dengan hasil build (Daftar Isi 1..49)

**Interfaces:**
- Consumes: semua `docs/admin-panel/NN-*.md` (kecuali README dan dua berkas
  konsolidasi) sebagai sumber; setiap berkas diawali heading `# N. Judul`.
- Produces: `backend/scripts/build-admin-docs.ts` yang menulis
  `SANATA_ADMIN_PANEL_DOKUMENTASI.md` dan `.html` secara deterministik.

- [x] **Step 1: Tulis publisher**

  Publisher harus: membaca berkas per-menu terurut, membangun Daftar Isi dari
  heading `# N. Judul` + baris `**URL**:` (bila ada), menyisipkan bagian
  non-menu yang sudah ada (Otentikasi, Navigasi, Konvensi UI, Status Reference,
  Tips Troubleshooting), lalu menulis MD dan HTML. Konverter Markdown→HTML
  mendukung: heading, paragraf, list (bullet/ordered), tabel, code block,
  blockquote, bold/italic, tautan.

- [x] **Step 2: Tulis dokumen menu 49**

  `docs/admin-panel/49-percakapan-whatsapp.md` memuat: URL `/admin/marketing/chat`,
  peran ADMIN/EDITOR, daftar thread, balasan, realtime, endpoint API
  (`/api/admin/marketing/chat/*`), nomor LID, danroits status koneksi.

- [x] **Step 3: Jalankan publisher**

  Run: `cd backend && npx tsx scripts/build-admin-docs.ts`
  Expected: MD dan HTML memuat 49 menu; HTML punya 49 `section-card`.

- [x] **Step 4: Verifikasi konsistensi**

  Run: `grep -c "section-card" docs/admin-panel/SANATA_ADMIN_PANEL_DOKUMENTASI.html`
  Expected: 49 (atau 50 bila kartu "Dokumentasi Lengkap" ikut dihitung — pastikan
  jumlah kartu menu = jumlah menu).

---

### Task 7: Perbaiki asumsi skrip verifikasi (RC-8)

**Files:**
- Modify: `backend/scripts/verify-marketing-chat.py`

**Interfaces:**
- Consumes: `GET /api/admin/marketing/chat/threads` → `data[]` dengan field
  `waChatId` dan `contactId`.
- Produces: assertion yang mencari thread lewat `waChatId` pesan uji, bukan
  `contactId`.

- [x] **Step 1: Ubah pencarian thread**

  Cari thread dengan `waChatId == f"{normalized_phone}@c.us"` (JID yang dipakai
  pada payload uji), dengan fallback ke `contactId`.

- [x] **Step 2: Jalankan skrip**

  Run: `cd backend && python scripts/verify-marketing-chat.py`
  Expected: semua PASS, termasuk "Thread dibuat dari pesan masuk".

---

### Task 8: Verifikasi menyeluruh

**Files:** tidak ada perubahan kode.

- [x] **Step 1: Typecheck + build**

  Run: `cd backend && npx tsc -p tsconfig.json --noEmit`
  Run: `cd frontend-next && npx tsc --noEmit && npx next build`
  Expected: tanpa error.

- [x] **Step 2: Jalankan seluruh skrip verifikasi yang relevan**

  Run (backend aktif di port 5000):
  `npx tsx scripts/verify-marketing-chat-socket-guard.ts`,
  `npx tsx scripts/verify-marketing-chat-lid.ts`,
  `npx tsx scripts/verify-openwa-webhook.ts`,
  `python scripts/verify-marketing-chat.py`
  Expected: 0 FAIL.

- [x] **Step 3: Cek state akhir database**

  Run: `cd backend && npx tsx scripts/tmp-state2.ts` (skrip audit, lalu hapus)
  Expected: 0 kontak tanpa tag `whatsapp-inbound` yang tersisa sebagai dummy;
  semua thread punya nomor atau `waChatId`; koneksi WA `CONNECTED` dengan
  `lastCheckedAt` segar.
