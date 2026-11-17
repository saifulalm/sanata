/**
 * Verifikasi guard otorisasi Socket.IO tambahan (temuan code review).
 *
 * Menguji tiga hal yang sebelumnya tidak dijaga:
 * 1. Role `USER` (staff tanpa akses panel admin) TIDAK boleh masuk room
 *    proyek — sebelumnya semua token tanpa `type: "client"` dianggap
 *    `PROJECT_MANAGER` dan lolos ke room mana pun.
 * 2. Akses proyek yang sudah KEDALUARSA tidak boleh dipakai — sebelumnya
 *    socket hanya mengecek `status === "ACTIVE"`, padahal REST juga memfilter
 *    `expiresAt`.
 * 3. `typing:start` / `typing:stop` wajib melewati cek akses — sebelumnya
 *    `convId` apa pun bisa menyuntik indikator "s sedang mengetik" ke room
 *    proyek orang lain.
 *
 * Jalankan dari folder `backend`:
 *   npx tsx scripts/verify-client-socket-access.ts
 */

import { io, type Socket } from "socket.io-client";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
const API = `${BASE}/api`;

const prisma = new PrismaClient();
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
  body?: unknown
): Promise<{ status: number; payload: any }> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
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
      socket.close();
      reject(new Error("Handshake socket timeout"));
    }, 12000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      socket.close();
      reject(err);
    });
  });
}

/**
 * Tunggu event `error` dari socket.
 *
 * Broadcast room memakai `io.to(room).emit(...)` yang juga menyertakan
 * pengirim — jadi event pertama yang ditangkap bisa jadi milik sendiri.
 * Karena itu di sini kita hanya menunggu event `error` (dipancarkan langung
 * ke socket pemanggil), bukan broadcast room.
 */
function waitForSocketError(socket: Socket, timeoutMs = 5000): Promise<any | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      socket.off("error", handler);
      resolve(null);
    }, timeoutMs);
    const handler = (payload: any) => {
      clearTimeout(timer);
      socket.off("error", handler);
      resolve(payload);
    };
    socket.on("error", handler);
  });
}

