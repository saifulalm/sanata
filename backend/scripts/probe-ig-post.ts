/** Ambil link post dari profil IG publik, lalu uji ambil detail post. */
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
  await page.goto("https://www.instagram.com/instagram/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await new Promise((r) => setTimeout(r, 4000));
  for (let i = 0; i < 3; i++) {
    await page.evaluate("globalThis.window.scrollBy(0, globalThis.window.innerHeight)");
    await new Promise((r) => setTimeout(r, 1500));
  }
  const links = await page.evaluate(`(() => {
    var doc = globalThis.document;
    return Array.prototype.slice.call(doc.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]'))
      .map(function(a){return a.getAttribute('href');})
      .filter(Boolean).slice(0,5);
  })()`);
  console.log("IG links:", links);
  await browser.close().catch(() => undefined);

  for (const l of links.slice(0, 2)) {
    const url = l.startsWith("http") ? l : "https://www.instagram.com" + l;
    const b2 = await launch({ headless: "shell", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
    try {
      const p2 = await b2.newPage();
      await p2.setUserAgent(UA);
      await p2.setViewport({ width: 1280, height: 900 });
      await p2.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      await new Promise((r) => setTimeout(r, 3500));
      const out = await p2.evaluate(`(() => {
        var doc = globalThis.document;
        function meta(p){var e=doc.querySelector('meta[property="'+p+'"]');return e?e.getAttribute('content'):null;}
        function named(n){var e=doc.querySelector('meta[name="'+n+'"]');return e?e.getAttribute('content'):null;}
        var time = doc.querySelector('time');
        return { title: doc.title, ogDesc: meta('og:description'), desc: named('description'), ogImage: meta('og:image') ? meta('og:image').slice(0,80) : null, time: time ? (time.getAttribute('datetime')||time.textContent) : null };
      })()`);
      console.log(url, JSON.stringify(out).slice(0, 600));
    } finally {
      await b2.close().catch(() => undefined);
    }
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
