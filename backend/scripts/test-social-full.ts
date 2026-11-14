/**
 * Uji end-to-end modul media sosial + riset topik + notifikasi admin.
 *
 * Menjalankan siklus nyata terhadap backend yang sedang hidup:
 * login → social (platforms/accounts/posts/scrape) → social-topics
 * (sources/search/scrape/list) → admin-notifications (list/unread/read).
 */

const BASE = process.env.SOCIAL_TEST_BASE ?? "http://localhost:5000/api";
const EMAIL = process.env.SOCIAL_TEST_EMAIL ?? "admin@sanatagroup.id";
const PASSWORD = process.env.SOCIAL_TEST_PASSWORD ?? "admin123";

let failures = 0;

async function request(
  path: string,
  { method = "GET", body, token }: { method?: string; body?: unknown; token?: string } = {}
) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body: json };
}

function check(label: string, ok: boolean, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "OK  " : "FAIL"} | ${label}${detail ? ` | ${detail}` : ""}`);
}

async function main() {
  /* ---------------------------- AUTH ---------------------------- */
  const login = await request("/auth/login", {
    method: "POST",
    body: { email: EMAIL, password: PASSWORD },
  });
  const token = login.body?.data?.accessToken;
  check("POST /auth/login", login.status === 200 && Boolean(token), `status=${login.status}`);
  if (!token) {
    console.error("Token tidak diperoleh — hentikan.");
    process.exit(1);
  }

  /* --------------------------- SOCIAL --------------------------- */
  const platforms = await request("/social/platforms", { token });
  check(
    "GET /social/platforms",
    platforms.status === 200 && Array.isArray(platforms.body?.data),
    `status=${platforms.status} n=${platforms.body?.data?.length}`
  );

  const accounts = await request("/social/accounts", { token });
  check(
    "GET /social/accounts",
    accounts.status === 200 && Array.isArray(accounts.body?.data),
    `status=${accounts.status} n=${accounts.body?.data?.length} meta=${JSON.stringify(accounts.body?.meta)}`
  );
  const firstAccount = accounts.body?.data?.[0];
  if (firstAccount) {
    check(
      "  akun punya field label + hasCredentials + postCount",
      "label" in firstAccount &&
        "hasCredentials" in firstAccount &&
        "postCount" in firstAccount,
      `label=${JSON.stringify(firstAccount.label)} hasCred=${firstAccount.hasCredentials} posts=${firstAccount.postCount}`
    );
  }

  const posts = await request("/social/posts", { token });
  check(
    "GET /social/posts",
    posts.status === 200 && Array.isArray(posts.body?.data),
    `status=${posts.status} n=${posts.body?.data?.length}`
  );

  const detail = firstAccount ? await request(`/social/accounts/${firstAccount.id}`, { token }) : null;
  check(
    "GET /social/accounts/:id",
    detail?.status === 200,
    `status=${detail?.status}`
  );

  const badId = await request("/social/accounts/tidak-ada-123", { token });
  check(
    "GET /social/accounts/:id (salah id → 404)",
    badId.status === 404,
    `status=${badId.status}`
  );

  const scrape = await request("/social/scrape", {
    method: "POST",
    body: { url: "https://www.threads.net/@sanata.construction" },
    token,
  });
  check(
    "POST /social/scrape",
    scrape.status === 200 && Boolean(scrape.body?.data?.title),
    `status=${scrape.status} title=${JSON.stringify(scrape.body?.data?.title)?.slice(0, 60)} links=${scrape.body?.data?.postLinks?.length ?? 0}`
  );

  const noAuth = await request("/social/accounts");
  check("GET /social/accounts tanpa token → 401", noAuth.status === 401, `status=${noAuth.status}`);

  /* ------------------------- SOCIAL-TOPICS ------------------------ */
  const sources = await request("/social-topics/sources", { token });
  check(
    "GET /social-topics/sources",
    sources.status === 200 && Array.isArray(sources.body?.data),
    `status=${sources.status} n=${sources.body?.data?.length}`
  );

  const news = await request("/social-topics/search", {
    method: "POST",
    body: { keyword: "konstruksi OFFSET", sources: ["GOOGLE_NEWS"], limit: 5, save: false },
    token,
  });
  check(
    "POST /social-topics/search (GOOGLE_NEWS)",
    news.status === 200 && Array.isArray(news.body?.data?.items),
    `status=${news.status} n=${news.body?.data?.items?.length ?? 0} errors=${JSON.stringify(news.body?.data?.errors)?.slice(0, 120)}`
  );

  const webScrape = await request("/social-topics/scrape", {
    method: "POST",
    body: { url: "https://example.com", limit: 5, save: false },
    token,
  });
  check(
    "POST /social-topics/scrape (web umum)",
    webScrape.status === 200 && Array.isArray(webScrape.body?.data?.items),
    `status=${webScrape.status} n=${webScrape.body?.data?.items?.length ?? 0}`
  );

  const fbScrape = await request("/social-topics/scrape", {
    method: "POST",
    body: { url: "https://www.facebook.com/sanatagroup.id", limit: 5, save: false },
    token,
  });
  check(
    "POST /social-topics/scrape (facebook)",
    fbScrape.status === 200 || fbScrape.status === 400,
    `status=${fbScrape.status} msg=${JSON.stringify(fbScrape.body?.message)?.slice(0, 90)}`
  );

  const topicList = await request("/social-topics", { token });
  check(
    "GET /social-topics",
    topicList.status === 200 && Array.isArray(topicList.body?.data),
    `status=${topicList.status} n=${topicList.body?.data?.length ?? 0}`
  );

  const topicListLimit0 = await request("/social-topics?limit=0", { token });
  check(
    "GET /social-topics?limit=0 (dipakai halaman frontend)",
    topicListLimit0.status === 200,
    `status=${topicListLimit0.status} msg=${JSON.stringify(topicListLimit0.body?.message)?.slice(0, 90)}`
  );

  const badSearch = await request("/social-topics/search", {
    method: "POST",
    body: { keyword: "x", sources: ["INSTAGRAM"] },
    token,
  });
  check(
    "POST /social-topics/search (keyword terlalu pendek → 400)",
    badSearch.status === 400,
    `status=${badSearch.status}`
  );

  /* ---------------------- ADMIN NOTIFICATIONS --------------------- */
  const notif = await request("/admin-notifications", { token });
  check(
    "GET /admin-notifications",
    notif.status === 200 && Array.isArray(notif.body?.data),
    `status=${notif.status} n=${notif.body?.data?.length ?? 0} unread=${notif.body?.meta?.unreadCount}`
  );

  const unread = await request("/admin-notifications/unread-count", { token });
  check(
    "GET /admin-notifications/unread-count",
    unread.status === 200 && typeof unread.body?.data?.count === "number",
    `status=${unread.status} count=${unread.body?.data?.count}`
  );

  /* --------------------------- PUBLISH ---------------------------- */
  const publishFb = firstAccount
    ? await request(`/social/accounts/${firstAccount.id}/publish`, {
        method: "POST",
        body: { text: "Uji publish" },
        token,
      })
    : null;
  if (publishFb) {
    console.log(
      `INFO | POST /social/accounts/:id/publish → status=${publishFb.status} msg=${JSON.stringify(publishFb.body?.message)?.slice(0, 120)}`
    );
  }

  console.log(`\n=== RINGKASAN: ${failures} kegagalan ===`);
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("ERROR:", err);
  process.exit(1);
});
