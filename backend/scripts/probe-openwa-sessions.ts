/**
 * Baca ulang status session WhatsApp lewat backend dan bandingkan dengan DB.
 *
 * Dipakai untuk memastikan `ensureOpenwaSession()` benar-benar membuat session
 * OpenWA bila belum ada (accountKey hasil rename belum pernah dipakai).
 */

const BASE = process.env.PROBE_BASE_URL ?? "http://localhost:5000";

async function call(
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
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
    console.log("Login gagal:", JSON.stringify(login.json).slice(0, 400));
    process.exit(1);
  }

  const overview = await call("/api/broadcasts/connections", { token });
  // `listConnections` mengembalikan array datar (bukan objek berkey `connections`).
  const all = Array.isArray(overview.json.data)
    ? (overview.json.data as unknown[])
    : [];
  const rows = all.filter((raw) => {
    const c = raw as { channel?: string };
    return c.channel === "WHATSAPP";
  });
  console.log(`Koneksi total: ${all.length}, WhatsApp: ${rows.length}`);

  for (const raw of rows) {
    const conn = raw as {
      id: string;
      accountKey: string;
      label: string;
      status: string;
      statusMessage: string | null;
    };
    const session = await call(
      `/api/broadcasts/connections/${conn.id}/session`,
      { token }
    );
    const data = session.json.data as Record<string, unknown> | undefined;
    const qr = data?.qrCodeDataUrl as string | null;
    console.log(
      `\n[${conn.accountKey}] ${conn.label}\n` +
        `  db.status      : ${conn.status} — ${conn.statusMessage}\n` +
        `  session.state  : ${String(data?.state)}\n` +
        `  qr             : ${qr ? `PNG data URL (${qr.length} byte)` : "tidak ada"}\n` +
        `  pairingCode    : ${String(data?.pairingCode)}\n` +
        `  pesan          : ${String(data?.message)}`
    );
  }
}

main().catch((error) => {
  console.error("Gagal:", error);
  process.exit(1);
});
