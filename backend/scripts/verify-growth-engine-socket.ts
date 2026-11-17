/**
 * Verifikasi realtime Socket.IO untuk Growth Engine.
 *
 * Menguji jalur yang tidak bisa dibuktikan lewat HTTP biasa:
 * 1. Koneksi Socket.IO dengan token admin berhasil.
 * 2. Event `growth-engine:join` puts join room `growth-engine`.
 * 3. Event `growth-engine:progress` benar-benar dipancarkan ke room
 *    saat satu kampanye dijalankan.
 * 4. Fase `campaign_started` dan `campaign_finished` diterima admin.
 *
 * Jalankan: `npx tsx scripts/verify-growth-engine-socket.ts`
 */

import { io, type Socket } from "socket.io-client";
const BASE = process.env.API_ORIGIN ?? "http://localhost:5000";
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

  socket.emit("growth-engine:join");
  // Beri waktu supaya server sempat memproses join room.
  await new Promise((r) => setTimeout(r, 400));

  // 3. Kumpulkan event progres --------------------------------------
  const phases: string[] = [];
  socket.on("growth-engine:progress", (payload: { phase?: string }) => {
    if (payload?.phase) phases.push(payload.phase);
  });

  // 4. Siapkan kampanye uji ----------------------------------------
  // Kanal sosmed dipakai supaya eksekusi selesai cepat tanpa butuh
  // perangkat WhatsApp yang tertaut.
  const created = await httpJson(
    "POST",
    `${API}/growth-engine/broadcast/campaigns`,
    {
      title: `Verifikasi realtime ${Date.now().toString().slice(-6)}`,
      campaignType: "SEO_SYNDICATION",
      channels: ["THREADS"],
      messageTemplate: "Halo {{full_name}}, info proyek dari {{company}}.",
      targetSeoUrl: "https://sanatagroup.id/proyek",
      anchorKeyword: "proyek konstruksi",
    },
    token
  );
  check("Kampanye uji dibuat", created.status === 201, `HTTP ${created.status}`);
  const campaignId = created.payload?.data?.id as string | undefined;

  // 5. Jalankan kampanye --------------------------------------------
  if (campaignId) {
    const run = await httpJson(
      "POST",
      `${API}/growth-engine/broadcast/campaigns/${campaignId}/run`,
      undefined,
      token
    );
    check(
      "Kampanye masuk antrean",
      run.status === 200,
      `HTTP ${run.status} ${JSON.stringify(run.payload?.data ?? {}).slice(0, 80)}`
    );
  }

  // 6. Tunggu progres sampai selesai --------------------------------
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (phases.includes("campaign_finished") || phases.includes("campaign_failed")) {
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  check(
    "Event growth-engine:progress diterima",
    phases.length > 0,
    phases.length ? phases.join(", ") : "tidak ada event dalam 30 detik"
  );
  check(
    "Fase campaign_started dipancarkan",
    phases.includes("campaign_started"),
    phases.join(", ")
  );
  check(
    "Fase campaign_finished dipancarkan",
    phases.includes("campaign_finished"),
    phases.join(", ")
  );

  // 7. Bersihkan ---------------------------------------------------
  if (campaignId) {
    const del = await httpJson(
      "DELETE",
      `${API}/growth-engine/broadcast/campaigns/${campaignId}`,
      undefined,
      token
    );
    check("Kampanye uji dihapus", del.status === 200, `HTTP ${del.status}`);
  }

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
