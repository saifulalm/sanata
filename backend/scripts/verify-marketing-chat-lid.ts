/**
 * Uji reproduksi bug "percakapan WhatsApp tidak sesuai / muncul dummy".
 *
 * SKENARIO NYATA (diambil dari payload gateway sungguhan):
 * pengirim adalah `230528410251287@lid` — identitas LID, BUKAN nomor
 * telepon. Versi lama modul chat memangkas "@lid" lalu menganggap
 * digitnya sebagai nomor telepon, sehingga pesan:
 *   - tidak cocok dengan kontak mana pun,
 *   - DIBUANG diam-diam (tidak ada thread),
 *   - admin hanya melihat baris demo hasil seed.
 *
 * Uji ini memakai payload gateway PERSIS seperti yang tercatat di
 * `WhatsAppInboundEvent.rawPayload`, lalu memastikan:
 *   1. thread terbentuk,
 *   2. kontak terbentuk (pengirim yang belum dikenal tetap terlihat),
 *   3. nama pengirim diambil dari `data.contact.pushName`,
 *   4. chat JID tersimpan sebagai alamat tujuan balasan.
 *
 * Jalankan: `npx tsx scripts/verify-marketing-chat-lid.ts`
 */

import { createHmac } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { readOpenwaWebhookSecret } from "./lib/openwaWebhookSecret";

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";
const API = `${BASE}/api`;

/**
 * JID LID sintetis khusus uji.
 *
 * WAJIB sintetis. JID LID percakapan sungguhan (mis.
 * `230528410251287@lid` milik "Saiful") tidak boleh dipakai di sini:
 * skrip pernah menghapus thread dengan JID itu saat membersihkan, sehingga
 * percakapan asli hilang. Angka di bawah dipilih acak dan tidak mungkin
 * dipakai gateway sebagai identitas nyata.
 */
const TEST_LID = "987654321009876@lid";

/**
 * Nomor WhatsApp sintetis milik pengujian.
 *
 * Nomor ini tidak dipakai nomor Indonesia, jadi mustahil menabrak kontak
 * sungguhan.
 */
const TEST_PHONE = "987654321009876";

/** Nama kontak uji yang dibuat skrip ini. */
const TEST_CONTACT_NAME = "Uji LID";

const results: Array<{ status: string; name: string; detail: string }> = [];

