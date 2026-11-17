/**
 * Probe: apa struktur DOM halaman login Instagram nowadays?
 *
 * Selector `input[name="username"]` tidak ditemukan — kemungkinan React
 * merender form di dalam shadow DOM, atau nama field-nya berubah.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-ig-login-dom.ts
 */

const puppeteer = require("puppeteer");

async function main() {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    );
    await page.setViewport({ width: 1280, height: 900 });

    await page.goto("https://www.instagram.com/accounts/login/", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });
    await new Promise((r) => setTimeout(r, 3000));

    const info = await page.evaluate(`(() => {
      const inputs = Array.from(document.querySelectorAll('input')).map((el) => ({
        name: el.getAttribute('name'),
        type: el.getAttribute('type'),
        placeholder: el.getAttribute('placeholder'),
        ariaLabel: el.getAttribute('aria-label'),
        id: el.id,
        visible: Boolean(el.offsetParent),
      }));
      const buttons = Array.from(document.querySelectorAll('button')).map((el) => ({
        type: el.getAttribute('type'),
        text: (el.innerText || '').slice(0, 40),
      }));
      return {
        inputCount: inputs.length,
        inputs,
        buttonCount: buttons.length,
        buttons: buttons.slice(0, 10),
        hasShadowRoot: Boolean(document.querySelector('#react-root')?.shadowRoot),
        bodySnippet: document.body.innerText.slice(0, 400),
      };
    })()`);

    console.log(JSON.stringify(info, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e?.message ?? e);
  process.exitCode = 1;
});
