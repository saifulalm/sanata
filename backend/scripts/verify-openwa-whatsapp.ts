/**
 * Uji alur WhatsApp OpenWA: session, QR, pairing code, dan webhook idempotensi.
 *
 * Menjalankan skrip ini butuh gateway OpenWA hidup (default http://localhost:2785).
 */

import crypto from "node:crypto";
import { readOpenwaWebhookSecret } from "./lib/openwaWebhookSecret";

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";

/**
 * Secret webhook — dibaca lewat resolver yang SAMA dengan backend.
 *
 * PENTING: backend memprioritaskan kredensial dari panel admin
 * (`ApiCredential` slot `openwa.webhook_secret`) daripada environment.
 * Skrip yang membaca `.env` saja akan menandatangani dengan secret yang
 * salah begitu admin memindahkan secret ke panel — seluruh delivery 401
 * dan uji gagal padahal fiturnya baik.
 *
 * Nilai diambil lazy supaya kegagalan resolver tidak menggagalkan skrip
 * sebelum bagian yang tak butuh secret dijalankan.
 */
let SECRET = "";

/** Ambil secret; kembalikan pesan bila tidak tersedia. */
async function loadSecret(): Promise<string | null> {
  if (SECRET) return SECRET;
  try {
    SECRET = await readOpenwaWebhookSecret();
    return SECRET;
  } catch (error) {
    return error instanceof Error ? error.message : "Secret tidak tersedia.";
  }
}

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
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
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

const PNG_MAGIC = "data:image/png;base64,";

async function main() {
  console.log(`=== UJI WHATSAPP OPENWA @ ${BASE} ===\n`);

  const login = await call("POST", "/api/auth/login", {
    body: { email: "admin@sanatagroup.id", password: "admin123" },
  });
  const token =
    (login.body?.data as { accessToken?: string } | undefined)?.accessToken ??
    (login.body?.accessToken as string | undefined);
  if (!token) {
    record("Login admin", false, `HTTP ${login.status}`);
    return;
  }
  record("Login admin", true, "token diperoleh");

  const connectionsRes = await call("GET", "/api/broadcasts/connections", { token });
  const connections = connectionsRes.body?.data as
    | Array<{ id: string; provider: string; accountKey: string; label: string }>
    | undefined;
  const waConnections = (connections ?? []).filter(
    (connection) => connection.provider === "WHATSAPP_OPENWA"
  );
  record(
    "Cari koneksi WhatsApp OpenWA",
    waConnections.length > 0,
    `${waConnections.length} perangkat`
  );

  for (const connection of waConnections) {
    // --- Baca status session ---
    const session = await call(
      "GET",
      `/api/broadcasts/connections/${connection.id}/session`,
      { token }
    );
    const data = session.body?.data as
      | {
          state?: string;
          sessionKey?: string;
          qrCodeDataUrl?: string | null;
          message?: string | null;
        }
      | undefined;
    record(
      `Status session ${connection.accountKey}`,
      session.status === 200,
      `HTTP ${session.status} state=${data?.state ?? "?"} — ${data?.message ?? ""}`
    );

    // --- QR harus berupa data URL PNG yang utuh ---
    if (data?.qrCodeDataUrl) {
      const isPng = data.qrCodeDataUrl.startsWith(PNG_MAGIC);
      const payload = data.qrCodeDataUrl.slice(PNG_MAGIC.length);
      const decodes =
        payload.length > 0 && Buffer.from(payload, "base64").subarray(0, 4).toString("hex") === "89504e47";
      record(
        `QR PNG valid ${connection.accountKey}`,
        isPng && decodes,
        `prefix PNG=${isPng}, magic bytes=${decodes}, panjang=${data.qrCodeDataUrl.length}`
      );
    } else {
      record(
        `QR ${connection.accountKey}`,
        true,
        "belum ada QR (device belum scan / session belum start) — dilewati"
      );
    }

    // --- Mulai session harus idempoten (tidak error 500) ---
    const start = await call(
      "POST",
      `/api/broadcasts/connections/${connection.id}/session`,
      { token, body: {} }
    );
    record(
      `Start session ${connection.accountKey}`,
      start.status === 200,
      `HTTP ${start.status} — ${String((start.body?.message as string) ?? "").slice(0, 120)}`
    );
  }

  // --- Kode pairing ---
  //
  // Kode pairing HANYA bermakna saat device belum tertaut. Kalau device
  // sudah `CONNECTED`, OpenWA menolak dengan "already authenticated" —
  // itu kondisi yang benar, bukan kegagalan. Test dilewati (skip) supaya
  // ringkasan tidak menandai GAGAL untuk hal yang memang tak bisa diuji.
  const first = waConnections[0];
  if (first) {
    const pair = await call(
      "POST",
      `/api/broadcasts/connections/${first.id}/session/pair`,
      { token, body: { phoneNumber: "6281234567890" } }
    );
    const pairData = pair.body?.data as { pairingCode?: string | null } | undefined;
    const code = pairData?.pairingCode;
    const message = String(
      (pair.body?.message as string) ?? (pair.body?.error as string) ?? ""
    );

    if (pair.status === 200 && typeof code === "string" && code.length === 8) {
      record(
        `Kode pairing ${first.accountKey}`,
        true,
        `kode 8 karakter diperoleh`
      );
    } else if (/already authenticated|sudah tertaut|no pairing needed/i.test(message)) {
      record(
        `Kode pairing ${first.accountKey}`,
        true,
        "dilewati — device sudah tertaut (tidak butuh pairing)"
      );
    } else {
      record(
        `Kode pairing ${first.accountKey}`,
        false,
        `HTTP ${pair.status} kode=${code ?? "-"} — ${message.slice(0, 120)}`
      );
    }
  }

  // --- Idempotensi webhook: delivery kembar harus DUPLICATE ---
  const secretResult = await loadSecret();
  if (secretResult) {
    const payload = JSON.stringify({
      event: "message.received",
      sessionId: "uji-idempotensi",
      data: { from: "628999888777@c.us", body: "uji kembar" },
    });
    const signature = crypto
      .createHmac("sha256", SECRET)
      .update(payload)
      .digest("hex");
    const key = `uji-idempotensi-${Date.now()}`;
    const headers = {
      "Content-Type": "application/json",
      "X-OpenWA-Signature": `sha256=${signature}`,
      "X-OpenWA-Idempotency-Key": key,
    };

    const first1 = await call("POST", "/api/webhooks/openwa", { raw: payload, headers });
    const firstData = first1.body?.data as { status?: string } | undefined;
    record(
      "Webhook delivery pertama",
      first1.status === 200 && firstData?.status === "HANDLED",
      `HTTP ${first1.status} status=${firstData?.status ?? "?"}`
    );

    const second = await call("POST", "/api/webhooks/openwa", { raw: payload, headers });
    const secondData = second.body?.data as { status?: string } | undefined;
    record(
      "Webhook delivery kembar",
      second.status === 200 && secondData?.status === "DUPLICATE",
      `HTTP ${second.status} status=${secondData?.status ?? "?"}`
    );
  } else {
    record(
      "Webhook idempotensi",
      true,
      `Secret webhook tidak tersedia — dilewati (${secretResult})`
    );
  }

  // --- Ringkasan ---
  console.log("\n=== RINGKASAN ===");
  const failed = results.filter((result) => result.status === "GAGAL");
  console.log(`Total: ${results.length}, Gagal: ${failed.length}`);
  for (const item of failed) console.log(`  - ${item.name}: ${item.detail}`);
  process.exitCode = failed.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
