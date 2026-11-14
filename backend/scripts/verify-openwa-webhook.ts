/**
 * Uji end-to-end route webhook OpenWA.
 *
 * Menjalankan:
 * 1. Kirim delivery dengan signature HMAC yang BENAR → harus 200 dan event
 *    tercatat di tabel `WhatsAppInboundEvent`.
 * 2. Kirim delivery dengan signature SALAH → harus 401.
 * 3. Kirim delivery yang SAMA lagi (idempotensi) → harus 200 dengan status
 *    DUPLICATE dan hanya satu baris di database.
 * 4. Kirim body JSON rusak → harus 400.
 *
 * Jalankan: cd backend && npx tsx scripts/verify-openwa-webhook.ts
 */

import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";

const BASE_URL = process.env.VERIFY_BASE_URL ?? "http://localhost:5099";
const SECRET = process.env.OPENWA_WEBHOOK_SECRET ?? "uji-rahasia-webhook-1234567890";

function sign(body: string): string {
  return `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
}

function buildEvent(overrides: Record<string, unknown> = {}) {
  return {
    event: "message.received",
    timestamp: new Date().toISOString(),
    sessionId: "sesi-uji-webhook",
    idempotencyKey: `uji-key-${Date.now()}`,
    deliveryId: `dlv-uji-${Date.now()}`,
    data: {
      id: "msg-uji-1",
      from: "628123456789@c.us",
      to: "628999999999@c.us",
      chatId: "628123456789@c.us",
      body: "Halo dari uji webhook OpenWA",
      type: "text",
      timestamp: Math.floor(Date.now() / 1000),
      fromMe: false,
      isGroup: false,
      kind: "individual",
      pushName: "Penguji",
    },
    ...overrides,
  };
}

async function deliver(
  payload: unknown,
  opts: { signature?: string | null; raw?: string } = {}
) {
  const body = opts.raw ?? JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const signature = opts.signature === undefined ? sign(body) : opts.signature;
  if (signature !== null) {
    headers["X-OpenWA-Signature"] = signature;
    headers["X-OpenWA-Idempotency-Key"] =
      (payload as { idempotencyKey?: string })?.idempotencyKey ?? "fallback-key";
    headers["X-OpenWA-Delivery-Id"] = "dlv-uji-manual";
  }

  const response = await fetch(`${BASE_URL}/api/webhooks/openwa`, {
    method: "POST",
    headers,
    body,
  });

  const text = await response.text();
  let json: unknown = text;
  try {
    json = JSON.parse(text);
  } catch {
    /* biarkan sebagai teks */
  }

  return { status: response.status, body: json };
}

function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  console.log(`${ok ? "PASS" : "FAIL"} — ${label}: ${String(actual)} (harapan: ${String(expected)})`);
  return ok;
}

async function main() {
  let allOk = true;

  // 1. Signature benar.
  const event = buildEvent();
  const first = await deliver(event);
  allOk = check("signature valid → 200", first.status, 200) && allOk;
  console.log("   respons:", JSON.stringify(first.body));

  // 2. Signature salah.
  const bad = await deliver(buildEvent({ idempotencyKey: "uji-key-bad" }), {
    signature: "sha256=deadbeef",
  });
  allOk = check("signature salah → 401", bad.status, 401) && allOk;

  // 3. Signature hilang.
  const missing = await deliver(buildEvent({ idempotencyKey: "uji-key-none" }), {
    signature: null,
  });
  allOk = check("signature hilang → 401", missing.status, 401) && allOk;

  // 4. Idempotensi — delivery sama persis.
  const duplicate = await deliver(event);
  allOk = check("delivery kembar → 200", duplicate.status, 200) && allOk;
  const dupStatus = (duplicate.body as { data?: { status?: string } })?.data?.status;
  allOk = check("delivery kembar → DUPLICATE", dupStatus, "DUPLICATE") && allOk;

  // 5. Body rusak.
  const broken = await deliver(null, { raw: "{bukan json" });
  allOk = check("body rusak → 400", broken.status, 400) && allOk;

  // 6. Verifikasi isi tabel.
  const rows = await prisma.whatsAppInboundEvent.findMany({
    where: { idempotencyKey: event.idempotencyKey },
  });
  allOk = check("event tersimpan 1 baris", rows.length, 1) && allOk;
  if (rows[0]) {
    allOk = check("body pesan tersimpan", rows[0].body, event.data.body) && allOk;
    allOk = check("status event", rows[0].status, "HANDLED") && allOk;
  }

  // 7. Event session.status harus ikut memperbarui status koneksi.
  const statusEvent = buildEvent({
    event: "session.status",
    idempotencyKey: `uji-key-status-${Date.now()}`,
    data: { status: "ready" },
  });
  const statusRes = await deliver(statusEvent);
  allOk = check("session.status → 200", statusRes.status, 200) && allOk;

  // Bersihkan data uji.
  await prisma.whatsAppInboundEvent.deleteMany({
    where: { idempotencyKey: { startsWith: "uji-key" } },
  });

  console.log(allOk ? "\nSEMUA UJI LULOS" : "\nADA UJI GAGAL");
  await prisma.$disconnect();
  process.exit(allOk ? 0 : 1);
}

main().catch(async (error) => {
  console.error("Uji gagal:", error);
  await prisma.$disconnect();
  process.exit(1);
});
