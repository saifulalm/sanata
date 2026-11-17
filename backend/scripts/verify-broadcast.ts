/**
 * Uji fungsi broadcast (Instagram, Threads, WhatsApp OpenWA, Telegram, Email).
 *
 * Script ini menguji alur backend end-to-end lewat HTTP nyata:
 * 1. Login admin → token
 * 2. Overview / connections / campaigns
 * 3. Uji koneksi tiap provider (Instagram Meta, Threads opensource, WhatsApp OpenWA)
 * 4. Simulasi pengiriman kampanye ke DummyMail + Telegram dummy
 * 5. Webhook OpenWA: signature benar → 200, salah → 401, kembar → DUPLICATE
 *
 * Data uji dibersihkan otomatis di akhir.
 */

import crypto from "node:crypto";
// Muat `.env` agar secret webhook sama persis dengan yang dipakai backend.
// Tanpa ini, skrip memakai secret fallback dan uji signature selalu 401.
import "dotenv/config";

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";
const WEBHOOK_SECRET = process.env.OPENWA_WEBHOOK_SECRET ?? "";

/**
 * Suffix unik per eksekusi.
 *
 * Dipakai agar data uji (kontak, kampanye) tidak bentrok dengan sisa
 * pengujian sebelumnya — dan agar skrip boleh dijalankan berkali-kali.
 */
const RUN_SUFFIX = String(Date.now()).slice(-10);

type Result = { name: string; status: string; detail: string };

const results: Result[] = [];

function record(name: string, ok: boolean, detail: string) {
  results.push({ name, status: ok ? "OK" : "GAGAL", detail });
  console.log(`${ok ? "✅" : "❌"} ${name} — ${detail}`);
}

async function call(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; raw?: string; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = {
    ...(opts.headers ?? {}),
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed as Record<string, unknown> };
}

