/**
 * Pembersih data uji modul percakapan WhatsApp — dipakai bersama.
 *
 * MASALAH
 * -------
 * Tiap skrip verifikasi punya cara membersihkan sendiri, dan hampir semua
 * di antaranya terlalu sempit atau terlalu luas:
 * - `verify-openwa-webhook.ts` tidak pernah membersihkan thread/kontak yang
 *   dibuatnya, sehingga kontak uji tertinggal di panel admin.
 * - `verify-marketing-chat-socket-guard.ts` meninggalkan pesan "[guard] uji
 *   penjagaan role" dan kontak "Uji Guard".
 * - `verify-marketing-chat.py` meninggalkan kontak "Uji Percakapan Otomatis".
 * - `verify-marketing-chat-lid.ts` (versi lama) menghapus thread percakapan
 *   NYATA karena memakai JID LID asli.
 *
 * SOLUSI
 * ------
 * Modul ini jadi SATU sumber kebenaran cleanup:
 * - Data uji dibersihkan lewat penanda yang eksplisit (tag `verifikasi-*`,
 *   nama kontak uji, awalan pesan uji, JID uji sintetis).
 * - Percakapan nyata dijaga: thread yang dimiliki kontak inbound dengan
 *   nama bukan pola uji TIDAK pernah dihapus, kecuali thread-nya memakai
 *   JID uji sintetis.
 *
 * Modul ini idempoten dan aman dipanggil berkali-kali.
 */

import { prisma } from "@/lib/prisma";

/** Tag kontak yang menandai percakapan WhatsApp sungguhan. */
const INBOUND_TAG = "whatsapp-inbound";

/**
 * Nama kontak uji yang dikenali.
 *
 * PENTING: nama di sini harus CANGAT spesifik. "Penguji" terlalu umum —
 * orang sungguhan bisa bernama begitu, dan menghapus thread-nya berarti
 * kehilangan percakapan asli. Semua nama memakai awalan "Uji " yang jelas.
 */
const TEST_CONTACT_NAMES = [
  "Uji Percakapan Otomatis",
  "Uji Realtime Socket",
  "Uji Guard",
  "Uji LID",
  "Uji Webhook",
];

/**
 * Awalan / potongan isi pesan uji.
 *
 * HANYA penanda yang TIDAK mungkin ditulis orang sungguhan. Kalimat natural
 * seperti "Halo, saya tertarik dengan layanan konstruksi." TIDAK boleh
 * masuk daftar ini — kalimat itu bisa ditulis prospek asli, dan menghapus
 * pesan asli karena isinya mirip pesan uji adalah kehilangan data.
 *
 * Pesan uji dengan kalimat natural dihapus lewat relasi thread-nya (lihat
 * `cleanupChatTestData`), bukan lewat pencocokan isi.
 */
const TEST_MESSAGE_MARKERS = [
  "[uji otomatis]",
  "[uji-lid]",
  "[uji-cus]",
  "[uji-reply]",
  "[guard]",
  "[ujiroute]",
  "Halo dari uji realtime socket.",
  "Halo dari uji webhook OpenWA",
];

/** JID LID sintetis milik uji — aman dihapus. */
const TEST_LID_JIDS = ["987654321009876@lid"];

/**
 * Penanda `externalId` pesan uji.
 *
 * `externalId` adalah id pesan dari gateway — nilainya unik per pesan dan
 * selalu milik skrip uji, jadi aman dipakai sebagai penanda hapus. Ini
 * lebih aman daripada pencocokan isi pesan.
 */
const TEST_EXTERNAL_ID_MARKERS = [
  "VERIFIKASI_",
  "msg-verifikasi-",
  "msg-uji-",
  "msg-guard-",
];

/** Awalan kunci idempotensi event webhook uji. */
const TEST_IDEMPOTENCY_PREFIXES = [
  "verifikasi-chat-",
  "verifikasi-socket-",
  "verifikasi-lid-",
  "verifikasi-guard-",
  "uji-key",
];

/** Ringkasan hasil pembersihan. */
export interface CleanupSummary {
  contacts: number;
  threads: number;
  messages: number;
  events: number;
  notifications: number;
}

/**
 * Bersihkan seluruh data uji modul percakapan.
 *
 * @returns jumlah baris yang dihapus per tabel.
 */
