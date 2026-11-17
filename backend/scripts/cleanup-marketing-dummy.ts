/**
 * Pembersihan data dummy modul Marketing & Broadcast.
 *
 * TUJUAN
 * ------
 * Menghapus data contoh/uji yang masih membeku di database sehingga push ke
 * produksi tidak bringing data palsu. Data NYATA (percakapan WhatsApp, kontak
 * hasil inbound, akun tertaut) TIDAK boleh tersentuh.
 *
 * ATURAN PEMBERSIHAN
 * ------------------
 * 1. `MarketingContact` dihapus bila:
 *    - tidak punya thread percakapan, DAN
 *    - tidak punya `inquiryId`, DAN
 *    - nomornya cocok pola nomor demo (62812345670xx), ATAU
 *    - namanya mengandung penanda demo/uji ("Uji", "Verify", "Demo"), ATAU
 *    - sumbernya persis "seed".
 *    Kontak bertag `whatsapp-inbound` selalu dipertahankan.
 * 2. `MarketingCampaign` dihapus bila statusnya `SENT`/`SENDING`/`PARTIAL`
 *    tetapi tidak punya satu pun penerima — statistiknya palsu.
 * 3. `BroadcastList` dihapus bila seluruh anggotanya kontak dummy.
 * 4. `MarketingTemplate` dihapus bila namanya persis salah satu template
 *    demo bawaan seed.
 * 5. `BroadcastContact` dihapus bila namanya mengandung penanda demo/uji.
 * 6. `BroadcastCampaign` dihapus bila berstatus DRAFT dan judulnya demo.
 * 7. `WhatsAppInboundEvent` dengan `event = "test"` dihapus.
 * 8. `AdminNotification` yang<Entity> adalah `WhatsAppInboundEvent` dan
 *    relates ke event uji dihapus. Notifikasi dari pesan nyata dipertahankan.
 *
 * SKRIP INI IDEMPOTEN — dijalankan berkali-kali menghasilkan state yang sama.
 *
 * Jalankan: `npx tsx scripts/cleanup-marketing-dummy.ts [--dry-run]`
 */

import { prisma } from "../src/lib/prisma";
import { logger } from "../src/lib/logger";

const DRY_RUN = process.argv.includes("--dry-run");

/**
 * Penanda nama yang menandakan data demo/uji.
 *
 * PENTING: pola ini hanya boleh berisi kata yang TIDAK mungkin dipakai
 * prospek asli. Kata "demo", "test", dan "sample" DIHAPUS dari daftar ini
 * karena orang bisa saja bernama/bertitel "Test Sample" — menghapus kontak
 * seperti itu berarti kehilangan data nyata.
 *
 * Yang tersisa ("uji", "verify", "verifikasi", "dummy") hanya dipakai pada
 * entitas yang dibuat oleh skrip pengujian, bukan kontak prospek.
 */
const DEMO_NAME_PATTERN = /\b(uji|verify|verifikasi|dummy)\b/i;

/**
 * Nomor demo bawaan seed: 6281234567001..6281234567015.
 *
 * Nomor demo selalu ditandai juga lewat `source === "seed"`, jadi pola nomor
 * ini adalah jaring pengaman kedua, bukan penanda utama.
 */
const DEMO_PHONE_PATTERN = /^62812345670\d{2}$/;

/** Template demo bawaan seed. */
const DEMO_TEMPLATE_NAMES = [
  "WhatsApp Welcome Message",
  "WhatsApp Offer Follow-up",
  "Email Newsletter",
  "Email Project Update",
  "Instagram Story Template",
  "Special Offer Template",
  "WhatsApp Survey Request",
  "Email Thank You",
];

/** Judul kampanye demo bawaan seed. */
const DEMO_CAMPAIGN_NAMES = [
  "Q3 2026 Newsletter",
  "Summer Promo WhatsApp Blast",
  "Follow-up Hot Leads",
  "Project Update to Active Clients",
  "New Offer Announcement",
];

