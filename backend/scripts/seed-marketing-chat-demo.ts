/**
 * Seed data uji untuk tampilan panel chat.
 *
 * Membuat kontak + thread + percakapan supaya UI bisa diverifikasi
 * secara visual (pesan masuk, pesan keluar, status gagal).
 *
 * Jalankan: `npx tsx scripts/seed-marketing-chat-demo.ts`
 */

import { prisma } from "../src/lib/prisma";

async function main() {
  const suffix = String(Date.now()).slice(-6);

  // 1. Kontak yang sedang aktif berchat.
  //
  // Tag `demo-seed` adalah penanda yang dipakai pembersih
  // (`cleanup-marketing-chat-test.ts`) untuk mengenali data demo. Tanpa tag
  // ini, data demo tidak bisa dibedakan dari percakapan prospek asli.
  const budi = await prisma.marketingContact.create({
    data: {
      name: "Budi Santoso",
      phone: `6281234${suffix}`,
      email: `budi.${suffix}@sanatagroup.id`,
      companyName: "CV Maju Jaya Konstruksi",
      position: ".Project Manager",
      tags: ["prospek", "kontraktor", "demo-seed"],
      leadScore: 78,
    },
  });

  const budiThread = await prisma.marketingChatThread.create({
    data: {
      contactId: budi.id,
      channel: "WHATSAPP",
      phone: budi.phone!,
      lastMessagePreview: "Baik, saya tunggu pricelistnya ya Pak.",
      lastMessageAt: new Date(),
      unreadCount: 1,
    },
  });

  await prisma.marketingChatMessage.createMany({
    data: [
      {
        threadId: budiThread.id,
        direction: "INBOUND",
        body: "Halo, apakah ada layanan renovasi kantor kecil?",
        messageType: "text",
        status: "SENT",
        sentAt: new Date(Date.now() - 42 * 60 * 1000),
      },
      {
        threadId: budiThread.id,
        direction: "OUTBOUND",
        body: "Halo Pak Budi, terima kasih sudah menghubungi SANATA. Kami melayani renovasi kantor mulai dari denah hingga pengerjaan selesai.",
        messageType: "text",
        status: "SENT",
        sentAt: new Date(Date.now() - 38 * 60 * 1000),
      },
      {
        threadId: budiThread.id,
        direction: "INBOUND",
        body: "Baik, saya tunggu pricelistnya ya Pak.",
        messageType: "text",
        status: "SENT",
        sentAt: new Date(Date.now() - 4 * 60 * 1000),
      },
    ],
  });

  await prisma.marketingContact.update({
    where: { id: budi.id },
    data: { lastChatAt: new Date(), unreadChatCount: 1 },
  });

  // 2. Kontak dengan pesan gagal terkirim (device tidak terhubung).
  const siti = await prisma.marketingContact.create({
    data: {
      name: "Siti Rahayu",
      phone: `6289876${suffix}`,
      email: `siti.${suffix}@sanatagroup.id`,
      companyName: "PT Rumah Indah",
      tags: ["prospek", "demo-seed"],
      leadScore: 45,
    },
  });

  const sitiThread = await prisma.marketingChatThread.create({
    data: {
      contactId: siti.id,
      channel: "WHATSAPP",
      phone: siti.phone!,
      lastMessagePreview: "Kapan bisa survei lokasi?",
      lastMessageAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    },
  });

  await prisma.marketingChatMessage.createMany({
    data: [
      {
        threadId: sitiThread.id,
        direction: "INBOUND",
        body: "Kapan bisa survei lokasi?",
        messageType: "text",
        status: "SENT",
        sentAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
      },
      {
        threadId: sitiThread.id,
        direction: "OUTBOUND",
        body: "Kami bisa survei hari Kamis jam 10.00 WIB.",
        messageType: "text",
        status: "FAILED",
        errorMessage:
          "Belum ada akun WhatsApp aktif. Hubungkan perangkat lewat menu Broadcast atau Perangkat Tertaut.",
        createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000 + 60000),
      },
    ],
  });

  console.log(`Seed data uji chat: 2 kontak, 2 thread, 5 pesan.`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
