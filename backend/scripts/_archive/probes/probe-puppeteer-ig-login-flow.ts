/**
 * Probe: login Instagram penuh lewat Chromium headless.
 *
 * Ini adalah calon pengganti pustaka `instagram-private-api` yang sudah
 * basi (Meta membalas "Your version of Instagram is out of date").
 *
 * Alur:
 * 1. Buka halaman login Instagram.
 * 2. Isi username + password.
 * 3. Klik tombol Masuk.
 * 4. Periksa hasilnya:
 *    - "Incorrect username or password" → jalur login BERHASIL (kredensial dummy
 *      memang salah, tapi mekanismenya jalan).
 *    - Redirect ke /accounts/login?challenge → Meta meminta checkpoint.
 *    - Halaman login tetap + pesan lain → catat pesannya.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-puppeteer-ig-login-flow.ts
 */

const puppeteer = require("puppeteer");

const USERNAME = process.env.PROBE_USERNAME ?? "sanatatest_dummy_zzz9";
const PASSWORD = process.env.PROBE_PASSWORD ?? "DummyPass!2345";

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

    // Tangkap respons login untuk memastikan mekanismenya benar-benar jalan.
    const loginResponses: Array<{ url: string; status: number; body: string }> = [];
    page.on("response", async (response) => {
      const url = response.url();
      if (
        /\/accounts\/login\/|\/api\/graphql|login_experiment/i.test(url) &&
        response.request().method() !== "OPTIONS"
      ) {
        try {
          const body = await response.text();
          loginResponses.push({ url: url.slice(0, 140), status: response.status(), body });
        } catch {
          // Body tidak terbaca (mis. redirect) — abaikan.
        }
      }
    });

    await page.goto("https://www.instagram.com/accounts/login/", {
      waitUntil: "networkidle2",
      timeout: 60000,
    });

    // Nama field Instagram berubah dari `username`/`password` menjadi
    // `email`/`pass` (terverifikasi 2026-11-15 lewat probe DOM).
    await page.waitForSelector('input[name="email"]', { timeout: 30000 });
    console.log("form login muncul");

    await page.type('input[name="email"]', USERNAME, { delay: 40 });
    await page.type('input[name="pass"]', PASSWORD, { delay: 40 });
    console.log("kredensial diisi");

    // Submit lewat keyboard karena tombol submit berada di overlay.
    await page.keyboard.press("Enter");
    console.log("enter ditekan");

    // Beri waktu Meta memproses balasan login.
    await new Promise((r) => setTimeout(r, 8000));

    const url = page.url();
    console.log("url setelah submit:", url);

    console.log("\n=== respons jaringan login ===");
    for (const r of loginResponses) {
      console.log(`\n[${r.status}] ${r.url}`);
      console.log(r.body.slice(0, 700));
    }

    const bodyText = await page.evaluate(
      "document.body ? document.body.innerText.slice(0, 800) : ''"
    );
    console.log("\n=== teks halaman ===");
    console.log(bodyText.replace(/\n{3,}/g, "\n\n"));

    const cookies = await page.cookies();
    console.log("\nnama cookie:", cookies.map((c) => c.name).join(", ") || "(kosong)");
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e?.message ?? e);
  process.exitCode = 1;
});
