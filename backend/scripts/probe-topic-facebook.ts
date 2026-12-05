/**
 * Probe sumber FACEBOOK untuk modul Riset Topik.
 *
 * Menguji jalur yang MUNGKIN mengembalikan post individual (bukan cuma
 * metadata halaman):
 *
 *  1. Halaman tag hashtag publik   → /hashtag/<tag> (umpan dari DOM)
 *  2. Halaman pencarian publik      → /search/posts/?q=... (dalam login wall?)
 *  3. HalamanELO/feed halaman publik → /<halaman> (grup dari DOM)
 *  4. Endpoint GraphQL Meta publik  → tanpa sesi login
 *
 * Semua jalur menulis ke log saja — TIDAK menulis ke database.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/probe-topic-facebook.ts "biaya bangun rumah"
 */

import { logger } from "@/lib/logger";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { launch } = require("puppeteer") as {
  launch: (opts: Record<string, unknown>) => Promise<{
    newPage: () => Promise<{
      setUserAgent: (u: string) => Promise<void>;
      setViewport: (v: { width: number; height: number }) => Promise<void>;
      goto: (u: string, o: Record<string, unknown>) => Promise<{ status: () => number } | null>;
      evaluate: (fn: string) => Promise<unknown>;
      close: () => Promise<void>;
    }>;
    close: () => Promise<void>;
  }>;
};

/** User agent desktop. */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const TIMEOUT_MS = 45_000;

interface Hasil {
  jalur: string;
  status: number | null;
  jumlah: number;
  contoh: Array<{ url: string; teks: string }>;
  catatan: string;
}

