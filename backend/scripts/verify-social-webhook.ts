/**
 * Uji end-to-end route callback media sosial (Meta + Telegram).
 *
 * Menjalankan:
 * 1. Verifikasi callback Meta → harus 200 dengan challenge apa adanya.
 * 2. Verify token salah → harus 403.
 * 3. Delivery Meta dengan signature benar → 200 dan event tersimpan.
 * 4. Delivery Meta dengan signature salah → 401.
 * 5. Delivery Meta kembar → 200 dengan status DUPLICATE.
 * 6. Delivery Telegram dengan secret benar → 200 dan event tersimpan.
 * 7. Delivery Telegram dengan secret salah → 401.
 * 8. Body rusak → 400.
 *
 * KREDENSIAL DI-PROVISION LEWAT PANEL ADMIN
 * ---------------------------------------
 * Sejak konsolidasi kredensial, `meta.app_secret`, `meta.verify_token`, dan
 * `telegram.webhook_secret` dibaca lewat resolver terpusat dengan prioritas:
 * panel admin → environment. Skrip ini sengaja menaruh nilainya di PANEL
 * (bukan env) supaya jalur yang paling sering dipakai di produksi ikut
 * teruji — termasuk penurunan provider dari slot dan pembersihan data uji.
 *
 * Jalankan: cd backend && npx tsx scripts/verify-social-webhook.ts
 */

import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";

const BASE_URL = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";
const ADMIN_EMAIL = process.env.VERIFY_ADMIN_EMAIL ?? "admin@sanatagroup.id";
const ADMIN_PASSWORD = process.env.VERIFY_ADMIN_PASSWORD ?? "admin123";

const META_SECRET = "uji-rahasia-meta-1234567890";
const META_VERIFY = "uji-token-meta-123456";
const TELEGRAM_SECRET = "uji-rahasia-telegram-1234567890";

let passed = 0;
let failed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed += 1;
    console.log(`PASS — ${label}: ${JSON.stringify(actual)} (harapan: ${JSON.stringify(expected)})`);
  } else {
    failed += 1;
    console.log(`FAIL — ${label}: ${JSON.stringify(actual)} (harapan: ${JSON.stringify(expected)})`);
  }
}

function signMeta(body: string): string {
  return `sha256=${createHmac("sha256", META_SECRET).update(body).digest("hex")}`;
}

async function post(
  path: string,
  body: string,
  headers: Record<string, string>
): Promise<{ status: number; text: string }> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
  const text = await response.text();
  return { status: response.status, text };
}

/**
 * Simpan kredensial uji di panel admin lewat API.
 *
 * Provider sengaja dikirim "OTHER" — server harus MENURUNKAN provider dari
 * slot, bukan mempercayai nilai kiriman.
 */
