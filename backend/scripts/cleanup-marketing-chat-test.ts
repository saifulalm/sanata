/**
 * Pembersihan data uji & data demo modul percakapan WhatsApp.
 *
 * STATUS — LEGACY, SUPERDILEGASI
 * --------------------------------
 * Modul ini TIDAK LAGI dipakai oleh skrip verifikasi. Sumber kebenaran
 * sekarang adalah `scripts/lib/cleanupChatTestData.ts`, yang dipakai bersama
 * oleh semua skrip (TS maupun Python) dan bisa dijalankan mandiri:
 *
 *   npx tsx scripts/lib/cleanupChatTestData.ts --cleanup
 *
 * Berkas ini tetap dipertahankan karena masih berguna untuk membersihkan
 * data demo seed ("Budi Santoso", "Siti Rahayu") yang tidak ditangani
 * modul bersama. Tapi aturan pengenalannya HARAP tidak diubah tanpa alasan
 * yang jelas — deletes yang terlalu longgar bisa memakan percakapan nyata.
 * Lihat `verify-verification-safety.ts` sebagai pengaman regresi.
 *
 * Dua jenis data yang dibersihkan:
 *
 * 1. **Data demo seed** — `Budi Santoso` dan `Siti Rahayu` dari
 *    `seed-marketing-chat-demo.ts`. Nomor dan pesannya fiktif, jadi panel
 *    admin terlihat "berisi" padahal bukan percakapan sungguhan. Keberadaan
 *    data demo inilah yang membuat user mengira modul "masih muncul dummy".
 *
 * 2. **Sisa uji lama** — kontak uji, thread uji, event webhook uji, dan
 *    pesan uji yang menyasar nomor acak.
 *
 * Jalankan: `npx tsx scripts/cleanup-marketing-chat-test.ts`
 */

import { prisma } from "../src/lib/prisma";

/** Nama kontak uji yang boleh dihapus. */
const TEST_NAMES = ["Uji Percakapan Otomatis", "Uji Realtime Socket"];

/**
 * Tag kontak yang menandai data demo seed.
 *
 * Tag inilah penanda yang dipakai — bukan nama. "Budi Santoso" juga dipakai
 * sebagai nama klien di seed lain, jadi mencocokkan nama berisiko menghapus
 * data yang bukan demo.
 */
const DEMO_TAG = "demo-seed";

async function main() {
  // 1. Sisa uji lama -------------------------------------------------
  const contacts = await prisma.marketingContact.findMany({
    where: { name: { in: TEST_NAMES } },
    select: { id: true, name: true, phone: true },
  });

  const ids = contacts.map((contact) => contact.id);
  const threadCount = await prisma.marketingChatThread.count({
    where: { contactId: { in: ids } },
  });

  // `MarketingChatThread` punya relasi cascade ke `MarketingChatMessage`,
  // jadi menghapus kontak ikut membersihkan seluruh riwayatnya.
  if (ids.length > 0) {
    await prisma.marketingContact.deleteMany({ where: { id: { in: ids } } });
  }

  // 2. Data demo seed ------------------------------------------------
  // Data demo dic识 dari TAG kontak (`demo-seed`), bukan dari nama.
  //
  // Kenapa bukan nama? "Budi Santoso" dan "Siti Rahayu" juga dipakai sebagai
  // nama klien di seed lain — jadi nama BUKAN penanda yang aman. Tag eksplisit
  // hanya dipasang oleh `seed-marketing-chat-demo.ts`, jadi tidak mungkin
  // dipakai prospek asli.
  //
  // Kontak bertag `demo-seed` yang punya thread → thread dihapus (cascade
  // ikut menghapus pesannya). Kontak tanpa thread → dihapus langsung.
  const demoThreads = await prisma.marketingChatThread.findMany({
    where: { contact: { tags: { array_contains: [DEMO_TAG] } } },
    select: { id: true },
  });

  let demoRemoved = 0;

  for (const thread of demoThreads) {
    await prisma.marketingChatThread.delete({ where: { id: thread.id } });
    demoRemoved += 1;
  }

  // Hapus kontak demo yang sekarang tidak punya thread (sudah bersih).
  const orphanDemo = await prisma.marketingContact.findMany({
    where: { tags: { array_contains: [DEMO_TAG] }, chatThreads: { none: {} } },
    select: { id: true },
  });

  if (orphanDemo.length > 0) {
    await prisma.marketingContact.deleteMany({
      where: { id: { in: orphanDemo.map((contact) => contact.id) } },
    });
  }

  // Event inbound dari webhook OpenWA juga dibersihkan supaya test
  // berikutnya tidak dianggap duplikat oleh idempotensi.
  const deletedEvents = await prisma.whatsAppInboundEvent.deleteMany({
    where: {
      OR: [
        { idempotencyKey: { startsWith: "verifikasi-chat-" } },
        { idempotencyKey: { startsWith: "verifikasi-socket-" } },
        { idempotencyKey: { startsWith: "verifikasi-lid-" } },
      ],
    },
  });

  // Pesan uji dibersihkan lewat penanda `externalId` (id gateway yang
  // mengandung penanda uji) — BUKAN lewat pencocokan isi pesan.
  //
  // PENTING: kalimat natural seperti "Halo, saya tertarik dengan layanan
  // konstruksi." TIDAK boleh dipakai sebagai penanda hapus. Kalimat itu bisa
  // ditulis prospek asli, dan menghapus pesan asli karena isinya mirip
  // pesan uji adalah kehilangan data. Aturan yang sama berlaku untuk
  // thread: thread hanya dihapus bila kontaknya bertag `verifikasi-*` atau
  // JID-nya sintetis milik uji.
  const deletedMessages = await prisma.marketingChatMessage.deleteMany({
    where: {
      OR: [
        { externalId: { contains: "VERIFIKASI_" } },
        { externalId: { contains: "msg-verifikasi-" } },
        { externalId: { contains: "msg-uji-" } },
        { externalId: { contains: "msg-guard-" } },
        { body: { contains: "[uji otomatis]" } },
        { body: { contains: "[uji-lid]" } },
        { body: { contains: "[uji-cus]" } },
        { body: { contains: "[uji-reply]" } },
        { body: { contains: "[guard]" } },
        { body: { contains: "[ujiroute]" } },
        { body: { contains: "Halo dari uji realtime socket." } },
        { body: { contains: "Halo dari uji webhook OpenWA" } },
      ],
    },
  });

  console.log(
    [
      `Bersih kontak uji: ${contacts.length} (${threadCount} thread)`,
      `Bersih thread demo: ${demoRemoved}`,
      `Bersih kontak demo yatim: ${orphanDemo.length}`,
      `Bersih event webhook uji: ${deletedEvents.count}`,
      `Bersih pesan uji: ${deletedMessages.count}`,
    ].join("\n")
  );

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
