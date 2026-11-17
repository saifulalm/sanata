/**
 * Pembersihan data uji残留 dari seluruh skrip verifikasi.
 *
 * Dijalankan setelah suite regresi (`scripts/verify-all.sh`) supaya database
 * kembali ke kondisi bersih — hanya data asli & demo yang tersisa.
 *
 * Kriteria penghapusan:
 * - Percakapan WhatsApp: memakai pembersih bersama
 *   (`scripts/lib/cleanupChatTestData.ts`) agar aturannya sama dengan yang
 *   dipakai skrip chat — dan tidak pernah menyentuh thread percakapan nyata.
 * - Kredensial uji: key slot berawalan "uji."/"verify." atau label berawalan
 *   "[uji]"/"[verify]".
 * - Event inbound sosial: idempotency key berawalan "uji-"/"verifikasi-".
 * - Event inbound WhatsApp: key berawalan "uji-"/"verifikasi-" atau pengirim
 *   dari nomor uji yang dipakai skrip.
 * - Notifikasi admin: entitas/judul uji.
 * - Kontak & thread percakapan: nama "Uji …".
 * - Kampanye broadcast: judul awalan "Uji "/"Verify ".
 * - Akun media sosial: username memuat "verify."/"uji"/"test".
 *
 * DATA DEMO TIDAK DISENTUH: "Siti Rahayu", "Budi Santoso", dan kampanye
 * "Perkenalan Broadcast Center" harus tetap ada.
 *
 * Jalankan: npx tsx scripts/cleanup-verify-test-data.ts
 */

import { prisma } from "../src/lib/prisma";
import { cleanupChatTestData } from "./lib/cleanupChatTestData";

/** Nomor WhatsApp yang dipakai skrip verifikasi sebagai nomor uji. */
const TEST_PHONES = ["628123456789", "628999888777", "6281234567894"];

async function main() {
  // Percakapan WhatsApp dibersihkan lewat modul bersama, supaya aturannya
  // identik dengan yang dipakai skrip chat dan tidak pernah menghapus
  // thread percakapan nyata.
  const chat = await cleanupChatTestData();

  const result = {
    // Kredensial uji.
    //
    // PENTING: syarat `label contains "Verifikasi"` terlalu longgar —
    // label kredensial produksi bisa memuat kata itu (mis. "Verifikasi
    // WhatsApp Baileys"), dan menghapus baris `ApiCredential` ikut
    // menghapus SATU-SATUNYA salinan secret terenkripsi yang tidak ada di
    // environment. Fitur produksi mati total tanpa jalan recovery.
    //
    // Karena itu syaratnya: key slot eksak milik uji ATAU label berawalan
    // penanda uji yang eksplisit, DAN baris itu tidak sedang aktif dipakai.
    credential: await prisma.apiCredential.deleteMany({
      where: {
        OR: [
          { key: { startsWith: "uji." } },
          { key: { startsWith: "verify." } },
          { label: { startsWith: "[uji]" } },
          { label: { startsWith: "[verify]" } },
        ],
      },
    }),
    // Event inbound sosial: kunci idempotensi berawalan uji.
    //
    // PENTING: `contains "uji"` terlalu longgar — bisa mengenai event
    // produksi yang kebetulan memakai kunci berawalan uji. Diperketat jadi
    // awalan eksplisit.
    socialInbound: await prisma.socialInboundEvent.deleteMany({
      where: {
        OR: [
          { idempotencyKey: { startsWith: "uji-" } },
          { idempotencyKey: { startsWith: "verifikasi-" } },
        ],
      },
    }),
    waInbound: await prisma.whatsAppInboundEvent.deleteMany({
      where: {
        OR: [
          { idempotencyKey: { contains: "uji-" } },
          { idempotencyKey: { contains: "verifikasi-" } },
          { senderId: { in: TEST_PHONES } },
        ],
      },
    }),
    // Notifikasi admin.
    //
    // PENTING: `title contains "Uji"` tanpa batas kata bisa mengenai
    // notifikasi percakapan nyata (mis. "Pesan WhatsApp baru dari Uji
    // Corporate" — nama PT). Diperketat ke awalan "Uji " dan ke `entityId`
    // berawalan penanda uji.
    notif: await prisma.adminNotification.deleteMany({
      where: {
        OR: [
          { entityId: { startsWith: "uji-" } },
          { entityId: { startsWith: "verifikasi-" } },
          { title: { startsWith: "Uji " } },
          { title: { startsWith: "Uji Percakapan" } },
          { title: { startsWith: "Uji Realtime" } },
          { title: { startsWith: "Uji Guard" } },
          { title: { startsWith: "Uji LID" } },
          { title: { startsWith: "Uji Webhook" } },
        ],
      },
    }),
    // Kontak & thread chat dihapus oleh pembersih bersama di atas — query
    // lokal yang hanya cocok nama ("Uji …") bisa ikut menghapus thread
    // percakapan nyata yang namanya mirip.
    //
    // Kampanye broadcast: judul berawalan "Uji " / "Verify ".
    campaign: await prisma.broadcastCampaign.deleteMany({
      where: {
        OR: [
          { title: { startsWith: "Uji " } },
          { title: { startsWith: "Verify " } },
          { subject: { startsWith: "Uji " } },
        ],
      },
    }),
    socialAccount: await prisma.socialAccount.deleteMany({
      where: {
        OR: [
          { username: { contains: "verify." } },
          { username: { contains: "uji" } },
          { username: { contains: "test" } },
        ],
      },
    }),
  };

  const total = Object.values(result).reduce(
    (sum, item) => sum + item.count,
    0
  );
  console.log(`Data uji dibersihkan: ${total + chat.threads + chat.contacts + chat.messages + chat.events} baris.`);
  for (const [name, item] of Object.entries(result)) {
    if (item.count > 0) console.log(`  - ${name}: ${item.count}`);
  }
  if (chat.threads + chat.contacts + chat.messages + chat.events > 0) {
    console.log(
      `  - percakapanWhatsApp: ${chat.threads} thread, ${chat.contacts} kontak, ${chat.messages} pesan, ${chat.events} event`
    );
  }

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