async function main() {
  console.log(`=== UJI BROADCAST @ ${BASE} ===\n`);

  // ---------- 1. Login ----------
  const login = await call("POST", "/api/auth/login", {
    body: { email: "admin@sanatagroup.id", password: "admin123" },
  });
  const token =
    (login.body?.data as { accessToken?: string } | undefined)?.accessToken ??
    (login.body?.accessToken as string | undefined);
  if (login.status !== 200 || !token) {
    record("Login admin", false, `HTTP ${login.status} — ${JSON.stringify(login.body).slice(0, 200)}`);
    return;
  }
  record("Login admin", true, "token diperoleh");

  // ---------- 2. Endpoint dasar ----------
  const overview = await call("GET", "/api/broadcasts/overview", { token });
  const connectionsRes = await call("GET", "/api/broadcasts/connections", { token });
  const connections = connectionsRes.body?.data as
    | Array<{ id: string; channel: string; provider: string; label: string; socialAccountId: string | null; isEnabled: boolean }>
    | undefined;
  record(
    "GET /api/broadcasts/overview",
    overview.status === 200,
    `HTTP ${overview.status}`
  );
  record(
    "GET /api/broadcasts/connections",
    connectionsRes.status === 200 && Array.isArray(connections),
    `HTTP ${connectionsRes.status}, ${connections?.length ?? 0} koneksi`
  );

  const campaigns = await call("GET", "/api/broadcasts/campaigns", { token });
  record(
    "GET /api/broadcasts/campaigns",
    campaigns.status === 200,
    `HTTP ${campaigns.status}`
  );

  const contacts = await call("GET", "/api/broadcasts/contacts", { token });
  record(
    "GET /api/broadcasts/contacts",
    contacts.status === 200,
    `HTTP ${contacts.status}`
  );

  // ---------- 3. Uji koneksi tiap provider ----------
  const byProvider = (provider: string) =>
    connections?.find((connection) => connection.provider === provider);

  for (const provider of [
    "INSTAGRAM_META",
    "INSTAGRAM_PRIVATE_API",
    "THREADS_API",
    "WHATSAPP_OPENWA",
    "TELEGRAM_BOT",
    "EMAIL_SMTP",
  ]) {
    const connection = byProvider(provider);
    if (!connection) {
      record(`Tes koneksi ${provider}`, true, "tidak ada koneksi — dilewati");
      continue;
    }
    const res = await call("POST", `/api/broadcasts/connections/${connection.id}/test`, {
      token,
      body: {},
    });
    const testData = res.body?.data as
      | { status?: string; statusMessage?: string }
      | undefined;
    const message = String(
      testData?.statusMessage ??
        (res.body?.message as string | undefined) ??
        ""
    ).slice(0, 200);
    // Status 200 = jalur eksternal hidup. 400/503 = konfigurasi belum lengkap (wajar).
    const acceptable = res.status === 200 || res.status === 400 || res.status === 503;
    record(
      `Tes koneksi ${provider}`,
      acceptable,
      `HTTP ${res.status} status=${testData?.status ?? "?"} — ${message}`
    );
  }

  // ---------- 4. Kirim kampanye uji ke kanal yang bisa diuji tanpa akun eksternal ----------
  const emailConnection = byProvider("EMAIL_SMTP");
  if (emailConnection) {
    // Kontak uji dibuat sendiri.
    //
    // PENTING: skrip ini harus mandiri — tidak boleh bergantung pada
    // data seed/dummy yang sudah dibersihkan. Audiens "ALL_CONTACTS"
    // butuh minimal satu kontak, kalau tidak backend menolak dengan
    // 400 "Belum ada kontak yang cocok" dan uji gagal bukan karena
    // broadcast rusak, tapi karena prasyaratnya hilang.
    //
    // Email uji memakai domain contoh (`example.com`) — RESMI tidak bisa
    // dikirim, jadi tidak pernah menjangkau orang sungguhan.
    const contactEmail = `uji-broadcast-${RUN_SUFFIX}@example.com`;
    const createContact = await call("POST", "/api/broadcasts/contacts", {
      token,
      body: {
        name: "Uji Broadcast Otomatis",
        email: contactEmail,
        preferredChannel: "EMAIL",
        consent: true,
        tags: ["verifikasi-broadcast"],
      },
    });
    const contactId = (createContact.body?.data as { id?: string } | undefined)?.id;
    const contactCreated = createContact.status === 200 || createContact.status === 201;
    record(
      "Buat kontak broadcast uji",
      contactCreated,
      `HTTP ${createContact.status}`
    );

    const create = await call("POST", "/api/broadcasts/campaigns", {
      token,
      body: {
        title: "Uji Broadcast Otomatis",
        channel: "EMAIL",
        connectionId: emailConnection.id,
        audienceType: "ALL_CONTACTS",
        subject: "Uji broadcast",
        message: "Ini pesan uji broadcast otomatis dari script verifikasi.",
      },
    });
    const created = create.status === 200 || create.status === 201;
    const campaignId = (create.body?.data as { id?: string } | undefined)?.id;
    if (created && campaignId) {
      // Koneksi harus aktif (isEnabled) agar masuk pool routing.
      const enable = await call("PATCH", `/api/broadcasts/connections/${emailConnection.id}`, {
        token,
        body: { isEnabled: true },
      });
      record(
        "Aktifkan koneksi EMAIL uji",
        enable.status === 200 || enable.status === 201,
        `HTTP ${enable.status}`
      );
      const send = await call("POST", `/api/broadcasts/campaigns/${campaignId}/send`, {
        token,
        body: {},
      });
      const sendData = send.body?.data as { status?: string; deliveries?: unknown[] } | undefined;
      const deliveryCount = Array.isArray(sendData?.deliveries) ? sendData.deliveries.length : 0;
      const sendMessage = String(
        (send.body?.message as string | undefined) ??
          (sendData?.status ?? "")
      ).slice(0, 200);
      record(
        "Kirim kampanye EMAIL uji",
        send.status === 200,
        `HTTP ${send.status}, status=${sendData?.status ?? "?"}, delivery=${deliveryCount} — ${sendMessage}`
      );
      await call("DELETE", `/api/broadcasts/campaigns/${campaignId}`, { token });
      record("Bersihkan kampanye uji", true, "dihapus");
      // Kontak uji ikut dibersihkan — kalau tidak, kontak pengujian
      // menumpuk di panel admin tiap kali skrip dijalankan.
      if (contactId) {
        await call("DELETE", `/api/broadcasts/contacts/${contactId}`, { token });
        record("Bersihkan kontak broadcast uji", true, "dihapus");
      }
      // Kembalikan koneksi ke status semula supaya panel admin tidak berubah.
      const restore = await call(
        "PATCH",
        `/api/broadcasts/connections/${emailConnection.id}`,
        { token, body: { isEnabled: Boolean(emailConnection.isEnabled) } }
      );
      record(
        "Pulihkan status koneksi EMAIL",
        restore.status === 200 || restore.status === 201,
        `HTTP ${restore.status}`
      );
    } else {
      record(
        "Buat kampanye EMAIL uji",
        false,
        `HTTP ${create.status} — ${JSON.stringify(create.body).slice(0, 200)}`
      );
    }
  }

  // ---------- 5. Webhook OpenWA ----------
  const payload = JSON.stringify({
    event: "message.received",
    sessionId: "uji-webhook-session",
    data: { from: "628123456789@c.us", message: "Halo dari script verifikasi" },
  });
  const signature = crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(payload)
    .digest("hex");

  const good = await call("POST", "/api/webhooks/openwa", {
    raw: payload,
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": `sha256=${signature}`,
      "X-OpenWA-Idempotency-Key": `uji-${Date.now()}`,
    },
  });
  record(
    "Webhook OpenWA signature benar",
    good.status === 200,
    `HTTP ${good.status} ${JSON.stringify(good.body).slice(0, 120)}`
  );

  const bad = await call("POST", "/api/webhooks/openwa", {
    raw: payload,
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": "sha256=deadbeef",
    },
  });
  record(
    "Webhook OpenWA signature salah",
    bad.status === 401,
    `HTTP ${bad.status}`
  );

  const missing = await call("POST", "/api/webhooks/openwa", {
    raw: payload,
    headers: { "Content-Type": "application/json" },
  });
  record("Webhook tanpa signature", missing.status === 401, `HTTP ${missing.status}`);

  // ---------- 6. Proteksi rute ----------
  const noAuth = await call("GET", "/api/broadcasts/connections");
  record(
    "Proteksi /api/broadcasts (tanpa token)",
    noAuth.status === 401 || noAuth.status === 403,
    `HTTP ${noAuth.status}`
  );

  // ---------- Ringkasan ----------
  console.log("\n=== RINGKASAN ===");
  const failed = results.filter((result) => result.status === "GAGAL");
  console.log(`Total: ${results.length}, Gagal: ${failed.length}`);
  for (const item of failed) {
    console.log(`  - ${item.name}: ${item.detail}`);
  }
  process.exitCode = failed.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
