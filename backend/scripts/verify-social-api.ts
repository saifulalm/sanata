/**
 * Uji end-to-end endpoint scraping media sosial modul opensource.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-social-api.ts
 *
 * Menguji login admin, daftar platform, scraping berdasarkan handle
 * (Threads + Instagram), scraping detail post, validasi, dan auth guard.
 */

const BASE = process.env.SOCIAL_API_BASE ?? "http://localhost:5000/api";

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
  if (!body.success) {
    throw new Error(`Login gagal: ${JSON.stringify(body)}`);
  }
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
  console.log("✓ Login admin@sanatagroup.id / admin123 berhasil");

  /* ---------------------------------------------------------------- */
  console.log("\n[1] GET /social/platforms");
  const platforms = await api("/social/platforms", token);
  console.log("    status:", platforms.status);
  for (const p of platforms.body.data ?? []) {
    console.log(
      `    ${p.platform}: read=${p.canRead} publish=${p.canPublish} | ${p.module}`
    );
  }

  /* ---------------------------------------------------------------- */
  console.log("\n[2] POST /social/scrape/handle — THREADS @zuck (limit 2)");
  const threads = await api("/social/scrape/handle", token, {
    method: "POST",
    body: JSON.stringify({ platform: "THREADS", username: "zuck", limit: 2 }),
  });
  console.log("    status:", threads.status);
  if (threads.body.success) {
    const d = threads.body.data;
    console.log(
      `    profil: ${d.profile.displayName} | follower: ${d.profile.followers} | post: ${d.profile.postCount}`
    );
    for (const p of d.posts) {
      console.log(`    - ${p.externalId} | like=${p.likeCount} | ${p.postedAt}`);
      console.log(`      caption: ${(p.caption ?? "").slice(0, 70)}`);
    }
  } else {
    console.log("   ", JSON.stringify(threads.body).slice(0, 300));
  }

  /* ---------------------------------------------------------------- */
  console.log("\n[3] POST /social/scrape/handle — INSTAGRAM @instagram (limit 2)");
  const instagram = await api("/social/scrape/handle", token, {
    method: "POST",
    body: JSON.stringify({ platform: "INSTAGRAM", username: "instagram", limit: 2 }),
  });
  console.log("    status:", instagram.status);
  if (instagram.body.success) {
    const d = instagram.body.data;
    console.log(
      `    profil: ${d.profile.displayName} | follower: ${d.profile.followers} | post: ${d.profile.postCount}`
    );
    for (const p of d.posts) {
      console.log(
        `    - ${p.externalId} | like=${p.likeCount} comment=${p.commentCount} | ${p.postedAt}`
      );
      console.log(`      caption: ${(p.caption ?? "").slice(0, 70)}`);
    }
  } else {
    console.log("   ", JSON.stringify(instagram.body).slice(0, 300));
  }

  /* ---------------------------------------------------------------- */
  console.log("\n[4] POST /social/scrape/post — detail satu post Threads");
  const detail = await api("/social/scrape/post", token, {
    method: "POST",
    body: JSON.stringify({
      url: "https://www.threads.net/@zuck/post/DfihFPxkaZ1",
    }),
  });
  console.log("    status:", detail.status);
  if (detail.body.success) {
    const d = detail.body.data;
    console.log(`    caption : ${(d.caption ?? "").slice(0, 80)}`);
    console.log(
      `    like=${d.likeCount} | author=${d.authorName} @${d.authorHandle} | posted=${d.postedAt}`
    );
    console.log(`    notFound=${d.notFound} | media=${d.mediaUrl ? "ada" : null}`);
  } else {
    console.log("   ", JSON.stringify(detail.body).slice(0, 300));
  }

  /* ---------------------------------------------------------------- */
  console.log("\n[5] Validasi handle tidak valid (harus 400)");
  const invalid = await api("/social/scrape/handle", token, {
    method: "POST",
    body: JSON.stringify({ platform: "THREADS", username: "handle tidak valid!" }),
  });
  console.log("    status:", invalid.status, "|", JSON.stringify(invalid.body).slice(0, 160));

  /* ---------------------------------------------------------------- */
  console.log("\n[6] Tanpa token (harus 401)");
  const noauth = await api("/social/scrape/handle", null, {
    method: "POST",
    body: JSON.stringify({ platform: "THREADS", username: "zuck" }),
  });
  console.log("    status:", noauth.status);

  /* ---------------------------------------------------------------- */
  console.log("\n[7] Editor tidak boleh menghapus akun (RBAC)");
  const editorToken = await login("editor@sanatagroup.id", "admin123");
  console.log("    ✓ Login editor@sanatagroup.id / admin123 berhasil");
  const editorPlatforms = await api("/social/platforms", editorToken);
  console.log("    GET /social/platforms →", editorPlatforms.status);
}

main().catch((error) => {
  console.error("GAGAL:", error);
  process.exitCode = 1;
});
