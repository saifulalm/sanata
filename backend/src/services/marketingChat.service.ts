/**
 * Layanan percakapan WhatsApp untuk modul Marketing.
 *
 * Modul Marketing dulunya hanya bisa mengirim pesan satu arah (kampanye).
 * Modul ini menambah jalur percakapan 2 arah: admin membalas pesan yang masuk
 * dari kontak, dan kontak melihat balasannya di WhatsApp sungguhan.
 *
 * Alur pesan masuk:
 * 1. Gateway OpenWA mengirim event `message.received` lewat webhook.
 * 2. `openwaWebhook.service.ts` meneruskan ke `recordInboundMessage()`.
 * 3. Fungsi ini mencocokkan nomor pengirim dengan `MarketingContact`.
 * 4. Thread dibuat bila belum ada, pesan disimpan, lalu event dikirim ke
 *    room Socket.IO `marketing-chat` supaya panel admin langsung menyala.
 *
 * Alur pesan keluar:
 * 1. Admin mengetik pesan di panel → `POST /admin/marketing/chat/:threadId/messages`.
 * 2. Pesan dicatat dulu dengan status PENDING (supaya admin langsung melihat
 *    pesannya walau gateway lambat), lalu dikirim lewat gateway OpenWA.
 * 3. Status pesan diperbarui jadi SENT (atau FAILED beserta alasannya).
 */

import { BroadcastChannel, MarketingCampaignType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { ApiError } from "@/utils/ApiError";
import {
  listEligibleConnections,
  sendThroughConnection,
} from "@/services/broadcast.service";
import { getIO } from "@/lib/socket";
import {
  resolveSender,
  toWhatsAppChatId,
} from "@/services/waIdentity.service";
import {
  MARKETING_CHAT_MESSAGE_EVENT,
  MARKETING_CHAT_READ_ALL_EVENT,
  MARKETING_CHAT_ROOM,
  MARKETING_CHAT_THREAD_ARCHIVED_EVENT,
} from "@/services/marketingChat/constants";

/** Arah pesan: dari kontak (INBOUND) atau dari admin (OUTBOUND). */
export type ChatDirection = "INBOUND" | "OUTBOUND";

/** Status pesan: menunggu kirim, terkirim, atau gagal. */
export type ChatMessageStatus = "PENDING" | "SENT" | "FAILED";

/**
 * Normalisasi nomor telepon ke format internasional tanpa "+".
 *
 * Sama dengan normalisasi yang dipakai modul pengiriman pesan: "0812-3456-7890"
 * menjadi "6281234567890". Tanpa ini gateway OpenWA tidak mengenali nomor
 * lokal sehingga pesan gagal terkirim.
 */
export function normalizeChatPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return `62${digits}`;
  return digits;
}

/**
 * Cocokkan nomor pengirim dengan kontak marketing.
 *
 * Pencocokan dilakukan dengan membandingkan digit terakhir (10 digit) karena
 * format nomor bisa berbeda-beda: "628123…" vs "+62 812-3…" vs "0812…".
 * Nomor paling panjang yang ada di database dipakai sebagai acuan, lalu
 * diperiksa dari nomor paling panjang ke terpendek.
 */
async function findContactByPhone(
  phone: string
): Promise<{ id: string; name: string; phone: string | null } | null> {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;

  // Ambil kandidat yang digit terakhirnya cocok. Lebar 10 digit cukup untuk
  // membedakan nomor Indonesia dan tetap aman untuk pencarian.
  const candidates = await prisma.marketingContact.findMany({
    where: { phone: { contains: digits.slice(-10) } },
    select: { id: true, name: true, phone: true },
    take: 50,
  });

  for (const contact of candidates) {
    const contactDigits = (contact.phone ?? "").replace(/\D/g, "");
    if (!contactDigits) continue;
    if (
      contactDigits.endsWith(digits.slice(-10)) ||
      digits.endsWith(contactDigits.slice(-10))
    ) {
      return contact;
    }
  }

  return null;
}

/**
 * Cari kontak berdasarkan chat JID yang sudah pernah dipakai.
 *
 * Thread yang tersimpan punya `waChatId` — alamat chat WhatsApp yang
 * sebenarnya. Ini adalah cara paling akurat untuk menemukan thread lama
 * dari pesan inbound, karena chat JID tidak pernah berubah untuk satu
 * percakapan.
 */