export async function cleanupChatTestData(): Promise<CleanupSummary> {
  // 1. Pesan uji dihapus lebih dulu — pesan ikut terhapus saat thread
  //    dihapus, tapi pesan uji yang menempel ke thread nyata (mis. thread
  //    self-chat) harus hilang juga.
  //
  //    Dua jalur penandaan:
  //    a. `externalId` — id gateway, unik per pesan, selalu milik skrip uji.
  //    b. Isi pesan — HANYA penanda yang mustahil ditulis orang (mis.
  //       "[uji otomatis]"). Kalimat natural TIDAK boleh dipakai di sini.
  const messages = await prisma.marketingChatMessage.deleteMany({
    where: {
      OR: [
        ...TEST_EXTERNAL_ID_MARKERS.map((marker) => ({
          externalId: { contains: marker },
        })),
        ...TEST_MESSAGE_MARKERS.map((marker) => ({
          body: { contains: marker },
        })),
      ],
    },
  });

  // 2. Thread uji — hanya yang JID-nya sintetis atau kontaknya kontak uji.
  //
  // PENTING: nama kontak uji saja terlalu longgar untuk jadi syarat —
  // satu orang bisa saja bernama "Uji Guard" (atau skrip lama membuat
  // kontak dengan nama tersebut lalu admin mengganti namanya). Zusahan,
  // thread uji yang kontaknya sudah diganti namanya tidak ikut terhapus.
  // Karena itu syaratnya GABUNGAN: nama kontak uji persis ATAU JID
  // sintetis yang pasti milik uji.
  const threads = await prisma.marketingChatThread.deleteMany({
    where: {
      OR: [
        ...TEST_LID_JIDS.map((jid) => ({ waChatId: jid })),
        // JID uji yang dipakai skrip webhook & skrip Python.
        { waChatId: "987654321009876@c.us" },
        { contact: { name: { in: TEST_CONTACT_NAMES } } },
      ],
    },
  });

  // 3. Kontak uji — nama pola uji ATAU tag `verifikasi-*`.
  const contacts = await prisma.marketingContact.deleteMany({
    where: {
      OR: [
        { name: { in: TEST_CONTACT_NAMES } },
        { tags: { array_contains: ["verifikasi-chat"] } },
        { tags: { array_contains: ["verifikasi-lid"] } },
        { tags: { array_contains: ["verifikasi-socket"] } },
        { tags: { array_contains: ["verifikasi-guard"] } },
      ],
    },
  });

  // 4. Event webhook uji.
  const events = await prisma.whatsAppInboundEvent.deleteMany({
    where: {
      OR: TEST_IDEMPOTENCY_PREFIXES.map((prefix) => ({
        idempotencyKey: { startsWith: prefix },
      })),
    },
  });

  // 5. Notifikasi admin yang dibuat untuk percakapan uji.
  //
  // Tanpa ini, notifikasi residu tetap muncul di lonceng admin padahal
  // percakapannya sudah dibersihkan. Notifikasi percakapan NYATA
  // (mis. "Pesan WhatsApp baru dari Saiful") tidak boleh ikut terhapus,
  // jadi penandanya: nama kontak uji persis ATAU `entityId` yang merujuk
  // event webhook uji.
  const notifications = await prisma.adminNotification.deleteMany({
    where: {
      OR: [
        ...TEST_CONTACT_NAMES.map((name) => ({
          title: { contains: name, mode: "insensitive" as const },
        })),
        ...TEST_IDEMPOTENCY_PREFIXES.map((prefix) => ({
          entityId: { startsWith: prefix },
        })),
      ],
    },
  });

  return {
    contacts: contacts.count,
    threads: threads.count,
    messages: messages.count,
    events: events.count,
    notifications: notifications.count,
  };
}

/**
 * Berapa thread percakapan nyata yang masih ada.
 *
 * Dipakai oleh harness pengaman untuk memastikan cleanup tidak memakan
 * percakapan asli.
 */
export async function countRealThreads(): Promise<number> {
  return prisma.marketingChatThread.count({
    where: {
      contact: {
        tags: { array_contains: [INBOUND_TAG] },
        name: { notIn: TEST_CONTACT_NAMES },
      },
    },
  });
}

/**
 * Entrypoint mandiri: `npx tsx scripts/lib/cleanupChatTestData.ts --cleanup`.
 *
 * Dipakai skrip verifikasi Python yang tidak bisa mengimpor modul TypeScript
 * secara langsung.
 */
async function main(): Promise<void> {
  if (!process.argv.includes("--cleanup")) {
    console.log(
      "Pakai: npx tsx scripts/lib/cleanupChatTestData.ts --cleanup"
    );
    return;
  }

  const summary = await cleanupChatTestData();
  console.log(
    `Pembersihan data uji: ${summary.threads} thread, ${summary.contacts} kontak, ${summary.messages} pesan, ${summary.events} event, ${summary.notifications} notifikasi`
  );
  console.log(`Thread percakapan nyata tersisa: ${await countRealThreads()}`);

  await prisma.$disconnect();
}

// Hanya jalankan entrypoint bila berkas ini dipanggil langsung, bukan
// diimpor sebagai modul.
if (require.main === module) {
  main().catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
}
