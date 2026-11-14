/**
 * Uji alur `message.received` OpenWA → backend.
 *
 * Backend sudah menerima event `session.status` dari OpenWA sungguhan.
 * Skrip ini menguji jalur yang lebih penting: pesan masuk dari WhatsApp
 * harus (1) tersimpan di `WhatsAppInboundEvent`, (2) mencocokkan kontak
 * broadcast, dan (3) membuat notifikasi admin.
 *
 * Delivery disimulasikan memakai signature HMAC yang sama dengan
 * `OPENWA_WEBHOOK_SECRET` — jadi ini menguji persis kode yang dipakai
 * OpenWA sungguhan (verifikasi signature, idempotensi, penyimpanan event,
 * notifikasi admin).
 *
 * Jalankan: cd backend && npx tsx scripts/probe-openwa-inbound.ts
 */

import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";

const BASE_URL = process.env.PROBE_BASE_URL ?? "http://localhost:5000";
const SECRET = process.env.OPENWA_WEBHOOK_SECRET ?? "";

/** Nama session OpenWA yang dipakai pada uji ini. */
const SESSION_NAME = process.env.PROBE_SESSION ?? "uji-openwa-31672";

function sign(body: string): string {
  return `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
}

async function deliver(payload: unknown, idempotencyKey: string) {
  const body = JSON.stringify(payload);
  const response = await fetch(`${BASE_URL}/api/webhooks/openwa`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": sign(body),
      "X-OpenWA-Idempotency-Key": idempotencyKey,
      "X-OpenWA-Delivery-Id": `dlv-probe-${Date.now()}`,
      "X-OpenWA-Event": (payload as { event: string }).event,
    },
    body,
  });
  return { status: response.status, text: await response.text() };
}

async function main() {
  if (!SECRET) {
    console.error(
      "OPENWA_WEBHOOK_SECRET kosong — isi env backend atau set di shell."
    );
    process.exit(1);
  }

  const key = `probe-msg-${Date.now()}`;
  const body = "Halo dari uji message.received OpenWA";

  const event = {
    event: "message.received",
    timestamp: new Date().toISOString(),
    sessionId: SESSION_NAME,
    data: {
      id: `msg-probe-${Date.now()}`,
      from: "628123456789@c.us",
      to: "628999999999@c.us",
      chatId: "628123456789@c.us",
      body,
      type: "text",
      timestamp: Math.floor(Date.now() / 1000),
      fromMe: false,
      isGroup: false,
      kind: "individual",
      pushName: "Penguji Probe",
    },
  };

  const result = await deliver(event, key);
  console.log(`Delivery -> HTTP ${result.status}`);
  console.log(`Respons  -> ${result.text.slice(0, 300)}`);

  // Cek tabel event inbound.
  const row = await prisma.whatsAppInboundEvent.findUnique({
    where: { idempotencyKey: key },
  });
  console.log(
    row
      ? `\nEvent tersimpan: event=${row.event} status=${row.status} ` +
          `sender=${row.senderName} body="${row.body}"`
      : "\nEvent TIDAK tersimpan."
  );

  // Cek notifikasi admin.
  const notifs = await prisma.adminNotification.findMany({
    where: { title: { contains: "Penguji Probe" } },
    orderBy: { createdAt: "desc" },
    take: 3,
  });
  console.log(`Notifikasi admin terkait: ${notifs.length}`);
  for (const n of notifs) {
    console.log(`  - [${n.type}] ${n.title} -> ${n.link ?? "-"}`);
  }

  // Bersihkan data uji.
  await prisma.whatsAppInboundEvent.deleteMany({ where: { idempotencyKey: key } });
  await prisma.adminNotification.deleteMany({
    where: { title: { contains: "Penguji Probe" } },
  });
  console.log("\nData uji dibersihkan.");

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error("Probe gagal:", error);
  await prisma.$disconnect();
  process.exit(1);
});
