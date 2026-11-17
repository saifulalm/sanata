/**
 * Rekonsiliasi identitas percakapan marketing.
 *
 * MASALAH
 * -------
 * Thread hasil backfill lama dibuat saat resolusi LID ke nomor masih gagal,
 * sehingga kontak dan thread-nya tidak punya nomor. Saat pemetaan berhasil
 * belakangan, thread itu TETAP tanpa nomor — admin melihat percakapan yang
 * identitasnya tidak jelas, dan satu orang bisa punya dua kontak ("Saiful"
 * dengan nomor, "Saiful" tanpa nomor).
 *
 * CARA KERJA
 * ---------
 * Untuk setiap thread yang `waChatId`-nya berakhiran `@lid`:
 * 1. Resolusi LID -> nomor lewat gateway (k.red. `waIdentity.service`).
 * 2. Bila nomor ditemukan:
 *    a. Cari kontak lain yang sudah memakai nomor tersebut.
 *    b. Bila ada, pindahkan thread ke kontak itu (thread lama dicabut).
 *    c. Bila tidak ada, isi nomor pada kontak & thread yang sekarang.
 * 3. Hapus kontak tanpa nomor yang tidak lagi punya thread (kembar).
 *
 * Skrip ini idempoten — dijalankan berkali-kali menghasilkan state yang sama.
 *
 * Jalankan: `npx tsx scripts/reconcile-marketing-chat-identity.ts [--dry-run]`
 */

import { prisma } from "../src/lib/prisma";
import { logger } from "../src/lib/logger";

const DRY_RUN = process.argv.includes("--dry-run");

