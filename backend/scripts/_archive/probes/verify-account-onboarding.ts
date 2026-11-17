/**
 * Uji end-to-end alur "Tambah Akun" pada modul media sosial opensource.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-account-onboarding.ts
 *
 * Menguji:
 * 1. POST /social/accounts dengan password → apakah auto-login berhasil?
 * 2. POST /social/accounts/:id/login → apakah tombol "Masuk" berhasil?
 * 3. POST /social/accounts/:id/sync → apakah tombol "Sinkron" berhasil?
 * 4. POST /social/accounts/:id/publish → apakah tombol "Publish" berhasil?
 * 5. GET /social/platforms → kapabilitas yang diklaim tiap platform.
 *
 * Env: SOCIAL_API_BASE, SOCIAL_TEST_USERNAME, SOCIAL_TEST_PASSWORD.
 */

const BASE = process.env.SOCIAL_API_BASE ?? "http://localhost:5000/api";
const USERNAME = process.env.SOCIAL_TEST_USERNAME ?? "sanatatest_dummy_zzz9";
const PASSWORD = process.env.SOCIAL_TEST_PASSWORD ?? "DummyPass!2345";

interface ApiResult {
  status: number;
  body: any;
}

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  if (!body.success) throw new Error(`Login admin gagal: ${JSON.stringify(body)}`);
  return body.data.accessToken as string;
}

async function api(
  path: string,
  token: string | null,
  options: Record<string, unknown> = {}
): Promise<ApiResult> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((options.headers as Record<string, string>) ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function main() {
  const token = await login("admin@sanatagroup.id", "admin123");
  console.log("[0] Login admin OK\n");

  console.log("[1] GET /social/platforms");
  const platforms = await api("/social/platforms", token);
  for (const p of platforms.body.data ?? []) {
    console.log(
      `    ${p.platform}: canRead=${p.canRead} canPublish=${p.canPublish} requiresLogin=${p.requiresLogin}`
    );
  }

  console.log("\n[2] POST /social/accounts (THREADS + password)");
  const created = await api("/social/accounts", token, {
    method: "POST",
    body: JSON.stringify({
      platform: "THREADS",
      username: USERNAME,
      password: PASSWORD,
      label: "probe-onboarding",
      isEnabled: true,
    }),
  });
  console.log("    status:", created.status);
  console.log("    sessionStatus:", created.body?.data?.sessionStatus);
  console.log("    statusMessage:", created.body?.data?.statusMessage);
  const accountId = created.body?.data?.id as string | undefined;
  if (!accountId) {
    console.log("    GAGAL: akun tidak dibuat.");
    process.exitCode = 1;
    return;
  }

  console.log("\n[3] POST /social/accounts/:id/login");
  const loggedIn = await api(`/social/accounts/${accountId}/login`, token, {
    method: "POST",
    body: JSON.stringify({}),
  });
  console.log("    status:", loggedIn.status);
  console.log("    sessionStatus:", loggedIn.body?.data?.account?.sessionStatus);
  console.log("    message:", loggedIn.body?.message ?? loggedIn.body?.data?.session?.message);

  console.log("\n[4] POST /social/accounts/:id/sync");
  const synced = await api(`/social/accounts/${accountId}/sync`, token, {
    method: "POST",
    body: JSON.stringify({ limit: 3 }),
  });
  console.log("    status:", synced.status);
  console.log("    data:", JSON.stringify(synced.body?.data ?? synced.body).slice(0, 300));

  console.log("\n[5] POST /social/accounts/:id/publish");
  const published = await api(`/social/accounts/${accountId}/publish`, token, {
    method: "POST",
    body: JSON.stringify({ text: "probe publish dari Sanata" }),
  });
  console.log("    status:", published.status);
  console.log("    body:", JSON.stringify(published.body).slice(0, 400));

  console.log("\n[6] DELETE /social/accounts/:id (bersihkan)");
  const deleted = await api(`/social/accounts/${accountId}`, token, {
    method: "DELETE",
  });
  console.log("    status:", deleted.status);
}

main().catch((error) => {
  console.error("GAGAL TOTAL:", error);
  process.exitCode = 1;
});
