import { describe, expect, test } from "vitest";
import {
  createOptimisticMessageId,
  dedupeMessages,
  hasMessage,
  replaceOptimisticMessage,
} from "./marketingChatMessages";
import type { MarketingChatMessage } from "@/lib/marketingChatResources";

/**
 * Regresi: "Encountered two children with the same key".
 *
 * Panel memakai `message.id` sebagai `key` React. Satu pesan bisa masuk
 * ke daftar dari dua jalur (respons REST kirim pesan + event realtime
 * Socket.IO). Kalau keduanya menulis `id` database yang sama ke state,
 * React melaporkannya sebagai error dan salah satu gelembung bisa hilang.
 */

function pesan(partial: Partial<MarketingChatMessage> = {}): MarketingChatMessage {
  return {
    id: "msg-1",
    direction: "OUTBOUND",
    body: "test",
    messageType: "text",
    status: "SENT",
    externalId: null,
    errorMessage: null,
    sentAt: "2026-11-20T06:12:49.399Z",
    createdAt: "2026-11-20T06:12:48.094Z",
    ...partial,
  };
}

describe("pengelolaan daftar pesan panel chat", () => {
  test("id pesan optimistis selalu unik walau dikirim pada milidetik sama", () => {
    const ids = new Set(
      Array.from({ length: 50 }, () => createOptimisticMessageId())
    );
    expect(ids.size).toBe(50);
  });

  test("dedupeMessages membuang entri dengan id kembar", () => {
    const hasil = dedupeMessages([
      pesan({ id: "a" }),
      pesan({ id: "a" }),
      pesan({ id: "b" }),
    ]);
    expect(hasil.map((m) => m.id)).toEqual(["a", "b"]);
  });

  test("respons REST yang tiba setelah event realtime tidak menghasilkan id kembar", () => {
    // Kasus balapan: event realtime mendahului respons REST.
    const setelahEventRealtime = [
      pesan({ id: "local-1", status: "PENDING", sentAt: null }),
      pesan({ id: "msg-db", status: "SENT" }),
    ];

    const hasil = replaceOptimisticMessage(
      setelahEventRealtime,
      "local-1",
      "msg-db",
      { status: "SENT", sentAt: "2026-11-20T06:12:49.399Z" }
    );

    const ids = hasil.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["msg-db"]);
  });

  test("respons REST yang tiba lebih dulu tetap menghasilkan satu pesan", () => {
    const setelahResponsRest = [pesan({ id: "msg-db", status: "SENT" })];

    const hasil = replaceOptimisticMessage(
      setelahResponsRest,
      "local-1",
      "msg-db",
      { status: "SENT" }
    );

    expect(hasil.map((m) => m.id)).toEqual(["msg-db"]);
  });

  test("pesan lain tidak ikut terhapus saat penggantian id", () => {
    const daftar = [
      pesan({ id: "sebelum", body: "halo" }),
      pesan({ id: "local-1", body: "test" }),
    ];

    const hasil = replaceOptimisticMessage(daftar, "local-1", "msg-db", {
      status: "SENT",
    });

    expect(hasil.map((m) => m.body)).toEqual(["halo", "test"]);
    expect(hasil[1].id).toBe("msg-db");
  });

  test("hasMessage mencocokkan id maupun tuple isi pesan", () => {
    const daftar = [pesan({ id: "msg-db" })];

    expect(
      hasMessage(daftar, {
        id: "msg-db",
        createdAt: "2026-11-20T06:12:48.094Z",
        direction: "OUTBOUND",
        body: "test",
      })
    ).toBe(true);

    // Pesan identik tanpa id (event realtime tanpa messageId).
    expect(
      hasMessage(daftar, {
        createdAt: "2026-11-20T06:12:48.094Z",
        direction: "OUTBOUND",
        body: "test",
      })
    ).toBe(true);

    expect(
      hasMessage(daftar, {
        createdAt: "2026-11-20T06:12:49.000Z",
        direction: "OUTBOUND",
        body: "lain",
      })
    ).toBe(false);
  });
});
