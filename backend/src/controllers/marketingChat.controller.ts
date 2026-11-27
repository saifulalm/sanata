/**
 * Controller modul percakapan WhatsApp Marketing.
 *
 * Semua handler dibungkus `asyncHandler` supaya error yang dilempar
 * service (ApiError) diterjemahkan menjadi status HTTP yang tepat oleh
 * `errorHandler` global — bukan 500 generik.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as marketingChatService from "@/services/marketingChat.service";
import {
  marketingChatMessageQuerySchema,
  marketingChatSendSchema,
  marketingChatThreadQuerySchema,
} from "@/validators/marketingChat.validator";

/**
 * Daftar thread percakapan, diurutkan dari yang terakhir aktif.
 */
export const listThreads = asyncHandler(async (req: Request, res: Response) => {
  const query = marketingChatThreadQuerySchema.parse(req.query);
  const result = await marketingChatService.listThreads(query);
  res.json({ success: true, ...result });
});

/**
 * Riwayat pesan sebuah thread.
 *
 * `markAsRead` otomatis bernilai true supaya lencana pesan belum dibaca
 * hilang ketika admin membuka percakapan.
 */
export const listMessages = asyncHandler(async (req: Request, res: Response) => {
  const query = marketingChatMessageQuerySchema.parse(req.query);
  const result = await marketingChatService.listMessages(req.params.id, {
    limit: query.limit,
    markAsRead: query.markAsRead ?? true,
  });
  res.json({ success: true, data: result.data, thread: result.thread });
});

/**
 * Kirim pesan dari admin ke kontak lewat perangkat WhatsApp tertaut.
 */
export const sendMessage = asyncHandler(async (req: Request, res: Response) => {
  const input = marketingChatSendSchema.parse(req.body);
  const result = await marketingChatService.sendMessage(req.params.id, input.body);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "MarketingChatMessage",
    entityId: result.id,
    meta: { threadId: req.params.id, status: result.status },
  });

  res.status(201).json({ success: true, data: result });
});

/**
 * Arsipkan (hapus dari daftar panel) sebuah percakapan.
 *
 * Penghapusan bersifat soft delete — riwayat tetap tersimpan di database,
 * tapi thread langsung hilang dari daftar panel dan lencana sidebar.
 */
export const archiveThread = asyncHandler(async (req: Request, res: Response) => {
  const result = await marketingChatService.archiveThread(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "MarketingChatThread",
    entityId: result.threadId,
    meta: { contactName: result.contactName },
  });

  res.json({ success: true, data: result });
});

/**
 * Tandai semua percakapan sudah dibaca.
 */
export const markAllRead = asyncHandler(async (_req: Request, res: Response) => {
  const count = await marketingChatService.markAllThreadsRead();
  res.json({ success: true, data: { count } });
});

/**
 * Ringkasan chat untuk badge di sidebar admin.
 */
export const getSummary = asyncHandler(async (_req: Request, res: Response) => {
  const summary = await marketingChatService.getChatSummary();
  res.json({ success: true, data: summary });
});
