/**
 * Verifikasi notifikasi realtime portal klien.
 *
 * Alur yang diuji:
 * 1. Klien login dan menyambung socket.
 * 2. Klien bergabung ke room notifikasi pribadhanya (`client:notifications:join`).
 * 3. Admin mengirim pesan lewat REST ke percakapan klien.
 * 4. Klien harus menerima event `client:notification` yang memuat judul pesan.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-notification.ts
 */

import { io, type Socket } from "socket.io-client";

const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
const API = `${BASE}/api`;

const CLIENT_EMAIL = "demo@sanatagroup.id";
const CLIENT_PASSWORD = "Demo123!";
const ADMIN_EMAIL = "admin@sanatagroup.id";
const ADMIN_PASSWORD = "admin123";

const results: Array<{ status: string; name: string; detail: string }> = [];

function check(name: string, condition: boolean, detail = ""): boolean {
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
  let payload: any = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  return { status: res.status, payload };
}

/** Sambungkan socket dan tunggu handshake selesai. */
function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: false,
      timeout: 10000,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error("Timeout saat handshake Socket.IO"));
    }, 12000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(err);
    });
  });
}

/** Tunggu event tertentu dari socket. */
function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  timeoutMs = 8000
): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve(null);
    }, timeoutMs);
    function handler(payload: T) {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

async function main() {
  console.log(`\n=== Verifikasi notifikasi realtime portal klien ===\n`);

  const clientLogin = await httpJson("POST", `${API}/client/login`, {
    email: CLIENT_EMAIL,
    password: CLIENT_PASSWORD,
  });
  if (
    !check("Login klien berhasil", clientLogin.status === 200, `status ${clientLogin.status}`)
  ) {
    process.exitCode = 1;
    return;
  }
  const clientToken = clientLogin.payload.data.accessToken;

  const adminLogin = await httpJson("POST", `${API}/auth/login`, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  if (!check("Login admin berhasil", adminLogin.status === 200, `status ${adminLogin.status}`)) {
    process.exitCode = 1;
    return;
  }
  const adminToken = adminLogin.payload.data.accessToken;

  const convList = await httpJson(
    "GET",
    `${API}/client/conversations`,
    undefined,
    clientToken
  );
  const conversations: Array<{ id: string; rabId: string }> = convList.payload?.data ?? [];
  if (
    !check("Klien punya minimal 1 percakapan", conversations.length > 0, `${conversations.length} percakapan`)
  ) {
    process.exitCode = 1;
    return;
  }
  const target = conversations[0];

  const clientSocket = await connectSocket(clientToken);
  check("Socket klien handshake berhasil", true);

  // Klien bergabung ke room notifikasi pribadhanya.
  clientSocket.emit("client:notifications:join");
  await new Promise((r) => setTimeout(r, 600));

  const notifPromise = waitForEvent<{
    id: string;
    type: string;
    title: string;
    message: string;
    link?: string | null;
    rabId?: string | null;
    createdAt: string;
  }>(clientSocket, "client:notification");

  const marker = `[verify-notif ${Date.now().toString(36)}]`;
  const sendRes = await httpJson(
    "POST",
    `${API}/admin/conversations/${target.id}/messages`,
    { content: `${marker} pesan uji notifikasi realtime` },
    adminToken
  );
  check("Admin mengirim pesan uji", sendRes.status === 200, `status ${sendRes.status}`);

  const notif = await notifPromise;
  check(
    "Klien menerima event client:notification",
    !!notif,
    notif ? `title=${notif.title}` : "tidak ada event client:notification"
  );
  check(
    "Payload notifikasi memuat judul & isi pesan",
    !!notif?.title && !!notif?.message && notif.message.includes(marker),
    notif ? `message=${notif.message}` : "-"
  );
  check(
    "Room notifikasi bersifat privat (rabId sesuai)",
    !!notif && notif.rabId === target.rabId,
    notif ? `rabId=${notif.rabId}` : "-"
  );

  clientSocket.disconnect();

  const failed = results.filter((r) => r.status === "FAIL");
  console.log(`\n=== Ringkasan: ${results.length - failed.length}/${results.length} PASS ===`);
  if (failed.length > 0) {
    console.log("Gagal:");
    failed.forEach((f) => console.log(`  - ${f.name} ${f.detail}`));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Error menjalankan verifikasi:", err);
  process.exitCode = 1;
});