async function findThreadByChatId(
  waChatId: string
): Promise<{ id: string; contactId: string } | null> {
  const thread = await prisma.marketingChatThread.findFirst({
    where: { waChatId },
    select: { id: true, contactId: true },
  });
  return thread;
}

/**
 * Buat kontak baru untuk pengirim yang belum dikenal.
 *
 * Aturan modul ini (lihat dokumentasi `sanata-project-ops`):
 * pesan dari nomor yang tidak pernah terdaftar TETAP harus terlihat sebagai
 * percakapan baru. Tanpa ini, prospek baru yang messaging pertama kali
 * akan hilang tanpa jejak dan admin tidak pernah tahu ada calon pelanggan.
 *
 * Kontak yang dibuat ditandai dengan tag `whatsapp-inbound` supaya mudah
 * dibedakan dari kontak yang diimpor manual.
 */
async function createInboundContact(params: {
  name: string;
  phone: string | null;
}): Promise<{ id: string; name: string; phone: string | null }> {
  const contact = await prisma.marketingContact.create({
    data: {
      name: params.name,
      phone: params.phone,
      tags: ["whatsapp-inbound"],
      source: "WhatsApp",
      status: "ACTIVE",
    },
    select: { id: true, name: true, phone: true },
  });

  logger.info(
    `[marketing-chat] Kontak baru dibuat dari pesan WhatsApp: "${params.name}" (${
      params.phone ?? "nomor tidak diketahui"
    })`
  );

  return contact;
}

/**
 * Cari atau buat thread percakapan untuk sebuah kontak.
 *
 * Thread bersifat unik per (kontak, kanal) sehingga satu kontak hanya punya
 * satu percakapan WhatsApp — tidak ada thread kembar yang membuat riwayat
 * terpecah.
 *
 * `waChatId` disimpan apa adanya: itu alamat chat WhatsApp yang sebenarnya
 * dan menjadi target saat admin membalas.
 */
async function ensureThread(
  contactId: string,
  phone: string | null,
  waChatId: string | null,
  channel: MarketingCampaignType = MarketingCampaignType.WHATSAPP
): Promise<{ id: string }> {
  const existing = await prisma.marketingChatThread.findUnique({
    where: { contactId_channel: { contactId, channel } },
    select: { id: true },
  });

  if (existing) {
    // Isi `waChatId` bila belum ada — thread lama dibuat sebelum kolom ini
    // ada, dan tanpa chat JID balasan admin tidak bisa sampai ke percakapan
    // yang benar.
    if (waChatId) {
      await prisma.marketingChatThread.updateMany({
        where: { id: existing.id, waChatId: null },
        data: { waChatId },
      });
    }

    // Isi `phone` bila belum ada. Thread hasil backfill lama dibuat saat
    // resolusi LID masih gagal, sehingga nomornya kosong walau sekarang
    // pemetaannya berhasil.
    if (phone) {
      await prisma.marketingChatThread.updateMany({
        where: { id: existing.id, phone: null },
        data: { phone },
      });
    }

    // Thread yang sebelumnya diarsipkan HIDUP KEMBALI kalau kontak
    // menghubungi lagi. Menarpanya permanen akan membuat prospek yang
    // kembali menghubungi kehilangan riwayat percakapan.
    await prisma.marketingChatThread.updateMany({
      where: { id: existing.id, archivedAt: { not: null } },
      data: { archivedAt: null },
    });

    return existing;
  }

  // Rilisan bisa terjadi bila dua pesan masuk bersamaan dari kontak yang
  // sama. Constraint UNIQUE jadi penjaga terakhir — kalau create gagal karena
  // duplikat, ambil thread yang sudah dibuat.
  try {
    const created = await prisma.marketingChatThread.create({
      data: { contactId, channel, phone, waChatId },
      select: { id: true },
    });
    return created;
  } catch (error) {
    const isDuplicate =
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002";

    if (!isDuplicate) throw error;

    const retry = await prisma.marketingChatThread.findUnique({
      where: { contactId_channel: { contactId, channel } },
      select: { id: true },
    });
    if (!retry) throw error;
    return retry;
  }
}

