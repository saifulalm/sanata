/**
 * Debug: respons & error setelah submit login Threads & Facebook.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-threads-facebook-login.ts
 */

const puppeteer = require("puppeteer");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const TARGETS = [
  {
    name: "THREADS",
    url: "https://www.threads.com/login",
    user: 'input[type="text"]',
    pass: 'input[type="password"]',
  },
  {
    name: "FACEBOOK",
    url: "https://www.facebook.com/login",
    user: 'input[name="email"]',
    pass: 'input[name="pass"]',
  },
];

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    for (const target of TARGETS) {
      console.log(`\n========== ${target.name} ==========`);

      const page = await browser.newPage();
      await page.setUserAgent(USER_AGENT);
      await page.setViewport({ width: 1280, height: 900 });

      page.on("response", async (response: any) => {
        const url = response.url();
        const method = response.request().method();
        if (method === "OPTIONS") return;
        if (!/graphql|login|bloks|api\/v1/i.test(url)) return;
        if (url.endsWith(".js") || url.includes(".js?")) return;

        let body = "";
        try {
          body = await response.text();
        } catch (error) {
          body = `<gagal: ${(error as Error)?.message}>`;
        }
        console.log(
          `  [${response.status()}] ${method} ${url.slice(0, 110)} | len ${body.length} | caa_login=${body.includes("caa_login")}`
        );
        console.log(`     ${body.slice(0, 220).replace(/\s+/g, " ")}`);
      });

      page.on("pageerror", (error: Error) => {
        console.log("  [pageerror]", error.message.slice(0, 200));
      });

      try {
        await page.goto(target.url, {
          waitUntil: "networkidle2",
          timeout: 60000,
        });
        console.log("  halaman dimuat:", page.url());

        await page.waitForSelector(target.user, { timeout: 30000 });
        await page.type(target.user, "sanatatest_dummy_zzz9", { delay: 40 });
        await page.type(target.pass, "DummyPass!2345", { delay: 40 });
        console.log("  kredensial diisi");

        await page.keyboard.press("Enter");
        await new Promise((r) => setTimeout(r, 10000));

        console.log("  url akhir:", page.url());
        const text = await page.evaluate(
          "document.body ? document.body.innerText.slice(0, 500) : ''"
        );
        console.log("  teks:", String(text).replace(/\n{2,}/g, "\n    "));
        const cookies = await page.cookies();
        console.log("  cookie:", cookies.map((c) => c.name).join(", "));
      } catch (error) {
        console.log(
          "  ERROR:",
          error instanceof Error ? error.message : JSON.stringify(error)
        );
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
