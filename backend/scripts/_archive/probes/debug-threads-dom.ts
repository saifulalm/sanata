/**
 * Debug: apa yang sebenarnya ada di DOM halaman login Threads?
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/debug-threads-dom.ts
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

    await page.goto("https://www.threads.com/login", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });
    await new Promise((r) => setTimeout(r, 2500));

    const info = await page.evaluate(`(() => {
      const describe = (el) => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName,
          type: el.getAttribute('type'),
          name: el.getAttribute('name'),
          id: el.id || null,
          placeholder: el.getAttribute('placeholder'),
          role: el.getAttribute('role'),
          text: (el.innerText || '').trim().slice(0, 30),
          ariaLabel: el.getAttribute('aria-label'),
          visible: Boolean(el.offsetParent),
          rect: { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) },
        };
      };
      return {
        inputs: Array.from(document.querySelectorAll('input')).map(describe),
        buttons: Array.from(document.querySelectorAll('button')).map(describe),
        roleButtons: Array.from(document.querySelectorAll('[role="button"]')).map(describe),
        forms: Array.from(document.querySelectorAll('form')).map((f) => ({
          action: f.getAttribute('action'),
          method: f.getAttribute('method'),
        })),
        url: location.href,
      };
    })()`);

    console.log(JSON.stringify(info, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
