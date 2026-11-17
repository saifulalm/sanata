/**
 * Probe: apakah halaman login Threads & Facebook bisa dipakai Chromium headless?
 *
 * Instagram sudah terbukti berhasil lewat browser. Probe ini memeriksa
 * apakah Threads (threads.net) dan Facebook (facebook.com) punya form login
 * yang bisa diisi otomatis, dan cookie apa yanguu turun.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-puppeteer-threads-facebook-login.ts
 */

const puppeteer = require("puppeteer");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Target yang diperiksa. */
const TARGETS = [
  { name: "THREADS", url: "https://www.threads.net/login" },
  { name: "FACEBOOK", url: "https://www.facebook.com/login" },
];

async function inspect(page: { goto: Function; evaluate: Function; cookies: Function }, target: { name: string; url: string }) {
  console.log(`\n===== ${target.name} =====`);
  try {
    const response = await page.goto(target.url, {
      waitUntil: "domcontentloaded",
      timeout: 45000,
    });
    console.log("status:", response?.status());
    await new Promise((r) => setTimeout(r, 3500));

    const info = await page.evaluate(`(() => {
      const inputs = Array.from(document.querySelectorAll('input')).map((el) => ({
        name: el.getAttribute('name'),
        type: el.getAttribute('type'),
        id: el.id,
        placeholder: el.getAttribute('placeholder'),
        ariaLabel: el.getAttribute('aria-label'),
        visible: Boolean(el.offsetParent),
      }));
      return {
        url: location.href,
        title: document.title,
        inputs,
        bodyStart: document.body ? document.body.innerText.slice(0, 350) : '',
      };
    })()`);

    console.log("judul:", info.title);
    console.log("url:", info.url);
    console.log("input terlihat:", JSON.stringify(info.inputs.filter((i) => i.visible), null, 2));
    console.log("teks:", info.bodyStart.replace(/\n{2,}/g, "\n"));

    const cookies = await page.cookies();
    console.log("cookie:", cookies.map((c) => c.name).join(", ") || "(kosong)");
  } catch (error) {
    console.log("GAGAL:", (error as Error)?.message);
  }
}

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    for (const target of TARGETS) {
      await inspect(page as never, target);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e?.message ?? e);
  process.exitCode = 1;
});