async function provisionSlot(
  token: string,
  slot: string,
  secret: string
): Promise<boolean> {
  const response = await fetch(`${BASE_URL}/api/api-credentials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      provider: "OTHER",
      key: slot,
      label: `Verifikasi Callback Sosial (${slot})`,
      secret,
      isEnabled: true,
    }),
  });

  if (response.status !== 201) {
    const text = await response.text();
    console.log(
      `  ! Gagal menyimpan slot ${slot}: HTTP ${response.status} ${text.slice(0, 160)}`
    );
    return false;
  }
  return true;
}

/** Hapus kredensial uji dari panel admin. */
async function cleanupSlot(token: string, slot: string): Promise<void> {
  const list = await fetch(`${BASE_URL}/api/api-credentials`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!list.ok) return;

  const payload = (await list.json()) as {
    data?: { key?: string | null; id: string }[];
  };
  const target = (payload.data ?? []).find((item) => item.key === slot && item.id);
  if (!target) return;

  await fetch(`${BASE_URL}/api/api-credentials/${target.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function main() {
  console.log(`Menguji callback di ${BASE_URL}\n`);

  // --- Login admin untuk memasang kredensial uji ---
  const login = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });

  if (!login.ok) {
    console.log(`FAIL — login admin: HTTP ${login.status}`);
    failed += 1;
    console.log(`\n=== ${passed} lulus, ${failed} gagal ===`);
    process.exitCode = 1;
    return;
  }

  const loginBody = (await login.json()) as {
    data: { accessToken: string };
  };
  const token = loginBody.data.accessToken;

  const provisioned = [
    await provisionSlot(token, "meta.app_secret", META_SECRET),
    await provisionSlot(token, "meta.verify_token", META_VERIFY),
    await provisionSlot(token, "telegram.webhook_secret", TELEGRAM_SECRET),
  ];

  if (provisioned.some((ok) => !ok)) {
    console.log(
      "\nFAIL — kredensial uji tak bisa dipasang di panel; uji callback dilewati."
    );
    failed += 1;
  } else {
    console.log("Kredensial uji terpasang di panel admin (3 slot).");
  }

  try {
    /* ----------------------------- Meta ----------------------------- */

  // 1. Verifikasi callback (GET) dengan verify token benar.
  const verifyOk = await fetch(
    `${BASE_URL}/api/webhooks/social/meta?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(
      META_VERIFY
    )}&hub.challenge=12345abcde`
  );
  check("verifikasi Meta -> 200", verifyOk.status, 200);
  check("challenge dibalas apa adanya", await verifyOk.text(), "12345abcde");

  // 2. Verify token salah harus ditolak.
  const verifyBad = await fetch(
    `${BASE_URL}/api/webhooks/social/meta?hub.mode=subscribe&hub.verify_token=token-salah&hub.challenge=123`
  );
  check("verify token Meta salah -> 403", verifyBad.status, 403);

  // 3. Delivery Meta dengan signature benar.
  //    Struktur ini sama persis dengan payload Meta yang sesungguhnya:
  //    entry[].messaging[].message.mid
  const metaPayload = {
    object: "page",
    entry: [
      {
        id: "998877",
        messaging: [
          {
            sender: { id: "628123456789" },
            recipient: { id: "998877" },
            timestamp: Date.now(),
            message: {
              mid: "mid.uji.meta.1",
              text: "Halo dari uji callback Meta",
            },
          },
        ],
      },
    ],
  };
  const metaBody = JSON.stringify(metaPayload);
  const metaRes = await post("/api/webhooks/social/meta", metaBody, {
    "X-Hub-Signature-256": signMeta(metaBody),
  });
  check("delivery Meta -> 200", metaRes.status, 200);

  // 4. Signature salah harus ditolak.
  const metaBad = await post(
    "/api/webhooks/social/meta",
    metaBody,
    { "X-Hub-Signature-256": `sha256=${"0".repeat(64)}` }
  );
  check("signature Meta salah -> 401", metaBad.status, 401);

  // 5. Delivery kembar -> DUPLICATE.
  const metaDup = await post("/api/webhooks/social/meta", metaBody, {
    "X-Hub-Signature-256": signMeta(metaBody),
  });
  check("delivery Meta kembar -> 200", metaDup.status, 200);
  check(
    "delivery Meta kembar -> DUPLICATE",
    JSON.parse(metaDup.text).data?.status,
    "DUPLICATE"
  );

  /* --------------------------- Telegram --------------------------- */

  // 6. Delivery Telegram dengan secret benar.
  const tgPayload = {
    update_id: 998877,
    message: {
      message_id: 42,
      from: { id: 555111, first_name: "Penguji", last_name: "Telegram" },
      chat: { id: 555111, type: "private" },
      date: Math.floor(Date.now() / 1000),
      text: "Halo dari uji callback Telegram",
    },
  };
  const tgBody = JSON.stringify(tgPayload);
  const tgRes = await post("/api/webhooks/social/telegram", tgBody, {
    "X-Telegram-Bot-Api-Secret-Token": TELEGRAM_SECRET,
  });
  check("delivery Telegram -> 200", tgRes.status, 200);

  // 7. Secret salah harus ditolak.
  const tgBad = await post("/api/webhooks/social/telegram", tgBody, {
    "X-Telegram-Bot-Api-Secret-Token": "secret-salah",
  });
  check("secret Telegram salah -> 401", tgBad.status, 401);

  // 8. Body rusak -> 400.
  const broken = await post("/api/webhooks/social/telegram", "{bukan json", {
    "X-Telegram-Bot-Api-Secret-Token": TELEGRAM_SECRET,
  });
  check("body rusak -> 400", broken.status, 400);

  /* --------------------------- Cek database ------------------------ */

  const metaEvents = await prisma.socialInboundEvent.findMany({
    where: { idempotencyKey: "meta:mid.uji.meta.1" },
  });
  check("event Meta tersimpan 1 baris", metaEvents.length, 1);
  check(
    "isi pesan Meta tersimpan",
    metaEvents[0]?.body,
    "Halo dari uji callback Meta"
  );
  check("status event Meta", metaEvents[0]?.status, "HANDLED");
  check("pengirim Meta tersimpan", metaEvents[0]?.senderId, "628123456789");

  const tgEvents = await prisma.socialInboundEvent.findMany({
    where: { idempotencyKey: "telegram:998877" },
  });
  check("event Telegram tersimpan 1 baris", tgEvents.length, 1);
  check(
    "isi pesan Telegram tersimpan",
    tgEvents[0]?.body,
    "Halo dari uji callback Telegram"
  );
  check("nama pengirim Telegram tersimpan", tgEvents[0]?.senderName, "Penguji Telegram");
  } finally {
  // Bersihkan data uji.
  await prisma.socialInboundEvent.deleteMany({
    where: { idempotencyKey: { in: ["meta:mid.uji.meta.1", "telegram:998877"] } },
  });
  await prisma.adminNotification.deleteMany({
    where: {
      entity: "SocialInboundEvent",
      entityId: { in: ["meta:mid.uji.meta.1", "telegram:998877"] },
    },
  });

  // Kredensial uji juga dibersihkan dari panel.
  await cleanupSlot(token, "meta.app_secret");
  await cleanupSlot(token, "meta.verify_token");
  await cleanupSlot(token, "telegram.webhook_secret");
  }

  console.log(`\n=== ${passed} lulus, ${failed} gagal ===`);
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("GAGAL TOTAL:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