async function main() {
  const { resolveLidToPhone } = await import("@/services/waIdentity.service");

  const threads = await prisma.marketingChatThread.findMany({
    where: { waChatId: { endsWith: "@lid" } },
    include: { contact: { select: { id: true, name: true, phone: true } } },
    orderBy: { createdAt: "asc" },
  });

  console.log(
    `Thread dengan identitas LID: ${threads.length}${
      DRY_RUN ? " (dry-run, tidak ada perubahan)" : ""
    }`
  );

  let moved = 0;
  let filled = 0;
  let cleaned = 0;
  let kept = 0;
  let unresolved = 0;

  for (const thread of threads) {
    const waChatId = thread.waChatId;
    if (!waChatId) continue;

    // Resolusi LID butuh id session OpenWA. Ambil session yang aktif.
    const connections = await prisma.broadcastChannelConnection.findMany({
      where: { channel: "WHATSAPP", isEnabled: true },
      select: { accountKey: true },
    });

    let phone: string | null = null;
    for (const connection of connections) {
      const { listOpenwaSessions } = await import("@/gateway/openwaClient");
      const sessions = await listOpenwaSessions().catch(() => []);
      const session = sessions.find((s) => s.name === connection.accountKey);
      if (!session) continue;

      phone = await resolveLidToPhone(session.id, waChatId);
      if (phone) break;
    }

    if (!phone) {
      unresolved += 1;
      console.log(
        `  - ${waChatId}: nomor belum bisa dipetakan (kontak "${thread.contact.name}")`
      );
      continue;
    }

    // Kontak thread sendiri sudah punya nomor yang sama -> konsisten.
    // Dicek SEBELUM pencarian "owner" supaya thread nyata tidak pernah
    // dipindahkan ke kontak lain yang kebetulan memakai nomor sama.
    if (thread.contact.phone === phone) {
      // Sudah konsisten, tidak ada yang perlu diubah.
      continue;
    }

    // Cari kontak lain yang memakai nomor ini. Bila ada beberapa (mis. satu
    // kontak uji dan satu kontak nyata), pilih yang sudah punya thread —
    // kontak tanpa thread hanyalah sisa duplikat.
    const owners = await prisma.marketingContact.findMany({
      where: { phone },
      select: {
        id: true,
        name: true,
        phone: true,
        tags: true,
        createdAt: true,
        _count: { select: { chatThreads: true } },
      },
    });
    // Urutkan manual: kontak yang sudah punya thread lebih dulu, lalu kontak
    // inbound nyata (bertag `whatsapp-inbound`), lalu yang paling lama.
    // Prisma tidak bisa mengurutkan berdasarkan jumlah relasi.
    owners.sort((a, b) => {
      if (b._count.chatThreads !== a._count.chatThreads) {
        return b._count.chatThreads - a._count.chatThreads;
      }
      const aInbound = (a.tags as string[]).includes("whatsapp-inbound") ? 1 : 0;
      const bInbound = (b.tags as string[]).includes("whatsapp-inbound") ? 1 : 0;
      if (aInbound !== bInbound) return bInbound - aInbound;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });
    const owner = owners.find((candidate) => candidate.id !== thread.contactId);

    if (owner && owner.id !== thread.contactId) {
      // Dua kontak untuk satu orang — gabungkan ke kontak yang punya nomor.
      console.log(
        `  ~thread ${thread.id} dipindahkan dari kontak "${thread.contact.name}" ke "${owner.name}" (${phone})`
      );
      if (!DRY_RUN) {
        // Hanya thread ini yang dipindah — thread lain milik kontak lama
        // tetap di sana supaya constraint (contactId, channel) tidak bentrok.
        await prisma.marketingChatThread.update({
          where: { id: thread.id },
          data: { contactId: owner.id, phone },
        });
        // Hapus thread lama bila menyisanya kontak kembar.
        //
        // PENTING: kontak kembar TIDAK boleh dihapus sembarangan. Selain
        // thread, kontak bisa masih dipakai data lain — `inquiryId`
        // (lead dari formulir situs) dan `CampaignRecipient` (penerima
        // kampanye, yang cascade-delete kalau kontak dihapus). Menghapus
        // kontak berarti menghapus riwayat pengiriman & statistik kampanye.
        //
        // Kalau masih ada referensi lain, kontak TIDAK dihapus — nomornya
        // dilepas saja dan ditandai `duplicate` supaya admin bisa
        // menggabungkannya sendiri.
        const orphan = await prisma.marketingContact.findUnique({
          where: { id: thread.contactId },
          select: {
            id: true,
            name: true,
            phone: true,
            tags: true,
            inquiryId: true,
            _count: {
              select: { chatThreads: true, campaignRecipients: true },
            },
          },
        });
        const stillReferenced =
          orphan &&
          (orphan.inquiryId !== null || orphan._count.campaignRecipients > 0);

        if (orphan && orphan._count.chatThreads === 0 && !stillReferenced) {
          await prisma.marketingContact.delete({ where: { id: orphan.id } });
          cleaned += 1;
          console.log(`  -kontak kembar "${orphan.name}" dihapus`);
        } else if (orphan && stillReferenced) {
          // Lepas nomornya supaya tidak bentrok dengan kontak pemilik baru,
          // tapi kontaknya sendiri jangan dihapus.
          await prisma.marketingContact.update({
            where: { id: orphan.id },
            data: {
              phone: null,
              tags: Array.from(
                new Set([
                  ...(Array.isArray(orphan.tags) ? (orphan.tags as string[]) : []),
                  "duplicate",
                ])
              ),
            },
          });
          kept += 1;
          console.log(
            `  !kontak kembar "${orphan.name}" dipakai data lain (inquiry/kampanye) — nomor dilepas, kontak dipertahankan`
          );
        }
      }
      moved += 1;
      continue;
    }

    // Kontak thread sendiri belum punya nomor — isi sekarang.
    console.log(
      `  +kontak "${thread.contact.name}" diisi nomor ${phone}`
    );
    if (!DRY_RUN) {
      await prisma.marketingContact.update({
        where: { id: thread.contactId },
        data: { phone },
      });
      await prisma.marketingChatThread.update({
        where: { id: thread.id },
        data: { phone },
      });
    }
    filled += 1;
  }

  console.log(
    `\nSelesai: ${filled} diisi, ${moved} digabung, ${cleaned} kontak kembar dihapus, ${kept} kontak kembar dipertahankan (dipakai data lain), ${unresolved} belum terpetakan.`
  );

  await prisma.$disconnect();
}

main().catch((error) => {
  logger.error("[reconcile] Gagal menjalankan rekonsiliasi:", error);
  process.exit(1);
});