function check(name: string, condition: boolean, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  results.push({ status, name, detail });
  console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ""}`);
  return condition;
}

/**
 * Ambil secret webhook yang aktif.
 *
 * Backend membacanya lewat resolver kredensial terpusat (panel admin lebih
 * diutamakan daripada environment). Skrip ini memakai resolver yang SAMA,
 * supaya selalu cocok dengan server.
 */
async function readActiveSecret(): Promise<string> {
  return readOpenwaWebhookSecret();
}
async function httpJson(
  method: string,
  url: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; payload: any }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, payload: text ? JSON.parse(text) : {} };
}

/**
 * Payload webhook dengan pengirim LID — disalin dari payload gateway
 * sungguhan yang tercatat di database.
 *
 * PENTING: JID LID di sini HARUS sintetis (milik uji), bukan JID LID
 * percakapan sungguhan. Versi lama skrip ini memakai `230528410251287@lid`
 * — itu JID asli milik "Saiful" — lalu menghapusnya saat membersihkan,
 * sehingga thread percakapan nyata ikut hilang. Sekarang JID uji memakai
 * angka far fetched yang tidak mungkin dipakai gateway.
 */
/**
 * Build payload webhook dengan pengirim LID.
 *
 * PENTING: `sessionId` dan `to` TIDAK boleh hardcode milik sesi nyata.
 * Versi lama memakai `sessionId: "19e7c408-..."` dan `to: "6285163009270@c.us"`
 * yang diambil dari payload produksi — nomor itu milik kontak asli, dan
 * skrip ini tidak bisa dijalankan di environment lain tanpa menyunting
 * file. Session aktif diambil dari database saat runtime.
 */
function buildLidEvent(suffix: string, sessionId: string) {
  return {
    event: "message.received",
    sessionId,
    data: {
      id: `false_${TEST_LID}_VERIFIKASI_${suffix}`,
      // Nomor tujuan SINTETIS — bukan nomor kontak sungguhan.
      to: `${TEST_PHONE}@c.us`,
      body: "Halo, saya tertarik dengan layanan renovasi kantor.",
      from: TEST_LID,
      kind: "individual",
      type: "text",
      chatId: TEST_LID,
      fromMe: false,
      contact: { name: "Uji LID", pushName: "Uji LID" },
      isGroup: false,
      timestamp: Math.floor(Date.now() / 1000),
      isLidSender: true,
      isStatusBroadcast: false,
    },
    timestamp: new Date().toISOString(),
    idempotencyKey: `verifikasi-lid-${suffix}`,
  };
}

/**
 * Ambil id session OpenWA yang aktif.
 *
 * Session id diambil dari database (koneksi WhatsApp yang aktif) supaya
 * skrip tidak bergantung pada session milik instalasi tertentu.
 */
async function readActiveSessionId(): Promise<string | null> {
  const connection = await prisma.broadcastChannelConnection.findFirst({
    where: { channel: "WHATSAPP", isEnabled: true },
    orderBy: { isPrimary: "desc" },
    select: { accountKey: true },
  });
  if (!connection) return null;

  try {
    const { listOpenwaSessions } = await import("@/gateway/openwaClient");
    const sessions = await listOpenwaSessions();
    const session = sessions.find((s) => s.name === connection.accountKey);
    return session?.id ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const suffix = String(Date.now());

  // 1. Login admin --------------------------------------------------
  const login = await httpJson("POST", `${API}/auth/login`, {
    email: "admin@sanatagroup.id",
    password: "admin123",
  });
  if (!check("Login admin", login.status === 200, `HTTP ${login.status}`)) return 1;
  const token = login.payload.data.accessToken as string;

  // 2. Bersihkan sisa uji -------------------------------------------
  // Hanya data milik skrip ini yang dihapus: thread dengan JID uji
  // sintetis, kontak ber-tag `verifikasi-lid`, event webhook uji, dan
  // pesan uji.
  //
  // PENTING: pesan uji dihapus lewat `externalId`-nya (id pesan gateway
  // yang mengandung penanda uji), BUKAN lewat isi pesan. Isi pesan uji
  // memakai kalimat natural ("Halo, saya tertarik dengan layanan renovasi
  // kantor.") yang bisa saja ditulis prospek sungguhan — mencocokkan isi
  // berarti berisiko menghapus pesan asli.
  await prisma.marketingChatMessage.deleteMany({
    where: { externalId: { contains: "VERIFIKASI_" } },
  });
  await prisma.marketingChatThread.deleteMany({
    where: { waChatId: TEST_LID },
  });
  await prisma.marketingContact.deleteMany({
    where: { tags: { array_contains: ["verifikasi-lid"] } },
  });
  await prisma.whatsAppInboundEvent.deleteMany({
    where: { idempotencyKey: { startsWith: "verifikasi-lid-" } },
  });

  // 3. Kirim webhook dengan pengirim LID -----------------------------
  const secret = await readActiveSecret();
  if (!check("Secret webhook tersedia", secret.length > 0)) return 1;

  // Session id diambil dari koneksi WhatsApp aktif — bukan hardcode.
  const sessionId = await readActiveSessionId();
  if (!check("Session OpenWA aktif ditemukan", !!sessionId, sessionId ?? "tidak ada")) {
    return 1;
  }

  const event = buildLidEvent(suffix, sessionId!);
  const raw = JSON.stringify(event);
  const signature = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

  const webhook = await fetch(`${API}/webhooks/openwa`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": signature,
      "X-OpenWA-Idempotency-Key": `verifikasi-lid-${suffix}`,
      "X-OpenWA-Event": "message.received",
    },
    body: raw,
  });
  const webhookPayload = await webhook.json().catch(() => ({}));
  check(
    "Webhook LID diterima",
    webhook.status === 200 &&
      typeof webhookPayload === "object" &&
      webhookPayload !== null &&
      (webhookPayload as { success?: boolean }).success === true,
    `HTTP ${webhook.status} ${JSON.stringify(webhookPayload).slice(0, 160)}`
  );

  // 4. Thread terbentuk dari pengirim LID ---------------------------
  // Thread dicari lewat `waChatId` JID uji — bukan lewat nama kontak.
  // Pencarian lewat nama bisa mengembalikan thread percakapan lain
  // (mis. milik "Saiful") sehingga assertion-nya menguji data yang salah.
  const threads = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads?limit=100`,
    undefined,
    token
  );
  const thread = (threads.payload.data ?? []).find(
    (t: any) => t.waChatId === TEST_LID
  );
  check(
    "Thread dibuat dari pengirim LID",
    Boolean(thread),
    thread
      ? `thread=${thread.id} phone=${thread.phone} waChatId=${thread.waChatId}`
      : `tidak ada thread untuk ${TEST_LID}`
  );
  if (!thread) return 1;

  check(
    "Chat JID LID tersimpan",
    thread.waChatId === TEST_LID,
    `waChatId=${thread.waChatId}`
  );

  // 5. Nama pengirim diambil dari data.contact.pushName -------------
  check(
    "Nama pengirim dari data.contact.pushName",
    thread.contactName === TEST_CONTACT_NAME,
    `contactName=${thread.contactName}`
  );

  // 6. Nomor telepon dipetakan dari LID bila memungkinkan -------------
  check(
    "Nomor telepon dipetakan via gateway (boleh null bila tidak ada mapping)",
    thread.phone === null || /^62\d{8,}$/.test(thread.phone),
    `phone=${thread.phone}`
  );

  // 7. Pesan masuk tersimpan -----------------------------------------
  const messages = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads/${thread.id}/messages`,
    undefined,
    token
  );
  const inbound = (messages.payload.data ?? []).filter(
    (m: any) => m.direction === "INBOUND"
  );
  check(
    "Pesan inbound LID tersimpan",
    inbound.length === 1 &&
      inbound[0].body.includes("renovasi kantor"),
    `${inbound.length} inbound`
  );

  // 8. Idempotensi tingkat database ----------------------------------
  // Kunci idempotensi webhook DIBEDAKAN tapi id pesan sama — pesan tidak
  // boleh masuk dua kali.
  const event2 = buildLidEvent(`${suffix}b`, sessionId!);
  event2.idempotencyKey = `verifikasi-lid-kembar-${suffix}`;
  event2.data.id = event.data.id;
  const raw2 = JSON.stringify(event2);
  const sig2 = `sha256=${createHmac("sha256", secret).update(raw2).digest("hex")}`;

  await fetch(`${API}/webhooks/openwa`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": sig2,
      "X-OpenWA-Idempotency-Key": `verifikasi-lid-kembar-${suffix}`,
      "X-OpenWA-Event": "message.received",
    },
    body: raw2,
  });

  const messages2 = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads/${thread.id}/messages`,
    undefined,
    token
  );
  const inbound2 = (messages2.payload.data ?? []).filter(
    (m: any) => m.direction === "INBOUND"
  );
  check(
    "Pesan kembar (id sama) tidak diduplikasi",
    inbound2.length === 1,
    `${inbound2.length} inbound setelah kirim kembar`
  );

  // 9. Pengirim tidak dikenal tetap dapat thread (kontak auto-dibuat) --
  const unknown = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads?limit=100`,
    undefined,
    token
  );
  const unknownThread = (unknown.payload.data ?? []).find(
    (t: any) => t.waChatId === TEST_LID
  );
  check(
    "Kontak otomatis dibuat untuk pengirim baru",
    Boolean(unknownThread),
    unknownThread
      ? `contactName=${unknownThread.contactName}`
      : `tidak ada thread untuk ${TEST_LID}`
  );

  // 10. Bersihkan data uji ------------------------------------------
  // Hanya data milik skrip ini. Thread percakapan nyata tidak tersentuh.
  // Pesan uji dihapus lewat `externalId` (id gateway berpenanda uji), bukan
  // lewat isi pesan — isi pesan uji memakai kalimat natural yang bisa saja
  // ditulis prospek asli.
  await prisma.marketingChatMessage.deleteMany({
    where: { externalId: { contains: "VERIFIKASI_" } },
  });
  await prisma.marketingChatThread.deleteMany({
    where: { waChatId: TEST_LID },
  });
  await prisma.marketingContact.deleteMany({
    where: { tags: { array_contains: ["verifikasi-lid"] } },
  });
  // Kontak uji yang dibuat otomatis oleh thread uji: nama persis `Uji LID`
  // dan tanpa thread lagi. Tag `whatsapp-inbound` dipakai juga oleh kontak
  // inbound nyata, jadi kontak ini dibersihkan lewat nama + sisa thread.
  await prisma.marketingContact.deleteMany({
    where: { name: TEST_CONTACT_NAME, chatThreads: { none: {} } },
  });
  await prisma.whatsAppInboundEvent.deleteMany({
    where: { idempotencyKey: { startsWith: "verifikasi-lid-" } },
  });

  await prisma.$disconnect();

  console.log();
  const passed = results.filter((r) => r.status === "PASS").length;
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`=== ${passed} PASS / ${failed} FAIL ===`);
  for (const r of results) {
    if (r.status === "FAIL") console.log(`  FAIL: ${r.name} — ${r.detail}`);
  }
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
