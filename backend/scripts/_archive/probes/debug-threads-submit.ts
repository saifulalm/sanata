/**
 * Debug: apakah klik tombol "Log in" Threads memicu submit?
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-threads-submit.ts
 */

const puppeteer = require("puppeteer");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    const calls: string[] = [];
    page.on("response", async (response: any) => {
      const url = response.url();
      if (url.endsWith(".js") || url.includes(".js?")) return;
      if (!/graphql|login|bloks|api\/v1|bz\?/i.test(url)) return;
      calls.push(`${response.status()} ${response.request().method()} ${url.slice(0, 110)}`);
    });

    await page.goto("https://www.threads.com/login", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });
    await new Promise((r) => setTimeout(r, 2000));

    await page.type('input[type="text"]', "sanatatest_dummy_zzz9", { delay: 40 });
    await page.type('input[type="password"]', "DummyPass!2345", { delay: 40 });
    console.log("kredensial diisi");

    // Klik tombol "Log in" (DIV[role=button]) lewat koordinat.
    const pos = (await page.evaluate(`(() => {
      for (const el of document.querySelectorAll('[role="button"], button')) {
        const text = (el.innerText || '').trim().toLowerCase();
        if (text !== 'log in') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
      return null;
    })()`)) as { x: number; y: number } | null;

    console.log("posisi tombol:", pos);
    if (pos) {
      await page.mouse.click(pos.x, pos.y);
      console.log("diklik");
    }

    await new Promise((r) => setTimeout(r, 12000));

    console.log("\n=== request yang tercatat ===");
    for (const c of calls) console.log("  ", c);

    console.log("\nurl akhir:", page.url());
    const text = await page.evaluate(
      "document.body ? document.body.innerText.slice(0, 600) : ''"
    );
    console.log("teks:", String(text).replace(/\n{2,}/g, "\n  "));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
