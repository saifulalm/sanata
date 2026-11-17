/**
 * Debug: apa isi respons `POST /api/v1/web/accounts/login/ajax/` di Threads?
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-threads-login-body.ts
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

    page.on("response", async (response: any) => {
      const url = response.url();
      if (!/accounts\/login\/ajax|api\/graphql/i.test(url)) return;

      let body = "";
      try {
        body = await response.text();
      } catch (error) {
        body = `<gagal: ${(error as Error)?.message}>`;
      }
      console.log(`\n[${response.status()}] ${url.slice(0, 120)} | len ${body.length}`);
      console.log(body.slice(0, 1500));
    });

    await page.goto("https://www.threads.com/login", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });
    await new Promise((r) => setTimeout(r, 2000));

    await page.type('input[type="text"]', "sanatatest_dummy_zzz9", { delay: 40 });
    await page.type('input[type="password"]', "DummyPass!2345", { delay: 40 });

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

    if (pos) await page.mouse.click(pos.x, pos.y);
    await new Promise((r) => setTimeout(r, 10000));

    const cookies = await page.cookies();
    console.log("\ncookie:", cookies.map((c) => `${c.name}=${c.value.slice(0, 12)}`).join(", "));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
