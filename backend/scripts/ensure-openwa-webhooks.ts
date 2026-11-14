/**
 * Pastikan setiap koneksi WhatsApp punya webhook OpenWA terdaftar.
 *
 * `ensureWebhookRegistered()` dipanggil dari `startSession()`. Koneksi yang
 * dibuat lewat quick-connect sudah punya webhook. Tapi koneksi yang sesi
 * OpenWA-nya dibuat di luar jalur itu (mis. sesi lama yang dibuat manual)
 * belum punya webhook — sehingga event masuk tidak pernah sampai.
 *
 * Skrip ini memanggil start session lewat backend sehingga webhook
 * terdaftar, lalu memverifikasi hasilnya di sisi OpenWA.
 *
 * Jalankan: cd backend && npx tsx scripts/ensure-openwa-webhooks.ts
 */

const BASE = process.env.PROBE_BASE_URL ?? "http://localhost:5000";
const OPENWA = process.env.OPENWA_BASE_URL ?? "http://localhost:2785";
const API_KEY = process.env.OPENWA_API_KEY ?? "";

async function call(
  path: string,
  opts: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers ?? {}),
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  const response = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const text = await response.text();
  let json: Record<string, unknown> = { raw: text };
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* biarkan mentah */
  }
  return { status: response.status, json };
}

async function main() {
  const login = await call("/api/auth/login", {
    method: "POST",
    body: { email: "admin@sanatagroup.id", password: "admin123" },
  });
  const token = (login.json.data as { accessToken?: string })?.accessToken;
  if (!token) {
    console.log("Login gagal:", JSON.stringify(login.json).slice(0, 300));
    process.exit(1);
  }

  const overview = await call("/api/broadcasts/connections", { token });
  const all = Array.isArray(overview.json.data)
    ? (overview.json.data as unknown[])
    : [];
  const rows = all.filter((raw) => {
    const c = raw as { channel?: string };
    return c.channel === "WHATSAPP";
  });

  console.log(`Koneksi WhatsApp: ${rows.length}`);

  for (const raw of rows) {
    const conn = raw as { id: string; accountKey: string; label: string };
    console.log(`\n[${conn.accountKey}] ${conn.label}`);

    // Start session lewat backend -> memicu ensureWebhookRegistered().
    const started = await call(
      `/api/broadcasts/connections/${conn.id}/session`,
      { method: "POST", token }
    );
    const data = started.json.data as Record<string, unknown> | undefined;
    const qr = data?.qrCodeDataUrl as string | null;
    console.log(
      `  start session -> ${started.status} | state=${String(data?.state)} ` +
        `| qr=${qr ? `ada (${qr.length} byte)` : "tidak ada"}`
    );

    // Verifikasi di sisi OpenWA.
    const hooks = await fetch(
      `${OPENWA}/api/sessions?name=${encodeURIComponent(conn.accountKey)}`,
      { headers: { "X-API-Key": API_KEY } }
    );
    const sessions = (await hooks.json()) as Array<{ id: string }>;
    const first = sessions[0];
    if (!first) {
      console.log("  session OpenWA tidak ditemukan");
      continue;
    }

    const listRes = await fetch(
      `${OPENWA}/api/sessions/${first.id}/webhooks`,
      { headers: { "X-API-Key": API_KEY } }
    );
    const list = (await listRes.json()) as Array<{ url: string; events: string[] }>;
    console.log(`  webhook: ${list.length} terdaftar`);
    for (const hook of list) {
      console.log(`    - ${hook.url} [${hook.events.join(", ")}]`);
    }
  }
}

main().catch((error) => {
  console.error("Gagal:", error);
  process.exit(1);
});