/** Menjalankan satu request dan mengukur hasilnya. */
async function uji(
  jalur: string,
  url: string,
 Ekstrak: (html: string) => Array<{ url: string; teks: string }>,
  catatan = ""
): Promise<Hasil> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = Date.now();

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
    });

    const html = await res.text();
    if (html.length < 3000) {
      console.log(`\n[${jalur}] BODY: ${html.slice(0, 800)}`);
    }
    const items = Ekstrak(html);
    const ms = Date.now() - started;

    console.log(
      `\n[${jalur}] HTTP ${res.status} · ${ms}ms · ${items.length} post · html ${html.length} char`
    );
    if (catatan) console.log(`  catatan: ${catatan}`);
    console.log(
      `  login-wall? ${/log in|masuk untuk|login/i.test(html) ? "kemungkinan" : "tidak terdeteksi"}`
    );
    for (const item of items.slice(0, 3)) {
      console.log(`   · ${item.teks.slice(0, 90)}`);
      console.log(`     ${item.url}`);
    }

    return {
      jalur,
      status: res.status,
      jumlah: items.length,
      contoh: items.slice(0, 3),
      catatan,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`\n[${jalur}] GAGAL: ${message}`);
    return {
      jalur,
      status: null,
      jumlah: 0,
      contoh: [],
      catatan: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Ekstrak tautan post Facebook dari HTML. */
function ekstrakPostFb(html: string): Array<{ url: string; teks: string }> {
  const out: Array<{ url: string; teks: string }> = [];
  const seen = new Set<string>();

  // Pola 1: tautan post canonical /permalink.
  const pola1 =
    /href="(\/[^"]*(?:\/posts\/|\/permalink\/|\/videos\/|\/photos\/|\/reels\/)[^"]*)"/gi;
  for (const cocok of html.matchAll(pola1)) {
    const raw = cocok[1];
    if (seen.has(raw)) continue;
    seen.add(raw);
    out.push({ url: `https://www.facebook.com${raw}`, teks: "(dari tautan post)" });
  }

  // Pola 2: JSON hydration — cari field "message" dan "post_id"/"url" dekatnya.
  const pola2 = /"message":"(.{10,300}?)"/gi;
  for (const cocok of html.matchAll(pola2)) {
    const teks = cocok[1]
      .replace(/\\n/g, " ")
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\"/g, '"')
      .trim();
    if (!teks) continue;
    // Cari URL post terdekat (biasanya muncul sebelum "message").
    const posisi = cocok.index ?? 0;
    const sebelum = html.slice(Math.max(0, posisi - 1200), posisi);
    const urlCocok = [...sebelum.matchAll(/"(?:url|permalink|post_url)":"([^"]+)"/g)].pop();
    const url = urlCocok
      ? urlCocok[1].replace(/\\\//g, "/")
      : `https://www.facebook.com/search/posts/?q=${encodeURIComponent(teks.slice(0, 40))}`;
    const key = `${url}|${teks.slice(0, 30)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ url, teks });
  }

  return out;
}

async function main() {
  const keyword = process.argv[2] ?? "biaya bangun rumah";
  const tag = keyword.split(/\s+/)[0];

  console.log(`\n=== PROBE FACEBOOK: "${keyword}" (tag: #${tag}) ===`);

  const hasil: Hasil[] = [];

  // 1. Halaman tag hashtag publik.
  hasil.push(
    await uji(
      "TAG-HASHTAG",
      `https://www.facebook.com/hashtag/${encodeURIComponent(tag)}`,
      ekstrakPostFb,
      "halaman tag publik"
    )
  );

  // 2. Halaman pencarian posts (umumnya di balik login wall).
  hasil.push(
    await uji(
      "SEARCH-POSTS",
      `https://www.facebook.com/search/posts/?q=${encodeURIComponent(keyword)}`,
      ekstrakPostFb,
      "pencarian publik"
    )
  );

  // 3. Endpoint GraphQL Meta tanpa sesi.
  hasil.push(
    await uji(
      "GRAPHQL-PUBLIK",
      `https://www.facebook.com/api/graphql?doc_id=4642636266112563&variables=${encodeURIComponent(
        JSON.stringify({ query: keyword })
      )}`,
      (html) => {
        // Ini JSON, bukan HTML — cari objek post di dalamnya.
        try {
          const payload = JSON.parse(html) as unknown;
          const found: Array<{ url: string; teks: string }> = [];
          const jalan = (node: unknown, depth = 0): void => {
            if (!node || typeof node !== "object" || depth > 8) return;
            if (Array.isArray(node)) {
              node.forEach((n) => jalan(n, depth + 1));
              return;
            }
            const rec = node as Record<string, unknown>;
            const pesan =
              typeof rec.message === "object" && rec.message
                ? (rec.message as { text?: string })?.text
                : typeof rec.message === "string"
                  ? rec.message
                  : typeof rec.text === "string"
                    ? rec.text
                    : undefined;
            const url =
              typeof rec.url === "string"
                ? rec.url
                : typeof rec.permalink_url === "string"
                  ? rec.permalink_url
                  : undefined;
            if (pesan && url) {
              found.push({ url, teks: pesan });
            }
            Object.values(rec).forEach((v) => {
              if (v && typeof v === "object") jalan(v, depth + 1);
            });
          };
          jalan(payload);
          return found;
        } catch {
          return [];
        }
      },
      "endpoint internal Meta (biasanya butuh cookie sesi)"
    )
  );

  // 4. Halaman publik arbitrary (mis. halaman berita konstruksi).
  hasil.push(
    await uji(
      "HALAMAN-PUBLIK",
      "https://www.facebook.com/sanatagroup.id",
      ekstrakPostFb,
      "halaman publik (feed di balik login wall)"
    )
  );

  /* ---------- 5. Jalur browser (Chromium) ---------- */
  console.log("\n\n[5] JALUR BROWSER (Chromium headless)");
  const browser = await launch({
    headless: "shell",
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-blink-features=AutomationControlled",
    ],
  });
  try {
    for (const [nama, url] of [
      ["TAG-BIASA", `https://www.facebook.com/hashtag/${encodeURIComponent(tag)}`],
      ["TAG-KONSTRUKSI", `https://www.facebook.com/hashtag/bangunrumah`],
      ["TAG-RENOVASI", `https://www.facebook.com/hashtag/renovasirumah`],
      ["SEARCH-POSTS", `https://www.facebook.com/search/posts/?q=${encodeURIComponent(keyword)}`],
      ["SEARCH-GROUPS", `https://www.facebook.com/search/groups/?q=${encodeURIComponent(keyword)}`],
    ] as const) {
      const page = await browser.newPage();
      const started = Date.now();
      try {
        await page.setUserAgent(UA);
        await page.setViewport({ width: 1280, height: 900 });
        const res = await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: TIMEOUT_MS,
        });
        await new Promise((r) => setTimeout(r, 6000));

        const data = (await page.evaluate(`(() => {
          var doc = globalThis.document;
          // Facebook merender tiap post sebagai div role="article" atau
          // div berisi tautan multi_permalinks. Ambil blok container
          // terbesar yang memuat teks + tautan.
          var blocks = Array.prototype.slice.call(doc.querySelectorAll('div[role="article"], div[data-testid="post_message"], div[aria-label*="Komentar"]'));
          var out = [];
          for (var i = 0; i < blocks.length; i++) {
            var b = blocks[i];
            var link = b.querySelector('a[href*="multi_permalinks"], a[href*="permalink"], a[href*="/posts/"], a[href*="/videos/"]');
            if (!link) continue;
            var href = link.getAttribute("href");
            if (!href) continue;
            // Ambil teks post: pesan dari elemen pesan, atau teks container.
            var msg = b.querySelector('[data-ad-preview="message"], div[dir="auto"]');
            var text = msg ? (msg.innerText || "") : (b.innerText || "");
            text = text.replace(/\\s+/g, " ").trim();
            if (text.length < 10) continue;
            out.push({ href: href.split("?")[0], text: text.slice(0, 400) });
          }
          var bodyText = (doc.body && doc.body.innerText ? doc.body.innerText : "").slice(0, 600);
          return { posts: out.slice(0, 25), bodyText: bodyText, title: doc.title };
        })()`)) as { posts: Array<{ href: string; text: string }>; bodyText: string; title: string };

        console.log(`\n[${nama}] HTTP ${res?.status() ?? "-"} · ${Date.now() - started}ms · ${data.posts.length} tautan post`);
        console.log(`  judul halaman : ${data.title}`);
        console.log(`  cuplikan teks : ${data.bodyText.slice(0, 220).replace(/\n/g, " | ")}`);
        for (const p2 of data.posts.slice(0, 3)) {
          console.log(`   · ${p2.text.slice(0, 100).replace(/\n/g, " ")}`);
          console.log(`     ${p2.href}`);
        }
        hasil.push({
          jalur: `BROWSER-${nama}`,
          status: res?.status() ?? null,
          jumlah: data.posts.length,
          contoh: data.posts.slice(0, 2).map((p2) => ({ url: p2.href, teks: p2.text })),
          catatan: "chromium headless",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`\n[${nama}] GAGAL: ${message}`);
        hasil.push({ jalur: `BROWSER-${nama}`, status: null, jumlah: 0, contoh: [], catatan: message });
      } finally {
        await page.close().catch(() => undefined);
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  console.log("\n\n=== RINGKASAN ===");
  console.log("jalur            status  jumlah  catatan");
  for (const h of hasil) {
    console.log(
      `${h.jalur.padEnd(16)} ${String(h.status ?? "-").padEnd(7)} ${String(
        h.jumlah
      ).padStart(6)}  ${h.catatan.slice(0, 60)}`
    );
  }

  const working = hasil.filter((h) => h.jumlah > 0);
  console.log(
    `\nJalur yang mengembalikan post: ${
      working.length > 0
        ? working.map((h) => `${h.jalur}(${h.jumlah})`).join(", ")
        : "TIDAK ADA"
    }`
  );

  process.exit(0);
}

main().catch((error) => {
  logger.error("Probe Facebook gagal", error);
  process.exit(1);
});
