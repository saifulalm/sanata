/**
 * Verifikasi realtime portal klien lintas role.
 *
 * Alur yang diuji:
 * 1. Klien & admin menyambung socket dan bergabung ke room proyek yang sama.
 * 2. Pesan dari klien → admin menerima `message:new`.
 * 3. Balasan admin via REST → klien menerima `message:new`.
 * 4. `typing:start` dari klien → admin menerima `typing:update`.
 * 5. `message:read` dari klien → admin menerima `message:read`.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-socket-realtime.ts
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

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  timeoutMs = 8000,
  predicate?: (payload: T) => boolean
): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      resolve(null);
    }, timeoutMs);
    function handler(payload: T) {
      // Broadcast `message:new` sampai ke SELURUH anggota room, termasuk
      // pengirimnya sendiri — tanpa penyaring, event pertama yang ditangkap
      // bisa jadi echo pesan sendiri, bukan pesan lawan bicara.
      if (predicate && !predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

async function main() {
  console.log(`\n=== Verifikasi realtime portal klien (lintas role) ===\n`);

  const clientLogin = await httpJson("POST", `${API}/client/login`, {
    email: CLIENT_EMAIL,
    password: CLIENT_PASSWORD,
  });
  if (!check("Login klien berhasil", clientLogin.status === 200, `status ${clientLogin.status}`)) {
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
  if (!check("Klien punya minimal 1 percakapan", conversations.length > 0, `${conversations.length}`)) {
    process.exitCode = 1;
    return;
  }
  const target = conversations[0];

  const clientSocket = await connectSocket(clientToken);
  const adminSocket = await connectSocket(adminToken);
  check("Dua socket handshake berhasil", true);

  // Kedua pihak bergabung ke room proyek yang sama.
  adminSocket.emit("join:project", { rabId: target.rabId });
  clientSocket.emit("join:project", { rabId: target.rabId });
  await new Promise((r) => setTimeout(r, 700));

  // --- 1. Pesan klien → admin ---------------------------------------------
  const marker = `[verify-realtime ${Date.now().toString(36)}]`;
  const adminSees = waitForEvent<{ message?: { content?: string; convId?: string } }>(
    adminSocket,
    "message:new",
    8000,
    (payload) => !!payload?.message?.content?.includes(marker)
  );
  clientSocket.emit("message:send", {
    convId: target.id,
    content: `${marker} pesan dari klien`,
  });
  const newToAdmin = await adminSees;
  check(
    "Admin menerima message:new dari klien",
    !!newToAdmin?.message?.content?.includes(marker),
    newToAdmin?.message?.content ?? "tidak ada event"
  );

  // --- 2. Balasan admin (REST) → klien ------------------------------------
  const adminMarker = `${marker} balasan dari admin`;
  const clientSees = waitForEvent<{ message?: { content?: string } }>(
    clientSocket,
    "message:new",
    8000,
    (payload) => !!payload?.message?.content?.includes(adminMarker)
  );
  const replyRes = await httpJson(
    "POST",
    `${API}/admin/conversations/${target.id}/messages`,
    { content: adminMarker },
    adminToken
  );
  check("Admin membalas lewat REST", replyRes.status === 200, `status ${replyRes.status}`);
  const newToClient = await clientSees;
  check(
    "Klien menerima message:new dari balasan admin",
    !!newToClient?.message?.content?.includes(adminMarker),
    newToClient?.message?.content ?? "tidak ada event"
  );

  // --- 3. Typing indicator --------------------------------------------------
  const typingSeen = waitForEvent<{ convId: string; isTyping: boolean }>(
    adminSocket,
    "typing:update"
  );
  clientSocket.emit("typing:start", { convId: target.id });
  const typing = await typingSeen;
  check(
    "Typing indicator sampai ke admin",
    typing?.convId === target.id && typing?.isTyping === true,
    typing ? `convId=${typing.convId}` : "tidak ada event typing:update"
  );

  // --- 4. Read receipt ------------------------------------------------------
  const readSeen = waitForEvent<{ messageId: string }>(adminSocket, "message:read");
  const msgs = await httpJson(
    "GET",
    `${API}/admin/conversations/${target.id}/messages?limit=50`,
    undefined,
    adminToken
  );
  const list: any[] = msgs.payload?.data?.messages ?? [];
  const adminMessage = [...list].reverse().find((m) => m.senderType !== "CLIENT");
  if (check("Ada pesan admin di riwayat", !!adminMessage)) {
    clientSocket.emit("message:read", { messageId: adminMessage.id });
    const read = await readSeen;
    check(
      "Read receipt sampai ke admin",
      read?.messageId === adminMessage.id,
      read ? `messageId=${read.messageId}` : "tidak ada event message:read"
    );
  }

  clientSocket.disconnect();
  adminSocket.disconnect();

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
