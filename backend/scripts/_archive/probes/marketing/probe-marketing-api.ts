/**
 * Smoke test seluruh endpoint modul Marketing.
 *
 * Tujuannya: menemukan blocker nyata (404/500/422) di tiap menu Marketing
 * supaya perbaikan dibuat berdasarkan gejala, bukan tebakan.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-marketing-api.ts
 */

const BASE = process.env.PROBE_BASE_URL ?? "http://localhost:5000";
const EMAIL = process.env.PROBE_EMAIL ?? "admin@sanatagroup.id";
const PASSWORD = process.env.PROBE_PASSWORD ?? "admin123";

let token = "";

async function call(
  path: string,
  opts: { method?: string; body?: unknown; auth?: boolean } = {}
): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* biarkan mentah */
  }
  return { status: res.status, body };
}

function ringkas(body: any): string {
  if (body && typeof body === "object") {
    if (Array.isArray(body.data)) return `data[${body.data.length}]`;
    if (body.data && typeof body.data === "object") return `data{${Object.keys(body.data).slice(0, 6).join(",")}}`;
    if (body.message) return String(body.message).slice(0, 120);
    if (body.errors) return JSON.stringify(body.errors).slice(0, 160);
  }
  return String(body).slice(0, 120);
}

async function main() {
  const login = await call("/api/auth/login", {
    method: "POST",
    auth: false,
    body: { email: EMAIL, password: PASSWORD },
  });
  token = login.body?.data?.accessToken ?? "";
  if (!token) {
    console.log("LOGIN GAGAL:", JSON.stringify(login.body).slice(0, 300));
    process.exit(1);
  }
  console.log("login OK\n");

  const probes: Array<[string, string, string?]> = [
    ["GET", "/api/admin/marketing/contacts?page=1&limit=5"],
    ["GET", "/api/admin/marketing/campaigns?page=1&limit=5"],
    ["GET", "/api/admin/marketing/templates?page=1&limit=5"],
    ["GET", "/api/admin/marketing/offers?page=1&limit=5"],
    ["GET", "/api/admin/marketing/broadcast-lists?page=1&limit=5"],
    ["GET", "/api/admin/marketing/analytics"],
    ["GET", "/api/broadcasts/connections"],
    ["GET", "/api/broadcasts/contacts?page=1&limit=5"],
    ["GET", "/api/gateway/health"],
    ["GET", "/api/webhooks/openwa/events?limit=5"],
    ["GET", "/api/social/callbacks"],
  ];

  for (const [method, path] of probes) {
    const res = await call(path);
    const flag = res.status < 400 ? "OK  " : "FAIL";
    console.log(`${flag} ${res.status} ${method} ${path} — ${ringkas(res.body)}`);
  }

  // Detail kampanye pertama (route dengan :id)
  const campaigns = await call("/api/admin/marketing/campaigns?page=1&limit=1");
  const first = campaigns.body?.data?.[0];
  if (first?.id) {
    const detail = await call(`/api/admin/marketing/campaigns/${first.id}`);
    console.log(`${detail.status < 400 ? "OK  " : "FAIL"} ${detail.status} GET /api/admin/marketing/campaigns/:id — ${ringkas(detail.body)}`);
    const stats = await call(`/api/admin/marketing/campaigns/${first.id}/stats`);
    console.log(`${stats.status < 400 ? "OK  " : "FAIL"} ${stats.status} GET /api/admin/marketing/campaigns/:id/stats — ${ringkas(stats.body)}`);
  }

  // Detail kontak pertama
  const contacts = await call("/api/admin/marketing/contacts?page=1&limit=1");
  const contact = contacts.body?.data?.[0];
  if (contact?.id) {
    const detail = await call(`/api/admin/marketing/contacts/${contact.id}`);
    console.log(`${detail.status < 400 ? "OK  " : "FAIL"} ${detail.status} GET /api/admin/marketing/contacts/:id — ${ringkas(detail.body)}`);
    console.log(
      `     kontak: id=${contact.id} nama=${contact.name} phone=${contact.phone} email=${contact.email} tag=${JSON.stringify(contact.tags)}`
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
