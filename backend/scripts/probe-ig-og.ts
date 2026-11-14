/** Menampilkan og:description mentah dari halaman post Instagram. */
async function loadPuppeteer() {
  const mod = require("puppeteer");
  return mod as { launch: (o: Record<string, unknown>) => Promise<any> };
}
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

async function main() {
  const { launch } = await loadPuppeteer();
  const browser = await launch({ headless: "shell", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  await page.setUserAgent(UA);
  await page.setViewport({ width: 1280, height: 900 });
  const urls = [
    "https://www.instagram.com/instagram/reel/Dfp2916y8mk/",
    "https://www.instagram.com/instagram/reel/Dfpi5ubhRsN/",
    "https://www.instagram.com/instagram/reel/DfkYarGBOtk/",
  ];
  for (const url of urls) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3000));
    const raw = await page.evaluate(`(() => {
      var doc = globalThis.document;
      function m(p){var e=doc.querySelector('meta[property="'+p+'"]');return e?e.getAttribute('content'):null;}
      function n(k){var e=doc.querySelector('meta[name="'+k+'"]');return e?e.getAttribute('content'):null;}
      var t=doc.querySelector('time');
      return { ogDesc: m('og:description'), desc: n('description'), time: t?(t.getAttribute('datetime')||t.textContent):null };
    })()`);
    console.log("=== " + url);
    console.log("  ogDesc:", JSON.stringify(raw.ogDesc));
    console.log("  desc  :", JSON.stringify(raw.desc));
    console.log("  time  :", raw.time);
  }
  await browser.close().catch(() => undefined);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
