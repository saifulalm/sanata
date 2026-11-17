/**
 * Verifikasi alur "Tambah Akun" media sosial opensource.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-social-account-onboarding.ts
 *
 * Env:
 *   SOCIAL_API_BASE    default http://localhost:5000/api
 *   IG_USERNAME / IG_PASSWORD  kredensial Instagram uji (opsional)
 *   THREADS_USERNAME / THREADS_PASSWORD  kredensial Threads uji (opsional)
 *
 * Alur yang diuji:
 *  1. POST /social/accounts           -> buat akun (termasuk auto-login bila ada password)
 *  2. GET  /social/accounts           -> daftar akun
 *  3. GET  /social/platforms          -> kapabilitas tiap platform
 *  4. POST /social/accounts/:id/login -> tombol "Masuk"
 *  5. POST /social/accounts/:id/sync  -> tombol "Sinkron"
 *  6. POST /social/accounts/:id/publish -> tombol "Publish"
 *  7. DELETE /social/accounts/:id    -> bersihkan
 */

const BASE = process.env.SOCIAL_API_BASE ?? "http://localhost:5000/api";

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

function describe(result: ApiResult): string {
  const json = result.body as any;
  return (
    json?.message ??
    json?.error ??
    (Array.isArray(json?.data) ? `data[${json.data.length}]` : "data object") ??
    JSON.stringify(json).slice(0, 200)
  );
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
  console.log("LOGIN OK\n");

  // Kapabilitas platform
  const platforms = await call("/social/platforms", token, "GET");
  console.log("=== KAPABILITAS PLATFORM ===");
  const list = platforms.body?.data ?? [];
  for (const p of list) {
    console.log(
      `${p.platform.padEnd(10)} read=${p.canRead} publish=${p.canPublish} login=${p.requiresLogin} | ${p.module}`
    );
  }
  console.log("");

  const kredensial: Array<{
    platform: string;
    username: string;
    password: string | undefined;
  }> = [
    {
      platform: "INSTAGRAM",
      username: process.env.IG_USERNAME ?? "",
      password: process.env.IG_PASSWORD,
    },
    {
      platform: "THREADS",
      username: process.env.THREADS_USERNAME ?? "",
      password: process.env.THREADS_PASSWORD,
    },
  ].filter((item) => item.username.length > 0);

  if (!kredensial.length) {
    console.log(
      "SKIP: tidak ada kredensial uji (set IG_USERNAME/IG_PASSWORD atau THREADS_USERNAME/THREADS_PASSWORD)."
    );
    return;
  }

  for (const kred of kredensial) {
    console.log(`\n=== ${kred.platform} (${kred.username}) ===`);

    const created = await call("/social/accounts", token, "POST", {
      platform: kred.platform,
      username: kred.username,
      displayName: `Uji ${kred.platform}`,
      password: kred.password ?? null,
    });
    console.log(`POST /social/accounts            ${created.status} ${describe(created)}`);
    const accountId = created.body?.data?.id as string | undefined;
    if (!accountId) continue;

    const listResult = await call("/social/accounts", token, "GET");
    console.log(
      `GET  /social/accounts            ${listResult.status} data[${listResult.body?.data?.length ?? 0}]`
    );

    const loginResult = await call(
      `/social/accounts/${accountId}/login`,
      token,
      "POST"
    );
    console.log(
      `POST /social/accounts/:id/login  ${loginResult.status} ${describe(loginResult)}`
    );

    const syncResult = await call(
      `/social/accounts/${accountId}/sync`,
      token,
      "POST",
      { limit: 5 }
    );
    console.log(
      `POST /social/accounts/:id/sync   ${syncResult.status} ${describe(syncResult)}`
    );

    const publishResult = await call(
      `/social/accounts/${accountId}/publish`,
      token,
      "POST",
      {
        text: "Uji publikasi dari panel admin Sanata.",
        imageUrl: null,
        linkUrl: null,
      }
    );
    console.log(
      `POST /social/accounts/:id/publish ${publishResult.status} ${describe(publishResult)}`
    );

    const removeResult = await call(
      `/social/accounts/${accountId}`,
      token,
      "DELETE"
    );
    console.log(
      `DELETE /social/accounts/:id      ${removeResult.status} ${describe(removeResult)}`
    );
  }
}

main().catch((error) => {
  console.error("ERROR:", error);
  process.exit(1);
});
