/**
 * Uji modul media sosial (Instagram / Threads / Facebook) dan alur broadcast.
 *
 * Dipakai untuk memastikan setiap endpoint modul social hidup dan bisa
 * dipanggil dari panel admin.
 */

const BASE = process.env.VERIFY_BASE_URL ?? "http://localhost:5000";

type Result = { name: string; status: string; detail: string };
const results: Result[] = [];

function record(name: string, ok: boolean, detail: string) {
  results.push({ name, status: ok ? "OK" : "GAGAL", detail });
  console.log(`${ok ? "✅" : "❌"} ${name} — ${detail}`);
}

async function call(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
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

async function main() {
  console.log(`=== UJI MODUL MEDIA SOSIAL @ ${BASE} ===\n`);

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

  // ---------- Endpoint social ----------
  const platforms = await call("GET", "/api/social/platforms", { token });
  const platformList = platforms.body?.data as Array<{ platform: string }> | undefined;
  record(
    "GET /api/social/platforms",
    platforms.status === 200 && Array.isArray(platformList),
    `HTTP ${platforms.status}, ${platformList?.length ?? 0} platform`
  );

  const accounts = await call("GET", "/api/social/accounts", { token });
  const accountList = accounts.body?.data as
    | Array<{ id: string; platform: string; username: string; sessionStatus: string }>
    | undefined;
  record(
    "GET /api/social/accounts",
    accounts.status === 200 && Array.isArray(accountList),
    `HTTP ${accounts.status}, ${accountList?.length ?? 0} akun`
  );

  const posts = await call("GET", "/api/social/posts?limit=5", { token });
  record("GET /api/social/posts", posts.status === 200, `HTTP ${posts.status}`);

  // ---------- Publikasi uji (harus gagal dengan pesan jelas, bukan 500) ----------
  if (accountList && accountList.length > 0) {
    const account = accountList[0];
    const publish = await call("POST", `/api/social/accounts/${account.id}/publish`, {
      token,
      body: { text: "Uji publish dari script verifikasi." },
    });
    const message = String(
      (publish.body?.message as string | undefined) ?? ""
    ).slice(0, 200);
    // 400 = alasan bisnis (mis. butuh login / butuh gambar) — itu CORRECT.
    // 500 = error tak terduga — itu BUG.
    const ok = publish.status === 200 || publish.status === 400;
    record(
      `Publish uji @${account.username} (${account.platform})`,
      ok,
      `HTTP ${publish.status} — ${message}`
    );

    const loginAction = await call("POST", `/api/social/accounts/${account.id}/login`, {
      token,
      body: {},
    });
    const loginMessage = String(
      (loginAction.body?.message as string | undefined) ?? ""
    ).slice(0, 200);
    record(
      `Login sesi @${account.username}`,
      loginAction.status === 200 || loginAction.status === 400,
      `HTTP ${loginAction.status} — ${loginMessage}`
    );
  } else {
    record("Publish uji", true, "tidak ada akun media sosial — dilewati");
  }

  // ---------- Topik media sosial ----------
  const topics = await call("GET", "/api/social-topics?limit=5", { token });
  record("GET /api/social-topics", topics.status === 200, `HTTP ${topics.status}`);

  // ---------- Marketing ----------
  const marketingLists = await call("GET", "/api/admin/marketing/broadcast-lists", { token });
  record(
    "GET /api/admin/marketing/broadcast-lists",
    marketingLists.status === 200,
    `HTTP ${marketingLists.status}`
  );

  const marketingConnections = await call("GET", "/api/broadcasts/connections", { token });
  record(
    "GET /api/broadcasts/connections",
    marketingConnections.status === 200,
    `HTTP ${marketingConnections.status}`
  );

  // ---------- Ringkasan ----------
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
