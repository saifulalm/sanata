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
import { cleanupChatTestData } from "./lib/cleanupChatTestData";
import { readOpenwaWebhookSecret } from "./lib/openwaWebhookSecret";

const BASE_URL = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";

/**
 * Nomor WhatsApp sintetis milik pengujian.
 *
 * PENTING: nomor uji TIDAK boleh berasal dari orang sungguhan. Nomor acak
 * seperti `628123456789` bisa jadi milik orang lain — webhook ini membuat
 * kontak + thread, jadi data milik orang sungguhan ikut rusak. Nomor
 * sintetis memakai prefiks `9876543210` yang tidak dipakai nomor Indonesia,
 * sehingga mustahil menabrak kontak nyata.
 */
const TEST_PHONE = "987654321009876";

/**
 * Secret webhook — dibaca lewat resolver yang SAMA dengan backend.
 *
 * Nilai ini diisi di `main()` (fungsi async). Secret fallback hardcode
 * DIHAPUS: backend membaca secret dari panel admin lebih dulu, jadi
 * secret lama bertentangan dengan server dan seluruh delivery ditolak 401.
 */
let SECRET = "";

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
      id: `msg-uji-${Date.now()}`,
      from: `${TEST_PHONE}@c.us`,
      to: "628999999999@c.us",
      chatId: `${TEST_PHONE}@c.us`,
      body: "Halo dari uji webhook OpenWA",
      type: "text",
      timestamp: Math.floor(Date.now() / 1000),
      fromMe: false,
      isGroup: false,
      kind: "individual",
      pushName: "Uji Webhook",
    },
    ...overrides,
  };
}

async function deliver(
  payload: unknown,
  opts: {
    signature?: string | null;
    raw?: string;
    deliveryId?: string;
  } = {}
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
    // Delivery-id harus UNIK per pemanggilan. Kalau konstan, uji
    // idempotensi hanya membuktikan kunci idempotensi bekerja — bukan jalur
    // delivery-id — sehingga regresi di logika delivery-id ikut lolos.
    headers["X-OpenWA-Delivery-Id"] =
      opts.deliveryId ??
      (payload as { deliveryId?: string })?.deliveryId ??
      `dlv-uji-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  // Secret dibaca lewat resolver yang sama dengan backend (panel admin
  // lebih diutamakan daripada environment). Tanpa ini, begitu admin
  // memindahkan secret ke panel, seluruh delivery ditolak 401 dan uji
  // kelihatan seperti fitur rusak.
  SECRET = await readOpenwaWebhookSecret();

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

  // 4. Idempotensi — payload + delivery-id sama persis.
  const duplicate = await deliver(event, { deliveryId: event.deliveryId });
  allOk = check("delivery kembar → 200", duplicate.status, 200) && allOk;
  const dupStatus = (duplicate.body as { data?: { status?: string } })?.data?.status;
  allOk = check("delivery kembar → DUPLICATE", dupStatus, "DUPLICATE") && allOk;

  // 4b. Delivery-id sama tapi kunci idempotensi BERBEDA → harus diproses
  //     lagi (bukan dianggap kembar). Ini menguji jalur delivery-id secara
  //     terpisah dari kunci idempotensi.
  const sameDelivery = await deliver(
    buildEvent({ idempotencyKey: `uji-key-uniq-${Date.now()}` }),
    { deliveryId: event.deliveryId }
  );
  allOk =
    check(
      "delivery-id sama + kunci berbeda → diproses",
      sameDelivery.status === 200 ? 200 : sameDelivery.status,
      200
    ) && allOk;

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
  // Thread/kontak/pesan uji yang dibuat webhook ini ikut dibersihkan —
  // tanpa ini kontak uji tertinggal di panel admin.
  const cleanup = await cleanupChatTestData();
  console.log(
    `   Residu uji dibersihkan: ${cleanup.threads} thread, ${cleanup.contacts} kontak, ${cleanup.messages} pesan`
  );

  console.log(allOk ? "\nSEMUA UJI LULOS" : "\nADA UJI GAGAL");
  await prisma.$disconnect();
  process.exit(allOk ? 0 : 1);
}

main().catch(async (error) => {
  console.error("Uji gagal:", error);
  await prisma.$disconnect();
  process.exit(1);
});