async function main() {
  console.log(`\n=== Verifikasi guard akses Socket.IO (role, kedaluwarsa, typing) ===\n`);

  // --- Setup data uji ---------------------------------------------------
  const suffix = Date.now().toString(36);
  const userEmail = `verify-role-user-${suffix}@sanatagroup.id`;
  const userPassword = "VerifyRole#2026";

  const testUser = await prisma.user.create({
    data: {
      email: userEmail,
      name: "Uji Role USER",
      role: "USER",
      isActive: true,
      passwordHash: await bcrypt.hash(userPassword, 12),
    },
    select: { id: true },
  });

  // Klien uji: akses ke satu RAB, dengan `expiresAt` di masa depan supaya
  // bisa dipakai sebagai kasus "masih aktif".
  const clientEmail = `verify-role-client-${suffix}@sanatagroup.id`;
  const clientPassword = "VerifyClient#2026";
  const testClient = await prisma.client.create({
    data: {
      email: clientEmail,
      name: "Uji Klien Kedaluwarsa",
      passwordHash: await bcrypt.hash(clientPassword, 12),
      isActive: true,
    },
    select: { id: true },
  });

  // Cari RAB + percakapan milik klien demo untuk dipakai sebagai target.
  const demoAccess = await prisma.clientProjectAccess.findFirst({
    where: { client: { email: "demo@sanatagroup.id" }, status: "ACTIVE" },
    select: { rabId: true },
  });
  if (!demoAccess) throw new Error("Tidak ada akses proyek untuk klien demo");

  const conversation = await prisma.conversation.findUnique({
    where: { rabId: demoAccess.rabId },
    select: { id: true, rabId: true },
  });
  if (!conversation) throw new Error("Percakapan untuk RAB tidak ditemukan");

  // Akses kedaluwarsa: RAB yang sama, status ACTIVE, tapi `expiresAt` sudah
  // lewat — kondisi yang dulu lolos di socket tapi ditolak REST.
  await prisma.clientProjectAccess.create({
    data: {
      clientId: testClient.id,
      rabId: demoAccess.rabId,
      status: "ACTIVE",
      expiresAt: new Date(Date.now() - 60 * 60 * 1000),
    },
  });

  let userToken = "";
  let clientToken = "";

  try {
    // --- 1. Role USER tidak boleh masuk room proyek ----------------------
    const userLogin = await httpJson("POST", `${API}/auth/login`, {
      email: userEmail,
      password: userPassword,
    });
    userToken = userLogin.payload?.data?.accessToken ?? "";
    check(
      "Login user role USER berhasil (token terbit)",
      userLogin.status === 200 && !!userToken,
      `status ${userLogin.status}`
    );

    const userSocket = await connectSocket(userToken);
    const userErrorPromise = waitForSocketError(userSocket);
    userSocket.emit("join:project", { rabId: demoAccess.rabId });
    const userError = await userErrorPromise;
    check(
      "Role USER ditolak masuk room proyek",
      userError?.code === "FORBIDDEN",
      `code=${userError?.code ?? "tidak ada error"}`
    );
    userSocket.close();

    // --- 2. Klien dengan akses kedaluwarsa ditolak -----------------------
    const clientLogin = await httpJson("POST", `${API}/client/login`, {
      email: clientEmail,
      password: clientPassword,
    });
    clientToken = clientLogin.payload?.data?.accessToken ?? "";
    check(
      "Login klien uji berhasil",
      clientLogin.status === 200 && !!clientToken,
      `status ${clientLogin.status}`
    );

    const expiredSocket = await connectSocket(clientToken);
    const expiredErrorPromise = waitForSocketError(expiredSocket);
    expiredSocket.emit("join:project", { rabId: demoAccess.rabId });
    const expiredError = await expiredErrorPromise;
    check(
      "Akses proyek kedaluwarsa ditolak (selaras REST)",
      expiredError?.code === "FORBIDDEN",
      `code=${expiredError?.code ?? "tidak ada error"}`
    );
    expiredSocket.close();

    // --- 3. typing:start wajib cek akses --------------------------------
    const demoLogin = await httpJson("POST", `${API}/client/login`, {
      email: "demo@sanatagroup.id",
      password: "Demo123!",
    });
    const demoToken = demoLogin.payload?.data?.accessToken ?? "";
    const demoSocket = await connectSocket(demoToken);

    const typingErrorPromise = waitForSocketError(demoSocket);
    // Percakapan milik klien demo → aksesnya SAH, jadi pengujian ini harus
    // innocence: demo boleh emit typing tanpa error.
    demoSocket.emit("typing:start", { convId: conversation.id });
    const typingError = await typingErrorPromise;
    check(
      "Klien dengan akses sah tetap boleh emit typing (tidak false-positive)",
      typingError === null,
      typingError ? `code=${typingError.code}` : "tidak ada error, sesuai"
    );

    // Klien dengan akses kedaluwarsa: emit typing ke percakapan yang bukan
    // miliknya — harus ditolak.
    const expiredSocket2 = await connectSocket(clientToken);
    const typingErrorPromise2 = waitForSocketError(expiredSocket2);
    expiredSocket2.emit("typing:start", { convId: conversation.id });
    const typingError2 = await typingErrorPromise2;
    check(
      "typing:start dari klien tanpa akses ditolak",
      typingError2?.code === "FORBIDDEN",
      `code=${typingError2?.code ?? "tidak ada error"}`
    );
    expiredSocket2.close();
    demoSocket.close();

    // --- 4. Pesan reset lama dicabut saat token baru dibuat ---------------
    await httpJson("POST", `${API}/client/password/reset/request`, {
      email: clientEmail,
    });
    const afterFirst = await prisma.clientPasswordResetToken.count({
      where: { clientId: testClient.id, usedAt: null },
    });
    const firstToken = await prisma.clientPasswordResetToken.findFirst({
      where: { clientId: testClient.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });

    await httpJson("POST", `${API}/client/password/reset/request`, {
      email: clientEmail,
    });
    const afterSecond = await prisma.clientPasswordResetToken.count({
      where: { clientId: testClient.id, usedAt: null },
    });
    check(
      "Hanya satu token reset aktif setelah permintaan kedua",
      afterFirst === 1 && afterSecond === 1,
      `setelah pertama=${afterFirst} setelah kedua=${afterSecond}`
    );

    // Token lama harus benar-benar ditolak.
    const oldTokenUse = await httpJson(
      "POST",
      `${API}/client/password/reset/confirm`,
      { token: firstToken?.token ?? "tidak-ada", password: "VerifyLama#2026" }
    );
    check(
      "Token reset lama tidak lagi bisa dipakai",
      oldTokenUse.status === 400,
      `status ${oldTokenUse.status} ${oldTokenUse.payload?.message ?? ""}`
    );
  } finally {
    // Bersihkan data uji.
    await prisma.clientPasswordResetToken.deleteMany({
      where: { clientId: testClient.id },
    });
    await prisma.clientProjectAccess.deleteMany({
      where: { clientId: testClient.id },
    });
    await prisma.client.delete({ where: { id: testClient.id } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: testUser.id } }).catch(() => undefined);
    await prisma.$disconnect();
  }

  const failed = results.filter((r) => r.status === "FAIL");
  console.log(`\n=== Ringkasan: ${results.length - failed.length}/${results.length} PASS ===`);
  if (failed.length > 0) {
    console.log("Gagal:");
    failed.forEach((f) => console.log(`  - ${f.name} ${f.detail}`));
    process.exitCode = 1;
  }
}

main().catch(async (err) => {
  console.error("Error menjalankan verifikasi:", err);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = 1;
});
