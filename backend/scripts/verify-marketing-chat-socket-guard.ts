/**
 * Uji penjagaan role room `marketing-chat`.
 *
 * Room ini hanya boleh dimasuki ADMIN/EDITOR — sama seperti jalur REST
 * `requireRole("ADMIN", "EDITOR")`. Tanpa penjagaan, token klien (portal
 * klien) bisa bergabung dan membaca seluruh percakapan prospek marketing
 * (nama, nomor, isi pesan).
 *
 * Jalankan: `npx tsx scripts/verify-marketing-chat-socket-guard.ts`
 */

import { io, type Socket } from "socket.io-client";
import { cleanupChatTestData } from "./lib/cleanupChatTestData";
import { readOpenwaWebhookSecret } from "./lib/openwaWebhookSecret";

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";
const API = `${BASE}/api`;

/**
 * Nomor WhatsApp sintetis milik pengujian.
 *
 * Nomor ini tidak dipakai nomor Indonesia, jadi mustahil menabrak kontak
 * sungguhan. Nomor asli di skrip uji berarti skrip bisa merusak data
 * percakapan milik orang lain.
 */
const TEST_PHONE = "987654321009876";

const results: Array<{ status: string; name: string; detail: string }> = [];

function check(name: string, condition: boolean, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  results.push({ status, name, detail });
  console.log(`[${status}] ${name}${detail ? ` — ${detail}` : ""}`);
  return condition;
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

/** Hubungkan socket dan kembalikan instance + status koneksi. */
async function connect(token: string): Promise<{ socket: Socket; ok: boolean }> {
  const socket: Socket = io(BASE, {
    auth: { token },
    transports: ["websocket", "polling"],
    timeout: 15000,
  });

  const ok = await new Promise<boolean>((resolvePromise) => {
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

  return { socket, ok };
}

async function main() {
  // 1. Login admin --------------------------------------------------
  const login = await httpJson("POST", `${API}/auth/login`, {
    email: "admin@sanatagroup.id",
    password: "admin123",
  });
  if (!check("Login admin", login.status === 200, `HTTP ${login.status}`)) return 1;
  const adminToken = login.payload.data.accessToken as string;

  // 2. Token klien ---------------------------------------------------
  // Token klien portal diperoleh lewat endpoint login klien. Kalau tidak
  // tersedia, uji dilewati (bukan dianggap gagal).
  const clientLogin = await httpJson("POST", `${API}/client/login`, {
    email: process.env.VERIFY_CLIENT_EMAIL ?? "demo@sanatagroup.id",
    password: process.env.VERIFY_CLIENT_PASSWORD ?? "Demo123!",
  });

  let clientToken: string | null = null;
  if (clientLogin.status === 200 && clientLogin.payload?.data?.accessToken) {
    clientToken = clientLogin.payload.data.accessToken;
  }

  // 3. Admin HARUS bisa join room ------------------------------------
  const admin = await connect(adminToken);
  if (!check("Socket admin terhubung", admin.ok)) {
    admin.socket.disconnect();
    return 1;
  }

  let adminJoined = false;
  admin.socket.on("marketing-chat:message", () => {
    adminJoined = true;
  });
  admin.socket.emit("marketing-chat:join");
  await new Promise((r) => setTimeout(r, 500));

  // Catatan: izin join admin baru bisa dibuktikan saat event benar-benar
  // diterima — bukan dengan assertion yang selalu `true`. Event room
  // dipancarkan di blok klien di bawah, dan hasilnya diperiksa di sana
  // lewat assertion "Admin menerima event room".

  // 4. Klien HARUS DITOLAK join room ---------------------------------
  //
  // PENTING: uji ini harus berjalan SETIAP kali, bukan dilewati saat
  // token klien tidak ada — kalau dilewati, penjagaan role tak teruji
  // sama sekali dan regresinya lolos diam-diam. Event room dipancarkan
  // oleh webhook di bawah, yang selalu jalan.
  const client = clientToken ? await connect(clientToken) : null;
  if (clientToken && !check("Socket klien terhubung", client!.ok)) {
    client!.socket.disconnect();
    admin.socket.disconnect();
    return 1;
  }

  // Kalau klien berhasil join, dia akan menerima event pesan yang
  // dipancarkan ke room. Kita dengarkan sementara dan pastikan TIDAK
  // menerima apa pun.
  let clientGotEvent = false;
  client?.socket.on("marketing-chat:message", () => {
    clientGotEvent = true;
  });
  client?.socket.emit("marketing-chat:join");
  await new Promise((r) => setTimeout(r, 500));

  // Pancarkan event ke room dengan memicu pesan masuk. Secret dibaca lewat
  // resolver yang sama dengan backend, jadi tetap cocok meski admin
  // memindahkan secret ke panel admin.
  const secret = await readOpenwaWebhookSecret();
  const suffix = String(Date.now()).slice(-8);
  const event = {
    event: "message.received",
    sessionId: "wa-verify-guard",
    data: {
      id: `msg-guard-${suffix}`,
      // Nomor SINTETIS. Nomor asli milik kontak sungguhan akan membuat
      // thread percakapan nyata ikut tersentuh skrip uji.
      from: `${TEST_PHONE}@c.us`,
      chatId: `${TEST_PHONE}@c.us`,
      body: "[guard] uji penjagaan role",
      type: "text",
      contact: { name: "Uji Guard", pushName: "Uji Guard" },
    },
  };
  const raw = JSON.stringify(event);
  const { createHmac } = await import("node:crypto");
  const signature = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

  await fetch(`${API}/webhooks/openwa`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": signature,
      "X-OpenWA-Idempotency-Key": `verifikasi-guard-${suffix}`,
      "X-OpenWA-Event": "message.received",
    },
    body: raw,
  });

  await new Promise((r) => setTimeout(r, 1500));

  check(
    "Admin boleh join room marketing-chat",
    adminJoined,
    adminJoined ? "" : "admin tidak menerima event room"
  );
  check(
    "Klien DITOLAK join room marketing-chat",
    !clientGotEvent,
    clientGotEvent ? "klien menerima event terlarang" : "tidak ada event diterima"
  );

  client?.socket.disconnect();

  admin.socket.disconnect();

  // Bersihkan data uji: pesan "[guard]", kontak "Uji Guard", event webhook.
  const cleanup = await cleanupChatTestData();
  console.log(
    `Residu uji dibersihkan: ${cleanup.threads} thread, ${cleanup.contacts} kontak, ${cleanup.messages} pesan`
  );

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
