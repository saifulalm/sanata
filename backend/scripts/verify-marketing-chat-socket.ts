/**
 * Verifikasi realtime Socket.IO untuk percakapan Marketing.
 *
 * Menguji jalur yang tidak bisa dibuktikan lewat HTTP biasa:
 * 1. Koneksi Socket.IO dengan token admin berhasil.
 * 2. Event `marketing-chat:join` puts join room `marketing-chat`.
 * 3. Pesan masuk dari webhook OpenWA benar-benar dipancarkan ke room
 *    sebagai event `marketing-chat:message`.
 * 4. Event `marketing-chat:read-all` ikut terpancarkan.
 *
 * Jalankan: `npx tsx scripts/verify-marketing-chat-socket.ts`
 */

import { io, type Socket } from "socket.io-client";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = "http://localhost:5000";
const API = `${BASE}/api`;

const results: Array<{ status: string; name: string; detail: string }> = [];

function check(name: string, condition: boolean, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  results.push({ status, name, detail });
  console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ""}`);
  return condition;
}

/** Ambil secret webhook dari backend/.env. */
function readEnvValue(key: string): string {
  try {
    const content = readFileSync(resolve(process.cwd(), ".env"), "utf-8");
    const match = content.match(new RegExp(`^\\s*${key}\\s*=\\s*["']?([^"'\\n]+)`, "m"));
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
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

async function main() {
  // 1. Login admin --------------------------------------------------
  const login = await httpJson("POST", `${API}/auth/login`, {
    email: "admin@sanatagroup.id",
    password: "admin123",
  });
  if (!check("Login admin", login.status === 200, `HTTP ${login.status}`)) return 1;
  const token = login.payload.data.accessToken as string;

  // 2. Koneksi Socket.IO -------------------------------------------
  const socket: Socket = io(BASE, {
    auth: { token },
    transports: ["websocket", "polling"],
    timeout: 15000,
  });

  const connected = await new Promise<boolean>((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(false), 15000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolvePromise(true);
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      console.error("   connect_error:", err.message);
      resolvePromise(false);
    });
  });

  if (!check("Koneksi Socket.IO ter-autentikasi", connected)) {
    socket.disconnect();
    return 1;
  }

  socket.emit("marketing-chat:join");
  // Beri waktu supaya server sempat memproses join room.
  await new Promise((r) => setTimeout(r, 400));

  // 3. Tunggu event pesan masuk ------------------------------------
  const messageEvent = new Promise<any | null>((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(null), 15000);
    socket.on("marketing-chat:message", (payload: unknown) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });

  const readAllEvent = new Promise<any | null>((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(null), 15000);
    socket.on("marketing-chat:read-all", (payload: unknown) => {
      clearTimeout(timer);
      resolvePromise(payload);
    });
  });

  // 4. Simulasikan pesan masuk lewat webhook -----------------------
  const secret = readEnvValue("OPENWA_WEBHOOK_SECRET");
  const suffix = String(Date.now()).slice(-6);
  const phone = `6281234${suffix}`;
  const event = {
    event: "message.received",
    sessionId: "wa-verify-socket",
    data: {
      id: `msg-socket-${suffix}`,
      from: `${phone}@c.us`,
      body: "Halo dari uji realtime socket.",
      type: "text",
      pushName: "Uji Realtime Socket",
    },
  };
  const raw = JSON.stringify(event);
  const signature = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

  // Kontak harus ada lebih dulu supaya nomor cocok.
  await httpJson(
    "POST",
    `${API}/admin/marketing/contacts`,
    {
      name: "Uji Realtime Socket",
      phone: `0${phone}`,
      email: `uji-socket-${suffix}@sanatagroup.id`,
      tags: ["verifikasi-socket"],
    },
    token
  );

  const webhook = await fetch(`${API}/webhooks/openwa`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": signature,
      "X-OpenWA-Idempotency-Key": `verifikasi-socket-${suffix}`,
      "X-OpenWA-Event": "message.received",
    },
    body: raw,
  });
  const webhookPayload = await webhook.json().catch(() => ({}));
  check(
    "Webhook pesan masuk diproses",
    webhook.status === 200,
    `HTTP ${webhook.status} ${JSON.stringify(webhookPayload).slice(0, 120)}`
  );

  // 5. Event realtime diterima ------------------------------------
  const payload = await messageEvent;
  check(
    "Event marketing-chat:message diterima",
    payload !== null,
    payload ? "" : "tidak ada event dalam 15 detik"
  );
  if (payload) {
    check(
      "Payload event lengkap",
      payload.threadId &&
        payload.direction === "INBOUND" &&
        payload.body === "Halo dari uji realtime socket." &&
        typeof payload.messageId === "string",
      JSON.stringify(payload).slice(0, 200)
    );
  }

  // 6. Event read-all ----------------------------------------------
  await httpJson("POST", `${API}/admin/marketing/chat/threads/read-all`, undefined, token);
  const readAll = await readAllEvent;
  check("Event marketing-chat:read-all diterima", readAll !== null);

  socket.disconnect();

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