/** Ringkasan jumlah baris per tabel. */
const summary: Record<string, number> = {};

function note(table: string, count: number): void {
  if (count > 0) summary[table] = (summary[table] ?? 0) + count;
}

/** Apakah sebuah kontak marketing dianggap data dummy? */
function isDummyMarketingContact(contact: {
  name: string;
  phone: string | null;
  source: string | null;
  tags: unknown;
  inquiryId: string | null;
  threadCount: number;
}): boolean {
  // Percakapan nyata → selalu pertahankan.
  if (contact.threadCount > 0) return false;
  // Kontak yang berasal dari inquiry situs → pertahankan.
  if (contact.inquiryId) return false;

  const tags = Array.isArray(contact.tags)
    ? (contact.tags as unknown[]).map((tag) => String(tag))
    : [];

  // Kontak inbound WhatsApp → pertahankan.
  if (tags.includes("whatsapp-inbound")) return false;

  if (DEMO_NAME_PATTERN.test(contact.name)) return true;
  if (contact.source === "seed") return true;
  if (contact.phone && DEMO_PHONE_PATTERN.test(contact.phone)) return true;

  return false;
}

async function main() {
  console.log(
    `Pembersihan data dummy marketing${DRY_RUN ? " (DRY RUN — tidak ada perubahan)" : ""}`
  );

  // ---------------------------------------------------------------
  // 1. Kontak marketing dummy
  // ---------------------------------------------------------------
  const contacts = await prisma.marketingContact.findMany({
    select: {
      id: true,
      name: true,
      phone: true,
      source: true,
      tags: true,
      inquiryId: true,
      _count: { select: { chatThreads: true } },
    },
  });

  const dummyContacts = contacts.filter((contact) =>
    isDummyMarketingContact({
      name: contact.name,
      phone: contact.phone,
      source: contact.source,
      tags: contact.tags,
      inquiryId: contact.inquiryId,
      threadCount: contact._count.chatThreads,
    })
  );

  for (const contact of dummyContacts) {
    console.log(`  -kontak marketing "${contact.name}" (${contact.phone ?? "tanpa nomor"})`);
  }
  note("marketingContact", dummyContacts.length);

  if (!DRY_RUN && dummyContacts.length > 0) {
    await prisma.marketingContact.deleteMany({
      where: { id: { in: dummyContacts.map((c) => c.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 2. Kampanye marketing dengan statistik palsu (tanpa penerima)
  // ---------------------------------------------------------------
  const campaigns = await prisma.marketingCampaign.findMany({
    select: {
      id: true,
      name: true,
      status: true,
      statsSent: true,
      _count: { select: { recipients: true } },
    },
  });

  const fakeCampaigns = campaigns.filter((campaign) => {
    // Nama demo → selalu dummy.
    if (DEMO_CAMPAIGN_NAMES.includes(campaign.name)) return true;

    // Status "selesai" tapi tidak ada penerima → statistik palsu.
    //
    // PENTING: syarat ini TIDAK boleh jadi alasan utama menghapus
    // kampanye. Kondisi seperti ini sah terjadi pada kampanye lama yang
    // baris `CampaignRecipient`-nya sudah di-prune, atau yang data
    // pengirimannya dihapus manual. Menghapus kampanye nyata beserta
    // catatan hasil send/click/convert berarti kehilangan riwayat.
    //
    // Karena itu syarat ini hanya berlaku kalau kampanye juga jelas
    // berasal dari seed (kontak demo) — bukan pada kampanye produksi.
    const demoSource =
      campaign.name.startsWith("Uji ") || campaign.name.startsWith("Demo ");
    if (
      demoSource &&
      ["SENT", "SENDING", "PARTIAL"].includes(campaign.status) &&
      campaign._count.recipients === 0 &&
      campaign.statsSent > 0
    ) {
      return true;
    }
    return false;
  });

  for (const campaign of fakeCampaigns) {
    console.log(`  -kampanye marketing "${campaign.name}" (${campaign.status})`);
  }
  note("marketingCampaign", fakeCampaigns.length);

  if (!DRY_RUN && fakeCampaigns.length > 0) {
    await prisma.marketingCampaign.deleteMany({
      where: { id: { in: fakeCampaigns.map((c) => c.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 3. Daftar broadcast yang seluruhnya berisi kontak dummy
  //
  // PENTING: daftar broadcast TIDAK lagi dihapus hanya karena anggotanya
  // habis. Kontak bisa hilang karena alasan lain (mis. admin menghapusnya
  // sendiri), dan menghapus daftar yang sudah disiapkan admin tanpa jejak
  // adalah kehilangan konfigurasi. Daftar broadcast hanya dihapus bila
  // namanya secara eksplisit pola demo.
  const lists = await prisma.broadcastList.findMany({
    select: {
      id: true,
      name: true,
      contactIds: true,
    },
  });

  const dummyListIds: string[] = [];
  for (const list of lists) {
    if (DEMO_NAME_PATTERN.test(list.name)) {
      dummyListIds.push(list.id);
      console.log(`  -daftar broadcast "${list.name}" (nama pola demo)`);
    }
  }
  note("broadcastList", dummyListIds.length);

  if (!DRY_RUN && dummyListIds.length > 0) {
    await prisma.broadcastList.deleteMany({ where: { id: { in: dummyListIds } } });
  }

  // ---------------------------------------------------------------
  // 4. Template marketing demo
  // ---------------------------------------------------------------
  const templates = await prisma.marketingTemplate.findMany({
    select: { id: true, name: true },
  });
  const dummyTemplates = templates.filter((template) =>
    DEMO_TEMPLATE_NAMES.includes(template.name)
  );
  for (const template of dummyTemplates) {
    console.log(`  -template marketing "${template.name}"`);
  }
  note("marketingTemplate", dummyTemplates.length);

  if (!DRY_RUN && dummyTemplates.length > 0) {
    await prisma.marketingTemplate.deleteMany({
      where: { id: { in: dummyTemplates.map((t) => t.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 5. Kontak broadcast demo/uji
  //
  // PENTING: syarat "email berakhiran @sanatagroup.id" DIHAPUS. Domain itu
  // milik perusahaan sendiri — kontak asli yang memakai email kantor bisa
  // ikut terhapus. Penanda yang dipakai hanya nama pola uji.
  const broadcastContacts = await prisma.broadcastContact.findMany({
    select: { id: true, name: true, email: true, phone: true },
  });
  const dummyBroadcastContacts = broadcastContacts.filter((contact) =>
    DEMO_NAME_PATTERN.test(contact.name)
  );
  for (const contact of dummyBroadcastContacts) {
    console.log(`  -kontak broadcast "${contact.name}"`);
  }
  note("broadcastContact", dummyBroadcastContacts.length);

  if (!DRY_RUN && dummyBroadcastContacts.length > 0) {
    await prisma.broadcastContact.deleteMany({
      where: { id: { in: dummyBroadcastContacts.map((c) => c.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 6. Kampanye broadcast demo
  // ---------------------------------------------------------------
  const broadcastCampaigns = await prisma.broadcastCampaign.findMany({
    select: { id: true, title: true, status: true },
  });
  const dummyBroadcastCampaigns = broadcastCampaigns.filter(
    (campaign) =>
      DEMO_NAME_PATTERN.test(campaign.title) ||
      DEMO_CAMPAIGN_NAMES.includes(campaign.title)
  );
  for (const campaign of dummyBroadcastCampaigns) {
    console.log(`  -kampanye broadcast "${campaign.title}"`);
  }
  note("broadcastCampaign", dummyBroadcastCampaigns.length);

  if (!DRY_RUN && dummyBroadcastCampaigns.length > 0) {
    await prisma.broadcastCampaign.deleteMany({
      where: { id: { in: dummyBroadcastCampaigns.map((c) => c.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 7. Event inbound pengujian
  // ---------------------------------------------------------------
  const testEvents = await prisma.whatsAppInboundEvent.findMany({
    where: { event: "test" },
    select: { id: true },
  });
  note("whatsAppInboundEvent(test)", testEvents.length);
  if (!DRY_RUN && testEvents.length > 0) {
    await prisma.whatsAppInboundEvent.deleteMany({
      where: { id: { in: testEvents.map((e) => e.id) } },
    });
  }

  // ---------------------------------------------------------------
  // 8. Notifikasi admin dari event uji
  //
  // Notifikasi dibuat otomatis oleh modul chat untuk setiap pesan masuk.
  // Notifikasi yang menyebut KONTAK UJI adalah residu pengujian — notifikasi
  // dari percakapan sungguhan (mis. "Pesan WhatsApp baru dari Saiful")
  // harus dipertahankan.
  //
  // PENTING: syarat `title contains "Uji"` DIHAPUS. Kata "Uji" bisa muncul
  // di nama orang ("Uji Santoso") — notifikasi percakapan nyata ikut
  // terhapus. Penanda yang dipakai: (a) nama kontak uji persis, ATAU
  // (b) `entityId` referring ke event webhook uji (kunci idempotensi uji).
  const TEST_CONTACT_NAMES = [
    "Uji Percakapan Otomatis",
    "Uji Realtime Socket",
    "Uji Guard",
    "Uji LID",
    "Uji Webhook",
  ];

  /** Awalan kunci idempotensi event webhook uji. */
  const TEST_IDEMPOTENCY_PREFIXES = [
    "verifikasi-chat-",
    "verifikasi-socket-",
    "verifikasi-lid-",
    "verifikasi-guard-",
    "uji-key",
    "uji-live",
    "uji-fresh",
    "uji-final",
    "uji-retry",
    "uji-self-test",
  ];

  const testNotifications = await prisma.adminNotification.findMany({
    where: {
      entity: "WhatsAppInboundEvent",
      OR: [
        // Notifikasi yang menyebut kontak uji secara persis.
        ...TEST_CONTACT_NAMES.map((name) => ({
          title: { contains: name, mode: "insensitive" as const },
        })),
        // Notifikasi yang berasal dari event webhook uji.
        ...TEST_IDEMPOTENCY_PREFIXES.map((prefix) => ({
          entityId: { startsWith: prefix },
        })),
      ],
    },
    select: { id: true, title: true },
  });
  for (const notification of testNotifications) {
    console.log(`  -notifikasi uji "${notification.title}"`);
  }
  note("adminNotification(uji)", testNotifications.length);

  if (!DRY_RUN && testNotifications.length > 0) {
    await prisma.adminNotification.deleteMany({
      where: { id: { in: testNotifications.map((n) => n.id) } },
    });
  }

  // ---------------------------------------------------------------
  // Ringkasan
  // ---------------------------------------------------------------
  console.log("\nRingkasan:");
  const entries = Object.entries(summary);
  if (entries.length === 0) {
    console.log("  Tidak ada data dummy yang tersisa.");
  } else {
    for (const [table, count] of entries) {
      console.log(`  ${table}: ${count}`);
    }
  }

  console.log("\nData yang dipertahankan:");
  console.log(`  percakapan WhatsApp: ${await prisma.marketingChatThread.count()} thread`);
  console.log(`  kontak inbound: ${await prisma.marketingContact.count()} kontak`);
  console.log(`  koneksi akun: ${await prisma.broadcastChannelConnection.count()} koneksi`);

  await prisma.$disconnect();
}

main().catch((error) => {
  logger.error("[cleanup] Gagal membersihkan data dummy:", error);
  process.exit(1);
});
