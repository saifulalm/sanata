/**
 * Membuktikan hipotesis: `socialTopicClient` memakai `adminApi.client`
 * yang membaca `document.cookie` — mustahil di Server Component.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

async function main() {
  console.log("typeof document di server =", typeof document);
  console.log("getAccessTokenFromCookie() akan mengembalikan: null (document undefined)\n");

  const routes = ["/social-topics/sources", "/social-topics?limit=0"];

  const login = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sanatagroup.id", password: "admin123" }),
  });
  const loginJson = (await login.json()) as any;
  const token = loginJson?.data?.accessToken;
  if (!token) {
    console.log("GAGAL ambil token");
    process.exit(1);
  }

  for (const route of routes) {
    // 1) TANPA Authorization header — meniru RSC yang memanggil adminApi.client.
    const tanpaToken = await fetch(`${API_URL}${route}`);
    const jsonTanpa = await tanpaToken.json().catch(() => ({}));
    console.log(
      `${route}\n  TANPA header -> ${tanpaToken.status} ${JSON.stringify(jsonTanpa).slice(0, 170)}`
    );

    // 2) DENGAN Authorization header — meniru adminApi (server) yang benar.
    const denganToken = await fetch(`${API_URL}${route}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const jsonDengan = await denganToken.json().catch(() => ({}));
    console.log(
      `  DENGAN header -> ${denganToken.status} ${JSON.stringify(jsonDengan).slice(0, 170)}\n`
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