/** Emit event realtime ke panel admin. Kegagalan tidak boleh menggagalkan aksi. */
function emitChatEvent(event: string, payload: Record<string, unknown>): void {
  try {
    const io = getIO();
    if (!io) return;
    io.to(MARKETING_CHAT_ROOM).emit(event, payload);
  } catch (error) {
    logger.warn("[marketing-chat] Gagal mengirim event realtime:", error);
  }
}
/**
 * Catat pesan masuk dari WhatsApp.
 *
 * Alur (diperbaiki untuk mendukung identitas LID):
 * 1. Identitas pengirim di-resolve lebih dulu — chat JID selalu ada,
 *    nomor telepon hanya bila gateway bisa memetakannya.
 * 2. Kontak dicari lewat chat JID thread yang ada, lalu lewat nomor.
 * 3. Kalau tidak ada, kontak BARU dibuat — pesan dari nomor yang belum
 *    terdaftar tetap harus terlihat sebagai percakapan baru.
 * 4. Pesan disimpan, thread diperbarui, event realtime dipancarkan.
 *
 * @param params Identitas pengirim, isi pesan, dan identitas gateway.
 * @returns Thread yang terpengaruh, atau null bila pesan tidak bisa
 *   diproses (mis. pesan grup).
 */
export async function recordInboundMessage(params: {
  phone: string | null;
  body: string;
  senderName?: string | null;
  messageType?: string | null;
  externalId?: string | null;
  /** Id session OpenWA — dipakai untuk resolusi LID -> nomor. */
  sessionId?: string | null;
  /** Chat JID pengirim (mis. `230528410251287@lid`). */
  chatId?: string | null;
}): Promise<{
  threadId: string | null;
  contactId: string | null;
  phone: string | null;
}> {
  const sessionId = params.sessionId ?? null;

  // Selesaikan identitas pengirim. LID dipetakan ke nomor lewat gateway
  // bila memungkinkan; kalau tidak, chat JID tetap dipakai sebagai alamat
  // percakapan sehingga pesan tidak pernah hilang.
  const resolved = await resolveSender(sessionId, params.chatId ?? params.phone);

  if (!resolved) {
    logger.info(
      "[marketing-chat] Pesan masuk diabaikan — identitas pengirim tidak bisa diselesaikan."
    );
    return { threadId: null, contactId: null, phone: null };
  }

  const waChatId = resolved.chatId;
  const phone = resolved.phone;

  // 1. Cocokkan lewat thread yang sudah ada (paling akurat).
  const existingThread = await findThreadByChatId(waChatId);

  let contact: { id: string; name: string; phone: string | null } | null = null;
  let threadId: string | null = existingThread?.id ?? null;

  if (existingThread) {
    const threadContact = await prisma.marketingContact.findUnique({
      where: { id: existingThread.contactId },
      select: { id: true, name: true, phone: true },
    });
    contact = threadContact;

    // Rekonsiliasi identitas: nomor telephony yang berhasil dipetakan
    // gateway harus tersimpan pada kontak dan thread. Tanpa ini, thread
    // hasil backfill tetap tampil tanpa nomor padahal pemetaannya sudah
    // tersedia.
    //
    // Nomor kontak yang SUDAH ada tidak pernah ditimpa — kalau berbeda,
    // itu konflik data yang harus terlihat di log, bukan diganti diam-diam.
    if (contact && phone && !contact.phone) {
      contact = { ...contact, phone };
      await prisma.marketingContact.update({
        where: { id: contact.id },
        data: { phone },
      });
      logger.info(
        `[marketing-chat] Nomor ${phone} diisi ke kontak "${contact.name}" dari resolusi LID.`
      );
    } else if (contact && phone && contact.phone !== phone) {
      logger.warn(
        `[marketing-chat] Konflik nomor pada kontak "${contact.name}": tersimpan ${contact.phone}, resolusi LID menghasilkan ${phone}. Nilai tersimpan dipertahankan.`
      );
    }
  }

  // 2. Kalau belum ada thread, cocokkan lewat nomor telepon.
  if (!contact && phone) {
    contact = await findContactByPhone(phone);
  }

  // 3. Pengirim belum dikenal -> pakai kontak dengan nomor persis sama
  //    bila ada, kalau tidak baru buat kontak baru. Ini mencegah kontak
  //    kembar saat identitas LID baru berhasil dipetakan belakangan.
  if (!contact && phone) {
    const exact = await prisma.marketingContact.findFirst({
      where: { phone },
      select: { id: true, name: true, phone: true },
    });
    if (exact) {
      contact = exact;
    }
  }

  if (!contact) {
    const displayName = (params.senderName ?? "").trim() || phone || "Pengguna WhatsApp";
    contact = await createInboundContact({
      name: displayName,
      phone,
    });
  }

  const thread = await ensureThread(contact.id, phone, waChatId);

  // 4. Simpan pesan. Id native dari gateway dipakai sebagai kunci
  //    idempotensi tingkat database supaya pesan yang sama tidak pernah
  //    masuk dua kali walau webhook dikirim ulang dengan kunci berbeda.
  let message;
  try {
    message = await prisma.marketingChatMessage.create({
      data: {
        threadId: thread.id,
        direction: "INBOUND",
        body: params.body,
        messageType: params.messageType ?? "text",
        status: "SENT",
        externalId: params.externalId ?? null,
        waMessageId: params.externalId ?? null,
        sentAt: new Date(),
      },
    });
  } catch (error) {
    // P2002 pada `waMessageId` = pesan ini sudah pernah masuk.
    const isDuplicate =
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "P2002";

    if (!isDuplicate) throw error;

    logger.info(
      `[marketing-chat] Pesan masuk duplikat diabaikan (id ${params.externalId ?? "-"}).`
    );
    return { threadId: thread.id, contactId: contact.id, phone: contact.phone };
  }

  // Perbarui ringkasan thread + penanda aktivitas pada kontak.
  const preview = params.body.slice(0, 140);
  await prisma.$transaction([
    prisma.marketingChatThread.update({
      where: { id: thread.id },
      data: {
        lastMessagePreview: preview,
        lastMessageAt: message.createdAt,
        unreadCount: { increment: 1 },
      },
    }),
    prisma.marketingContact.update({
      where: { id: contact.id },
      data: {
        lastChatAt: message.createdAt,
        unreadChatCount: { increment: 1 },
      },
    }),
  ]);

  emitChatEvent(MARKETING_CHAT_MESSAGE_EVENT, {
    threadId: thread.id,
    contactId: contact.id,
    contactName: contact.name,
    messageId: message.id,
    direction: "INBOUND",
    body: params.body,
    status: "SENT",
    createdAt: message.createdAt.toISOString(),
    preview,
  });

  return { threadId: thread.id, contactId: contact.id, phone: contact.phone };
}

