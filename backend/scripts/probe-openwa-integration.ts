/**
 * Uji end-to-end integrasi OpenWA lewat backend Sanata.
 *
 * Alur:
 * 1. Login admin → ambil access token.
 * 2. GET /gateway/health → cek backend bisa menghubungi OpenWA.
 * 3. POST /api/broadcasts/connections/whatsapp/quick-connect → buat koneksi
 *    WhatsApp (session OpenWA + auto-register webhook).
 * 4. GET session → pastikan QR / status terbaca.
 * 5. Cek daftar webhook di sisi OpenWA.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-openwa-integration.ts
 */

const BASE = process.env.PROBE_BASE_URL ?? "http://localhost:5000";

type Json = Record<string, unknown>;

async function call(
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Json }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  const response = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const text = await response.text();
  let json: Json = { raw: text };
  try {
    json = JSON.parse(text) as Json;
  } catch {
    /* biarkan mentah */
  }
  return { status: response.status, json };
}

function show(label: string, value: unknown) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 1).slice(0, 900);
  console.log(`--- ${label} ---\n${text}\n`);
}

async function main() {
  // 1. Login
  const login = await call("/api/auth/login", {
    method: "POST",
    body: { email: "admin@sanatagroup.id", password: "admin123" },
  });
  const data = login.json.data as { accessToken?: string } | undefined;
  const token = data?.accessToken;
  if (!token) {
    show("LOGIN GAGAL", login.json);
    process.exit(1);
  }
  console.log("Login admin: OK");

  // 2. Health gateway
  const health = await call("/gateway/health", { token });
  show(`GET /gateway/health -> ${health.status}`, health.json);

  // 3. Quick connect WhatsApp
  const quick = await call(
    "/api/broadcasts/connections/whatsapp/quick-connect",
    {
      method: "POST",
      token,
      body: {
        label: `Uji OpenWA ${Date.now().toString().slice(-5)}`,
        senderIdentity: null,
        isPrimary: false,
      },
    }
  );
  show(`POST quick-connect -> ${quick.status}`, quick.json);

  const conn = quick.json.data as { id?: string; accountKey?: string } | undefined;
  if (!conn?.id) {
    console.log("Quick connect gagal — hentikan.");
    process.exit(1);
  }
  console.log(`Koneksi dibuat: id=${conn.id} accountKey=${conn.accountKey}`);

  // 4. Baca session (QR / status)
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const session = await call(
    `/api/broadcasts/connections/${conn.id}/session`,
    { token }
  );
  const sessionData = session.json.data as Record<string, unknown> | undefined;
  const qr = sessionData?.qrCodeDataUrl as string | null;
  console.log(
    `GET session -> ${session.status} | state=${String(sessionData?.state)} ` +
      `| qr=${qr ? `PNG ${qr.length} byte` : "tidak ada"} ` +
      `| pairing=${String(sessionData?.pairingCode)} ` +
      `| pesan=${String(sessionData?.message)}`
  );

  // 5. Daftar webhook di sisi OpenWA
  const hooks = await call(`/api/broadcasts/connections/${conn.id}/session`, {
    token,
  });
  show(`GET session (detail) -> ${hooks.status}`, hooks.json);

  console.log("\nSelesai.");
}

main().catch((error) => {
  console.error("Probe gagal:", error);
  process.exit(1);
});
