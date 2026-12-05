/**
 * Verifikasi end-to-end endpoint pencarian topik lewat HTTP.
 *
 *   npx tsx scripts/verify-topic-search-api.ts "jasa renovasi rumah"
 */

// `export {}` menjadikan berkas ini MODUL TypeScript, bukan skrip global.
// Tanpa itu, fungsi `main()` di sini bentrok dengan `main()` di
// `src/scripts/verify-auth-session.ts` → TS2393 "Duplicate function
// implementation" saat `tsc -p tsconfig.scripts.json --noEmit` dijalankan.
export {};

const BASE = process.env.API_BASE ?? "http://localhost:5000/api";
const EMAIL = process.env.ADMIN_EMAIL ?? "admin@sanatagroup.id";
const PASSWORD = process.env.ADMIN_PASSWORD ?? "admin123";

async function main() {
  const keyword = process.argv[2] ?? "jasa renovasi rumah";

  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const loginJson = (await loginRes.json()) as {
    data?: { accessToken?: string };
  };
  const token = loginJson.data?.accessToken;
  if (!token) {
    throw new Error("Login gagal — token tidak diterima.");
  }

  const started = Date.now();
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
      save: false,
    }),
  });
  const elapsed = Date.now() - started;

  const json = (await res.json()) as {
    success?: boolean;
    data?: {
      items?: Array<{
        platform: string;
        title: string | null;
        url: string;
        author: string | null;
      }>;
      errors?: Array<{ source: string; message: string }>;
    };
  };

  console.log(`HTTP ${res.status} — ${elapsed}ms`);
  const items = json.data?.items ?? [];
  const errors = json.data?.errors ?? [];

  const per: Record<string, number> = {};
  for (const item of items) {
    per[item.platform] = (per[item.platform] ?? 0) + 1;
  }

  console.log("total item :", items.length);
  console.log("per sumber :", JSON.stringify(per));
  console.log("error      :", JSON.stringify(errors));

  const badUrl = items.filter(
    (i) => i.url.includes("/explore/tags/") || i.url.includes("/tag/")
  );
  console.log(
    "URL halaman-tag (harus 0):",
    badUrl.length,
    badUrl.map((i) => i.url).slice(0, 3)
  );

  const emptyTitle = items.filter((i) => !i.title || !i.title.trim());
  console.log("judul kosong (harus 0):", emptyTitle.length);

  const threads = items.filter((i) => i.platform === "THREADS");
  const uniqueThreadsTitles = new Set(threads.map((i) => i.title));
  console.log(
    `judul Threads unik: ${uniqueThreadsTitles.size}/${threads.length}`
  );

  for (const platform of ["INSTAGRAM", "THREADS", "GOOGLE_NEWS"]) {
    const sample = items.filter((i) => i.platform === platform).slice(0, 3);
    if (sample.length === 0) continue;
    console.log(`\n=== ${platform}`);
    for (const item of sample) {
      console.log("  judul:", (item.title ?? "").slice(0, 80));
      console.log("  url  :", item.url);
      if (item.author) console.log("  author:", item.author);
    }
  }

  const ok =
    res.ok &&
    (per.INSTAGRAM ?? 0) > 0 &&
    (per.THREADS ?? 0) > 0 &&
    (per.GOOGLE_NEWS ?? 0) > 0 &&
    badUrl.length === 0 &&
    emptyTitle.length === 0;

  console.log(`\nHASIL: ${ok ? "BERHASIL" : "GAGAL"}`);
  process.exit(ok ? 0 : 1);
}

main().catch((error) => {
  console.error("Verifikasi gagal:", error);
  process.exit(1);
});