/**
 * Daftar thread percakapan, diurutkan dari yang terakhir aktif.
 *
 * @param params Paginasi dan pencarian nama kontak.
 */
export async function listThreads(params?: {
  page?: number;
  limit?: number;
  search?: string;
  unreadOnly?: boolean;
}) {
  const page = params?.page ?? 1;
  const limit = Math.min(params?.limit ?? 30, 100);
  const skip = (page - 1) * limit;

  const where = {
    // Thread yang sudah diarsipkan (dihapus admin) disembunyikan dari
    // daftar panel. Barisnya tetap ada di database supaya bisa dipulihkan.
    archivedAt: null,
    ...(params?.unreadOnly ? { unreadCount: { gt: 0 } } : {}),
    ...(params?.search
      ? {
          contact: {
            name: { contains: params.search, mode: "insensitive" as const },
          },
        }
      : {}),
  };

  const [threads, total] = await Promise.all([
    prisma.marketingChatThread.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
      include: {
        contact: {
          select: { id: true, name: true, email: true, phone: true, companyName: true },
        },
      },
    }),
    prisma.marketingChatThread.count({ where }),
  ]);

  return {
    data: threads.map((thread) => ({
      id: thread.id,
      contactId: thread.contactId,
      contactName: thread.contact.name,
      contactCompany: thread.contact.companyName ?? null,
      contactEmail: thread.contact.email ?? null,
      channel: thread.channel,
      phone: thread.phone,
      waChatId: thread.waChatId,
      lastMessagePreview: thread.lastMessagePreview,
      lastMessageAt: thread.lastMessageAt?.toISOString() ?? null,
      unreadCount: thread.unreadCount,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Ambil riwayat pesan sebuah thread.
 *
 * `markAsRead` dipakai saat admin membuka thread supaya lencana pesan belum
 * dibaca hilang.
 */
export async function listMessages(
  threadId: string,
  options?: { limit?: number; markAsRead?: boolean }
) {
  const thread = await prisma.marketingChatThread.findUnique({
    where: { id: threadId },
    include: {
      contact: {
        select: { id: true, name: true, email: true, phone: true, companyName: true },
      },
    },
  });
  if (!thread) throw ApiError.notFound("Percakapan tidak ditemukan.");

  // Thread yang sudah diarsipkan (dihapus admin) tidak bisa dibuka lagi
  // dari panel — riwayatnya disembunyikan supaya tidak muncul di layar.
  if (thread.archivedAt) {
    throw ApiError.notFound("Percakapan ini sudah diarsipkan.");
  }

  const limit = Math.min(options?.limit ?? 100, 300);
  const messages = await prisma.marketingChatMessage.findMany({
    where: { threadId },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  if (options?.markAsRead && thread.unreadCount > 0) {
    await prisma.$transaction([
      prisma.marketingChatThread.update({
        where: { id: threadId },
        data: { unreadCount: 0 },
      }),
      prisma.marketingContact.update({
        where: { id: thread.contactId },
        data: { unreadChatCount: 0 },
      }),
    ]);
  }

  return {
    thread: {
      id: thread.id,
      contactId: thread.contactId,
      contactName: thread.contact.name,
      contactCompany: thread.contact.companyName ?? null,
      contactEmail: thread.contact.email ?? null,
      channel: thread.channel,
      phone: thread.phone,
      waChatId: thread.waChatId,
    },
    data: messages.map((message) => ({
      id: message.id,
      direction: message.direction as ChatDirection,
      body: message.body,
      messageType: message.messageType,
      status: message.status as ChatMessageStatus,
      externalId: message.externalId,
      errorMessage: message.errorMessage,
      sentAt: message.sentAt?.toISOString() ?? null,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

/**
 * Kirim pesan dari admin ke kontak lewat perangkat WhatsApp yang tertaut.
 *
 * Pesan dicatat lebih dulu dengan status PENDING supaya admin langsung
 * melihat pesannya di panel. Baru setelah itu dikirim ke gateway OpenWA.
 * Bila gateway gagal, status pesan jadi FAILED beserta alasannya dan pesannya
 * tetap tersimpan supaya admin bisa menyalin ulang.
 */
export async function sendMessage(threadId: string, body: string) {
  const text = body.trim();
  if (!text) throw ApiError.badRequest("Isi pesan tidak boleh kosong.");

  const thread = await prisma.marketingChatThread.findUnique({
    where: { id: threadId },
    include: { contact: { select: { id: true, name: true } } },
  });
  if (!thread) throw ApiError.notFound("Percakapan tidak ditemukan.");

  // Balasan ke percakapan yang sudah diarsipkan tidak dikirim — admin
  // sengaja menutupnya, jadi pesan baru harus lewat kontak yang kembali
  // menghubungi lewat WhatsApp.
  if (thread.archivedAt) {
    throw ApiError.badRequest(
      "Percakapan ini sudah diarsipkan dan tidak bisa dibalas."
    );
  }

  // Target kirim adalah chat JID asli (`@lid` / `@c.us`), bukan nomor
  // telepon. Nomor bisa tidak diketahui (LID) atau sudah berubah, sedangkan
  // chat JID selalu menunjuk percakapan yang benar.
  const target = toWhatsAppChatId({
    waChatId: thread.waChatId,
    phone: thread.phone,
  });

  if (!target) {
    throw ApiError.serviceUnavailable(
      "Alamat tujuan percakapan ini belum diketahui. Hubungi prospects lewat WhatsApp lagi supaya alamat chat tercatat."
    );
  }

  const message = await prisma.marketingChatMessage.create({
    data: {
      threadId,
      direction: "OUTBOUND",
      body: text,
      messageType: "text",
      status: "PENDING",
    },
  });

  try {
    const externalId = await deliverWhatsApp(target, text);

    await prisma.marketingChatMessage.update({
      where: { id: message.id },
      data: { status: "SENT", externalId, sentAt: new Date() },
    });

    await prisma.marketingChatThread.update({
      where: { id: threadId },
      data: {
        lastMessagePreview: text.slice(0, 140),
        lastMessageAt: new Date(),
      },
    });

    const updated = await prisma.marketingChatMessage.findUnique({
      where: { id: message.id },
    });

    emitChatEvent(MARKETING_CHAT_MESSAGE_EVENT, {
      threadId,
      contactId: thread.contactId,
      contactName: thread.contact.name,
      messageId: message.id,
      direction: "OUTBOUND",
      body: text,
      status: "SENT",
      createdAt: message.createdAt.toISOString(),
      preview: text.slice(0, 140),
    });

    return {
      id: message.id,
      status: "SENT" as const,
      externalId,
      createdAt: message.createdAt.toISOString(),
    };
  } catch (error) {
    const messageError =
      error instanceof Error ? error.message : "Gagal mengirim pesan WhatsApp.";

    await prisma.marketingChatMessage.update({
      where: { id: message.id },
      data: { status: "FAILED", errorMessage: messageError },
    });

    // Pesan gagal tetap dipancarkan supaya admin tahu ada yang gagal
    // terkirim — bukan hilang tanpa jejak.
    emitChatEvent(MARKETING_CHAT_MESSAGE_EVENT, {
      threadId,
      contactId: thread.contactId,
      contactName: thread.contact.name,
      messageId: message.id,
      direction: "OUTBOUND",
      body: text,
      status: "FAILED",
      errorMessage: messageError,
      createdAt: message.createdAt.toISOString(),
    });

    logger.error("[marketing-chat] Gagal mengirim pesan:", error);
    throw ApiError.serviceUnavailable(messageError);
  }
}

/**
 * Kirim teks ke nomor tujuan memakai koneksi WhatsApp OpenWA yang aktif.
 *
 * Dipakai bersama modul Broadcast supaya tidak ada dua sistem pengiriman
 * yang terpisah: pool koneksi, rate limit, dan fallback akun sama-sama
 * berlaku.
 */
async function deliverWhatsApp(phone: string, text: string): Promise<string> {
  const connections = await listEligibleConnections(BroadcastChannel.WHATSAPP);
  if (connections.length === 0) {
    throw new Error(
      "Belum ada akun WhatsApp aktif. Hubungkan perangkat lewat menu Broadcast atau Perangkat Tertaut."
    );
  }

  let lastError: Error | null = null;

  for (const connection of connections) {
    try {
      const externalId = await sendViaConnection(connection, phone, text);
      return externalId;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      logger.warn(
        `[marketing-chat] Akun ${connection.accountKey} gagal mengirim: ${lastError.message}`
      );
    }
  }

  throw lastError ?? new Error("Gagal mengirim pesan WhatsApp.");
}

/**
 * Kirim pesan lewat satu koneksi.
 *
 * Modul Broadcast mengekspor `sendThroughConnection` yang expecting bentuk
 * kampanye. Pesan chat disusun sebagai kampanye mini supaya seluruh
 * penanganan kanal (gambar, rate limit, provider) ikut terpakai.
 */
async function sendViaConnection(
  connection: Awaited<ReturnType<typeof listEligibleConnections>>[number],
  phone: string,
  text: string
): Promise<string> {
  return sendThroughConnection(connection, phone, {
    title: "Chat WhatsApp",
    subject: null,
    message: text,
    mediaUrl: null,
  });
}

/**
 * Arsipkan (hapus dari daftar) sebuah percakapan.
 *
 * Penghapusan bersifat soft delete: baris thread dan riwayat pesannya tetap
 * ada di database supaya admin bisa menelusuri kembali, tapi thread langsung
 * hilang dari daftar panel, ringkasan chat, dan lencana sidebar.
 *
 * Event realtime dipancarkan supaya panel admin lain yang sedang terbuka
 * ikut membuat thread tersebut hilang tanpa perlu refresh halaman.
 *
 * @param threadId Id thread yang akan diarsipkan.
 * @returns Id thread, id kontak, dan nama kontak untuk payload event.
 */
export async function archiveThread(threadId: string): Promise<{
  threadId: string;
  contactId: string;
  contactName: string;
}> {
  const thread = await prisma.marketingChatThread.findUnique({
    where: { id: threadId },
    include: { contact: { select: { id: true, name: true } } },
  });
  if (!thread) throw ApiError.notFound("Percakapan tidak ditemukan.");

  // Arsipkan + nolkan lencana unread supaya thread tidak muncul lagi
  // di lencana sidebar dan ringkasan chat.
  await prisma.$transaction([
    prisma.marketingChatThread.update({
      where: { id: threadId },
      data: { archivedAt: new Date(), unreadCount: 0 },
    }),
    prisma.marketingContact.update({
      where: { id: thread.contactId },
      data: { unreadChatCount: 0 },
    }),
  ]);

  emitChatEvent(MARKETING_CHAT_THREAD_ARCHIVED_EVENT, {
    threadId,
    contactId: thread.contactId,
    contactName: thread.contact.name,
    archivedAt: new Date().toISOString(),
  });

  logger.info(
    `[marketing-chat] Percakapan "${thread.contact.name}" diarsipkan oleh admin.`
  );

  return {
    threadId,
    contactId: thread.contactId,
    contactName: thread.contact.name,
  };
}

/**
 * Pulihkan percakapan yang sebelumnya diarsipkan.
 *
 * Dipakai ketika kontak mengirim pesan lagi ke percakapan yang sudah
 * diarsipkan — percakapan yang hidup kembali lebih masuk akal daripada
 * pesan baru hilang tanpa jejak.
 */
export async function restoreArchivedThread(threadId: string): Promise<void> {
  await prisma.marketingChatThread.update({
    where: { id: threadId },
    data: { archivedAt: null },
  });
}

/**
 * Tandai semua percakapan sudah dibaca.
 *
 * Dipakai dari panel admin saat admin membuka daftar thread.
 */
export async function markAllThreadsRead(): Promise<number> {
  const threads = await prisma.marketingChatThread.findMany({
    where: { unreadCount: { gt: 0 }, archivedAt: null },
    select: { id: true, contactId: true },
  });

  if (threads.length === 0) return 0;

  const contactIds = [...new Set(threads.map((thread) => thread.contactId))];

  await prisma.$transaction([
    prisma.marketingChatThread.updateMany({
      where: { unreadCount: { gt: 0 }, archivedAt: null },
      data: { unreadCount: 0 },
    }),
    prisma.marketingContact.updateMany({
      where: { id: { in: contactIds } },
      data: { unreadChatCount: 0 },
    }),
  ]);

  emitChatEvent(MARKETING_CHAT_READ_ALL_EVENT, { count: threads.length });
  return threads.length;
}

/**
 * Ringkasan chat untuk badge di sidebar admin.
 *
 * `totalUnread` = jumlah thread dengan pesan belum dibaca.
 * `recentThreads` = 5 thread terakhir untuk pratinjau di lonceng notifikasi.
 */
export async function getChatSummary() {
  const [threads, totalUnread] = await Promise.all([
    prisma.marketingChatThread.findMany({
      // Thread terarsipkan tidak dihitung — lencana sidebar dan pratinjau
      // notifikasi hanya boleh menampilkan percakapan yang aktif.
      where: { archivedAt: null },
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
      take: 5,
      include: { contact: { select: { name: true } } },
    }),
    prisma.marketingChatThread.count({
      where: { unreadCount: { gt: 0 }, archivedAt: null },
    }),
  ]);

  return {
    totalUnread,
    totalThreads: await prisma.marketingChatThread.count({
      where: { archivedAt: null },
    }),
    recentThreads: threads.map((thread) => ({
      id: thread.id,
      contactName: thread.contact.name,
      preview: thread.lastMessagePreview,
      lastMessageAt: thread.lastMessageAt?.toISOString() ?? null,
      unreadCount: thread.unreadCount,
    })),
  };
}
