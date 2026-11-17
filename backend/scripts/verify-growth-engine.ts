/**
 * Verifikasi end-to-end endpoint Growth Engine.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-growth-engine.ts
 *
 * Menguji:
 *  1. Login admin -> token
 *  2. GET  /api/growth-engine/accounts/whatsapp-status
 *  3. POST /api/growth-engine/accounts        (buat akun uji)
 *  4. GET  /api/growth-engine/accounts
 *  5. PATCH /api/growth-engine/accounts/:id
 *  6. GET  /api/growth-engine/radar/trends
 *  7. GET  /api/growth-engine/radar/leads
 *  8. POST /api/growth-engine/broadcast/campaigns
 *  9. GET  /api/growth-engine/broadcast/campaigns
 * 10. GET  /api/growth-engine/broadcast/campaigns/:id
 * 11. GET  /api/growth-engine/broadcast/logs
 * 12. POST /api/growth-engine/broadcast/template-preview
 * 13. DELETE /api/growth-engine/accounts/:id (bersihkan)
 */

const BASE = process.env.API_BASE ?? "http://localhost:5000/api";

interface ApiResult {
  status: number;
  body: any;
}

async function call(
  path: string,
  token: string | null,
  method: string,
  payload?: unknown
): Promise<ApiResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 300);
  }
  return { status: res.status, body };
}

function summarize(result: ApiResult): string {
  const json = result.body as any;
  const detail =
    json?.message ??
    json?.error ??
    (Array.isArray(json?.data) ? `data[${json.data.length}]` : undefined) ??
    (json?.data ? "data object" : undefined) ??
    JSON.stringify(json).slice(0, 160);
  return `${result.status} ${detail}`;
}

async function main() {
  const login = await call("/auth/login", null, "POST", {
    email: process.env.ADMIN_EMAIL ?? "admin@sanatagroup.id",
    password: process.env.ADMIN_PASSWORD ?? "admin123",
  });

  if (!login.body?.success) {
    console.log("LOGIN GAGAL:", JSON.stringify(login.body));
    process.exit(1);
  }
  const token = login.body.data.accessToken as string;
  console.log("LOGIN OK");

  const results: Array<[string, ApiResult]> = [];

  // 1. Status WhatsApp
  results.push([
    "GET /growth-engine/accounts/whatsapp-status",
    await call("/growth-engine/accounts/whatsapp-status", token, "GET"),
  ]);

  // 2. Buat akun uji
  const createAccount = await call("/growth-engine/accounts", token, "POST", {
    platform: "THREADS",
    username: `verify_ge_${Date.now().toString().slice(-8)}`,
    label: "Akun verifikasi Growth Engine",
    authType: "PRIVATE_COOKIE",
    credentials: { sessionid: "dummy", csrftoken: "dummy" },
  });
  results.push(["POST /growth-engine/accounts", createAccount]);

  const accountId = createAccount.body?.data?.id as string | undefined;

  // 3. Daftar akun
  results.push([
    "GET /growth-engine/accounts",
    await call("/growth-engine/accounts", token, "GET"),
  ]);

  // 4. Detail akun
  if (accountId) {
    results.push([
      "GET /growth-engine/accounts/:id",
      await call(`/growth-engine/accounts/${accountId}`, token, "GET"),
    ]);

    // 5. Update akun
    results.push([
      "PATCH /growth-engine/accounts/:id",
      await call(`/growth-engine/accounts/${accountId}`, token, "PATCH", {
        label: "Akun verifikasi (diperbarui)",
      }),
    ]);
  }

  // 6-7. Radar
  results.push([
    "GET /growth-engine/radar/trends",
    await call("/growth-engine/radar/trends", token, "GET"),
  ]);
  results.push([
    "GET /growth-engine/radar/leads",
    await call("/growth-engine/radar/leads", token, "GET"),
  ]);

  // 8. Buat kampanye
  const createCampaign = await call("/growth-engine/broadcast/campaigns", token, "POST", {
    title: `Kampanye verifikasi ${Date.now().toString().slice(-6)}`,
    campaignType: "SEO_SYNDICATION",
    channels: ["THREADS"],
    messageTemplate: "Halo {{full_name}}, info proyek dari {{company}}.",
    targetSeoUrl: "https://sanatagroup.id/proyek",
    anchorKeyword: "proyek konstruksi",
  });
  results.push(["POST /growth-engine/broadcast/campaigns", createCampaign]);
  const campaignId = createCampaign.body?.data?.id as string | undefined;

  // 9. Daftar kampanye
  results.push([
    "GET /growth-engine/broadcast/campaigns",
    await call("/growth-engine/broadcast/campaigns", token, "GET"),
  ]);

  // 10. Detail kampanye
  if (campaignId) {
    results.push([
      "GET /growth-engine/broadcast/campaigns/:id",
      await call(`/growth-engine/broadcast/campaigns/${campaignId}`, token, "GET"),
    ]);
  }

  // 11. Log broadcast
  results.push([
    "GET /growth-engine/broadcast/logs",
    await call("/growth-engine/broadcast/logs", token, "GET"),
  ]);

  // 12. Preview template
  results.push([
    "POST /growth-engine/broadcast/template-preview",
    await call("/growth-engine/broadcast/template-preview", token, "POST", {
      template: "Halo {{full_name}}, info dari {{company}}.",
      variables: { full_name: "Budi", company: "Sanata" },
    }),
  ]);

  // 13. Bersihkan
  if (accountId) {
    results.push([
      "DELETE /growth-engine/accounts/:id",
      await call(`/growth-engine/accounts/${accountId}`, token, "DELETE"),
    ]);
  }
  if (campaignId) {
    results.push([
      "DELETE /growth-engine/broadcast/campaigns/:id",
      await call(`/growth-engine/broadcast/campaigns/${campaignId}`, token, "DELETE"),
    ]);
  }

  console.log("\n=== HASIL VERIFIKASI ===");
  for (const [label, result] of results) {
    console.log(`${label.padEnd(48)} ${summarize(result)}`);
  }

  const gagal = results.filter(
    ([, result]) => result.status >= 400 || result.status === 0
  );
  console.log(
    `\nRingkasan: ${results.length - gagal.length}/${results.length} endpoint sehat`
  );
}

main().catch((error) => {
  console.error("ERROR:", error);
  process.exit(1);
});
