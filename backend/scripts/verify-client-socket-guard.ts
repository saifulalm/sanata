/**
 * Verifikasi guard otorisasi + counter unread + room typing indicator.
 *
 * Uji yang dilakukan:
 * 1. Guard `join:project` — klien yang tidak punya akses harus DITOLAK.
 * 2. Guard `message:send` — klien tidak boleh mengirim ke percakapan asing.
 * 3. Typing indicator — broadcast harus sampai ke room `project:<rabId>`.
 * 4. Counter unread — `unreadClientCount` naik saat PM kirim, turun saat
 *    klien membaca.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-socket-guard.ts
 */

import { io, type Socket } from "socket.io-client";

const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
const API = `${BASE}/api`;
const RUN_SUFFIX = Date.now().toString(36);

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
  timeoutMs = 6000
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
  console.log(`\n=== Verifikasi guard Socket.IO portal klien (${RUN_SUFFIX}) ===\n`);

  // --- Login -----------------------------------------------------------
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

  // --- Ambil percakapan milik klien ------------------------------------
  const convList = await httpJson("GET", `${API}/client/conversations`, undefined, clientToken);
  const conversations: Array<{ id: string; rabId: string }> = convList.payload?.data ?? [];
  if (!check("Klien punya minimal 1 percakapan", conversations.length > 0, `${conversations.length} percakapan`)) {
    process.exitCode = 1;
    return;
  }
  const target = conversations[0];

  const clientSocket = await connectSocket(clientToken);
  const adminSocket = await connectSocket(adminToken);
  check("Dua socket berhasil handshake", true);

  // ======================================================================
  // Uji 1 — Guard join:project
  // ======================================================================
  const foreignRabId = `verify-guard-rab-${RUN_SUFFIX}`;
  const joinErrorPromise = waitForEvent<{ code: string; message: string }>(
    clientSocket,
    "error"
  );
  clientSocket.emit("join:project", { rabId: foreignRabId });

  // Kalau guard bekerja, error FORBIDDEN harus datang.
  const joinError = await joinErrorPromise;
  check(
    "Guard join:project menolak rabId asing",
    joinError?.code === "FORBIDDEN",
    joinError ? `code=${joinError.code}` : "tidak ada event error (room sempat diterima)"
  );

  // Klien yang ditolak tidak boleh bisa mengirim pesan lewat room itu.
  const sendErrorPromise = waitForEvent<{ code: string }>(clientSocket, "error");
  clientSocket.emit("message:send", {
    convId: `verify-guard-conv-${RUN_SUFFIX}`,
    content: "percobaan menembak guard",
  });
  const sendError = await sendErrorPromise;
  check(
    "Guard message:send menolak convId asing",
    sendError?.code === "FORBIDDEN" || sendError?.code === "NOT_FOUND",
    sendError ? `code=${sendError.code}` : "tidak ada event error"
  );

  // ======================================================================
  // Uji 2 — Typing indicator mencapai room proyek yang benar
  // ======================================================================
  adminSocket.emit("join:project", { rabId: target.rabId });
  // Beri waktu admin masuk room.
  await new Promise((r) => setTimeout(r, 500));

  const typingPromise = waitForEvent<{ convId: string; isTyping: boolean }>(
    adminSocket,
    "typing:update"
  );
  clientSocket.emit("join:project", { rabId: target.rabId });
  await new Promise((r) => setTimeout(r, 400));
  clientSocket.emit("typing:start", { convId: target.id });

  const typing = await typingPromise;
  check(
    "Typing indicator sampai ke room project:<rabId>",
    typing?.convId === target.id && typing?.isTyping === true,
    typing ? `convId=${typing.convId} isTyping=${typing.isTyping}` : "tidak ada event typing:update"
  );

  // ======================================================================
  // Uji 3 — Counter unreadClientCount naik saat PM mengirim pesan
  // ======================================================================
  const beforeConv = await httpJson(
    "GET",
    `${API}/admin/conversations/${target.id}`,
    undefined,
    adminToken
  );
  const beforeUnread = beforeConv.payload?.data?.conversation?.unreadClientCount ?? 0;

  const sendRes = await httpJson(
    "POST",
    `${API}/admin/conversations/${target.id}/messages`,
    { content: `[verify-guard ${RUN_SUFFIX}] pesan uji counter` },
    adminToken
  );
  check("PM mengirim pesan uji", sendRes.status === 200, `status ${sendRes.status}`);

  const afterConv = await httpJson(
    "GET",
    `${API}/admin/conversations/${target.id}`,
    undefined,
    adminToken
  );
  const afterUnread = afterConv.payload?.data?.conversation?.unreadClientCount ?? 0;
  check(
    "unreadClientCount naik 1 setelah PM kirim",
    afterUnread === beforeUnread + 1,
    `${beforeUnread} → ${afterUnread}`
  );

  // Klien membaca pesan PM → unreadClientCount harus turun 1.
  //
  // Pesan diambil lewat endpoint ADMIN, bukan endpoint klien. Endpoint
  // klien (`GET /client/conversations/:id/messages`) otomatis menandai pesan
  // sebagai dibaca dan mereset `unreadClientCount` ke 0 — kalau diambil dari
  // sana, counter sudah bernilai 0 sebelum event socket sempat diproses
  // dan pengukuran tidak bermakna.
  const msgs = await httpJson(
    "GET",
    `${API}/admin/conversations/${target.id}/messages?limit=50`,
    undefined,
    adminToken
  );
  const list: any[] = msgs.payload?.data?.messages ?? [];
  const pmMessage = [...list].reverse().find((m) => m.senderType !== "CLIENT");
  check("Ada pesan PM di riwayat", !!pmMessage);

  if (pmMessage) {
    const readPromise = waitForEvent<{ messageId: string }>(adminSocket, "message:read");
    clientSocket.emit("message:read", { messageId: pmMessage.id });
    const readEvent = await readPromise;
    check(
      "Read receipt sampai ke room",
      readEvent?.messageId === pmMessage.id,
      readEvent ? `messageId=${readEvent.messageId}` : "tidak ada event message:read"
    );

    await new Promise((r) => setTimeout(r, 400));
    const afterRead = await httpJson(
      "GET",
      `${API}/admin/conversations/${target.id}`,
      undefined,
      adminToken
    );
    const unreadAfterRead = afterRead.payload?.data?.conversation?.unreadClientCount ?? 0;
    check(
      "unreadClientCount turun 1 setelah klien membaca",
      unreadAfterRead === afterUnread - 1,
      `${afterUnread} → ${unreadAfterRead}`
    );
  }

  // ======================================================================
  // Uji 4 — Pesan tolak tidak boleh tersimpan
  // ======================================================================
  const foreignConvId = `verify-guard-conv-${RUN_SUFFIX}`;
  const foreignCheck = await httpJson(
    "GET",
    `${API}/client/conversations/${foreignConvId}/messages`,
    undefined,
    clientToken
  );
  check(
    "Percakapan asing tidak dapat dibaca",
    foreignCheck.status !== 200,
    `status ${foreignCheck.status}`
  );

  clientSocket.disconnect();
  adminSocket.disconnect();

  // --- Ringkasan --------------------------------------------------------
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
