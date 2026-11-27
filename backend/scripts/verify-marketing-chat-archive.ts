/**
 * Verifikasi realtime arsip percakapan Marketing.
 *
 * Menguji event `marketing-chat:thread-archived` yang dipakai supaya panel
 * admin yang sedang terbuka ikut menghapus percakapan yang diarsipkan admin
 * lain — tanpa perlu refresh halaman.
 *
 * Skenario:
 * 1. Login admin dan koneksikan Socket.IO ke room `marketing-chat`.
 * 2. Ambil daftar thread aktif.
 * 3. Arsipkan satu thread lewat REST `DELETE /admin/marketing/chat/threads/:id`.
 * 4. Pastikan event realtime diterima dan memuat threadId yang benar.
 * 5. Pastikan thread tersebut hilang dari daftar thread.
 * 6. Pastikan thread terarsip tidak bisa dibuka lagi (404).
 *
 * Jalankan: `npx tsx scripts/verify-marketing-chat-archive.ts`
 *
 * Catatan: thread yang diarsipkan dikembalikan ke daftar aktif di akhir
 * skrip supaya data uji tidak hilang permanen.
 */

import { io, type Socket } from "socket.io-client";

const BASE = "http://localhost:5000";
const API = `${BASE}/api`;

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

async function main() {
  // 1. Login admin --------------------------------------------------
  const login = await httpJson("POST", `${API}/auth/login`, {
    email: "admin@sanatagroup.id",
    password: "admin123",
  });
  const token = login.payload?.data?.accessToken;
  if (!check("Login admin", Boolean(token))) return;

  // 2. Daftar thread aktif -------------------------------------------
  const list = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads?limit=10`,
    undefined,
    token
  );
  const threads: Array<{ id: string; contactName: string }> =
    list.payload?.data ?? [];
  if (!check("Daftar thread tidak kosong", threads.length > 0)) return;

  const target = threads[0];

  // 3. Koneksi Socket.IO + join room --------------------------------
  const socket: Socket = io(BASE, {
    auth: { token },
    transports: ["websocket", "polling"],
  });

  const archivedEvents: Array<{ threadId: string; contactName: string }> = [];
  socket.on("marketing-chat:thread-archived", (payload) => {
    archivedEvents.push(payload);
  });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timeout connect Socket.IO")), 15000);
    socket.on("connect", () => {
      clearTimeout(timer);
      socket.emit("marketing-chat:join");
      resolve();
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  check("Socket.IO terhubung", socket.connected);

  // Beri waktu room selesai di-join sebelum request arsip.
  await new Promise((r) => setTimeout(r, 800));

  // 4. Arsipkan thread lewat REST -------------------------------------
  const archived = await httpJson(
    "DELETE",
    `${API}/admin/marketing/chat/threads/${target.id}`,
    undefined,
    token
  );
  check(
    "DELETE thread balas 200",
    archived.status === 200,
    `status=${archived.status}`
  );

  // 5. Tunggu event realtime -----------------------------------------
  const deadline = Date.now() + 8000;
  while (archivedEvents.length === 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
  }

  check(
    "Event realtime thread-archived diterima",
    archivedEvents.length > 0,
    `jumlah=${archivedEvents.length}`
  );

  check(
    "Payload event menunjuk thread yang dihapus",
    archivedEvents[0]?.threadId === target.id,
    `event=${archivedEvents[0]?.threadId} target=${target.id}`
  );

  // 6. Thread hilang dari daftar -------------------------------------
  const listAfter = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads?limit=50`,
    undefined,
    token
  );
  const idsAfter: string[] = (listAfter.payload?.data ?? []).map(
    (t: { id: string }) => t.id
  );
  check(
    "Thread terhapus dari daftar",
    !idsAfter.includes(target.id)
  );

  // 7. Thread terarsip tidak bisa dibuka -----------------------------
  const messages = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/threads/${target.id}/messages`,
    undefined,
    token
  );
  check(
    "Thread terarsip tidak bisa dibuka (404)",
    messages.status === 404,
    `status=${messages.status}`
  );

  // 8. Ringkasan chat tidak menghitung thread terarsip ----------------
  const summary = await httpJson(
    "GET",
    `${API}/admin/marketing/chat/summary`,
    undefined,
    token
  );
  const summaryIds: string[] = (summary.payload?.data?.recentThreads ?? []).map(
    (t: { id: string }) => t.id
  );
  check(
    "Ringkasan chat tidak menampilkan thread terarsip",
    !summaryIds.includes(target.id)
  );

  socket.disconnect();

  // 9. Bersihkan: pulihkan thread supaya data asli utuh ---------------
  const { prisma } = await import("../src/lib/prisma");
  await prisma.marketingChatThread.update({
    where: { id: target.id },
    data: { archivedAt: null },
  });
  await prisma.$disconnect();

  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(
    `\nRingkasan: ${results.length - failed} lulus, ${failed} gagal. Thread uji dipulihkan.`
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
