/** Probe ambil caption + metadata dari satu halaman post (IG & Threads) via Chromium. */
async function loadPuppeteer() {
  const mod = require("puppeteer");
  return mod as { launch: (o: Record<string, unknown>) => Promise<any> };
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

async function probe(url: string) {
  const { launch } = await loadPuppeteer();
  const browser = await launch({ headless: "shell", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const page = await browser.newPage();
    await page.setUserAgent(UA);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3500));
    const out = await page.evaluate(`(() => {
      var doc = globalThis.document;
      function meta(p){var e=doc.querySelector('meta[property="'+p+'"]');return e?e.getAttribute('content'):null;}
      function named(n){var e=doc.querySelector('meta[name="'+n+'"]');return e?e.getAttribute('content'):null;}
      var time = doc.querySelector('time');
      return {
        title: doc.title,
        ogDesc: meta('og:description'),
        desc: named('description'),
        ogImage: meta('og:image'),
        ogTitle: meta('og:title'),
        time: time ? (time.getAttribute('datetime') || time.textContent) : null,
        jsonld: Array.prototype.slice.call(doc.querySelectorAll('script[type="application/ld+json"]')).map(function(s){return (s.textContent||'').slice(0,400);})
      };
    })()`);
    console.log(url, "\n  ", JSON.stringify(out, null, 2).slice(0, 1200));
  } finally {
    await browser.close().catch(() => undefined);
  }
}

async function main() {
  await probe("https://www.instagram.com/p/DfihFPxkaZ1/");
  console.log("---");
  await probe("https://www.threads.net/@zuck/post/DfihFPxkaZ1");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
