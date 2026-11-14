/**
 * Uji end-to-end endpoint /api/social (Instagram / Threads / Facebook).
 *
 * Alur:
 * 1. Login sebagai admin → ambil access token.
 * 2. GET  /social/platforms
 * 3. GET  /social/accounts
 * 4. POST /social/scrape  (scraping halaman publik Threads)
 * 5. POST /social/accounts (daftar akun uji)
 * 6. POST /social/accounts/:id/login
 * 7. DELETE /social/accounts/:id (bersihkan data uji)
 */

const BASE = process.env.SOCIAL_TEST_BASE ?? "http://localhost:5000/api";
const EMAIL = process.env.SOCIAL_TEST_EMAIL ?? "admin@sanatagroup.id";
const PASSWORD = process.env.SOCIAL_TEST_PASSWORD ?? "admin123";

async function request(path, { method = "GET", body, token } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, body: json };
}

function log(label, result) {
  const preview = JSON.stringify(result.body).slice(0, 320);
  console.log(`[${result.status}] ${label} -> ${preview}`);
  return result;
}

async function main() {
  const login = log(
    "POST /auth/login",
    await request("/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } })
  );
  const token = login.body?.data?.accessToken;
  if (!token) {
    console.error("GAGAL: token tidak diperoleh.");
    process.exit(1);
  }

  log("GET /social/platforms", await request("/social/platforms", { token }));
  const accounts = log("GET /social/accounts", await request("/social/accounts", { token }));

  const scrape = log(
    "POST /social/scrape",
    await request("/social/scrape", {
      method: "POST",
      body: { url: "https://www.threads.net/@sanata.construction" },
      token,
    })
  );
  console.log("SCRAPE TITLE:", scrape.body?.data?.title);
  console.log("SCRAPE LINKS:", scrape.body?.data?.postLinks?.length ?? 0);

  // Bersihkan akun uji yang mungkin sudah ada.
  const existing = accounts.body?.data ?? [];
  for (const account of existing) {
    if (account.username.includes("hermes.test")) {
      log(`DELETE /social/accounts/${account.id} (sisa uji)`, await request(`/social/accounts/${account.id}`, { method: "DELETE", token }));
    }
  }

  const created = log(
    "POST /social/accounts",
    await request("/social/accounts", {
      method: "POST",
      body: {
        platform: "THREADS",
        username: `hermes.test.${Date.now()}`,
        password: "DummyPass123!",
        label: "Akun uji otomatis",
        isEnabled: true,
      },
      token,
    })
  );
  const accountId = created.body?.data?.id;

  if (accountId) {
    log(`POST /social/accounts/${accountId}/login`, await request(`/social/accounts/${accountId}/login`, { method: "POST", token }));
    log(`DELETE /social/accounts/${accountId}`, await request(`/social/accounts/${accountId}`, { method: "DELETE", token }));
  }

  log("GET /social/posts", await request("/social/posts", { token }));
}

main().catch((err) => {
  console.error("ERROR:", err);
  process.exit(1);
});
