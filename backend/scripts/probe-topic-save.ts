/**
 * Reproduksi error endpoint /social-topics/search dengan save=true.
 *
 *   npx tsx scripts/probe-topic-save.ts "renovasi rumah jakarta"
 */

const BASE = process.env.API_BASE ?? "http://localhost:5000/api";

async function main() {
  const keyword = process.argv[2] ?? "renovasi rumah jakarta";

  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: process.env.ADMIN_EMAIL ?? "admin@sanatagroup.id",
      password: process.env.ADMIN_PASSWORD ?? "admin123",
    }),
  });
  const loginJson = (await loginRes.json()) as {
    data?: { accessToken?: string };
  };
  const token = loginJson.data?.accessToken;
  if (!token) throw new Error("Login gagal.");

  const res = await fetch(`${BASE}/social-topics/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      keyword,
      sources: ["INSTAGRAM", "THREADS", "GOOGLE_NEWS"],
      limit: 20,
      save: true,
    }),
  });

  const text = await res.text();
  console.log(`HTTP ${res.status}`);

  try {
    const parsed = JSON.parse(text) as {
      success?: boolean;
      data?: {
        items?: unknown[];
        saved?: {
          created?: number;
          updated?: number;
          failed?: Array<{ url: string; message: string }>;
        };
        errors?: Array<{ source: string; message: string }>;
      };
    };
    const data = parsed.data ?? {};
    console.log("success:", parsed.success);
    console.log("items :", data.items?.length ?? 0);
    console.log("saved :", JSON.stringify(data.saved));
    console.log("errors:", JSON.stringify(data.errors));
    if ((data.saved?.failed?.length ?? 0) > 0) {
      console.log("\ncontoh gagal:");
      for (const f of data.saved!.failed!.slice(0, 3)) {
        console.log(" -", f.url);
        console.log("   ", f.message.split("\n")[0]);
      }
    }
  } catch {
    console.log(text.slice(0, 500));
  }

  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
