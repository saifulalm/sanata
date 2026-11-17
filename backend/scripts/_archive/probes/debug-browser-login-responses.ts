/**
 * Debug: respons apa saja yang lolos setelah submit login Instagram?
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-browser-login-responses.ts
 */

const puppeteer = require("puppeteer");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const seen: string[] = [];

  try {
    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    page.on("response", async (response: any) => {
      const url = response.url();
      const method = response.request().method();
      if (method === "OPTIONS") return;
      if (!/graphql|accounts\/login|bloks/i.test(url)) return;

      let body = "";
      try {
        body = await response.text();
      } catch (error) {
        body = `<gagal baca body: ${(error as Error)?.message}>`;
      }
      seen.push(url.slice(0, 120));
      console.log(
        `\n[${response.status()}] ${method} ${url.slice(0, 120)} | panjang body: ${body.length}`
      );
      console.log("  ada 'caa_login'? ", body.includes("caa_login"));
      console.log("  cuplikan:", body.slice(0, 200).replace(/\s+/g, " "));
    });

    await page.goto("https://www.instagram.com/accounts/login/", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });

    await page.waitForSelector('input[name="email"]', { timeout: 30000 });
    await page.type('input[name="email"]', "sanatatest_dummy_zzz9", { delay: 40 });
    await page.type('input[name="pass"]', "DummyPass!2345", { delay: 40 });
    await page.keyboard.press("Enter");

    await new Promise((r) => setTimeout(r, 12000));

    console.log("\n=== total respons tertangkap:", seen.length, "===");
    console.log("url akhir:", page.url());
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
