/**
 * Probe: apakah Chromium headless bisa memuat halaman login Meta?
 *
 * Kalau bisa, jalur login berbasis browser (cookie `sessionid`/`csrftoken`)
 * menggantikan pustaka reverse-engineered yang sudah basi.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-puppeteer-meta-login.ts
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

    const response = await page.goto(
      "https://www.instagram.com/accounts/login/",
      { waitUntil: "domcontentloaded", timeout: 45000 }
    );

    console.log("status:", response?.status());
    const title = await page.title();
    console.log("judul:", title);

    const url = page.url();
    console.log("url:", url);

    // Deteksi apakah halaman login benar-benar termuat.
    const hasLoginForm = await page.evaluate(`(() => {
      const input = document.querySelector('input[name="username"]');
      const password = document.querySelector('input[name="password"]');
      return {
        adaInputUsername: Boolean(input),
        adaInputPassword: Boolean(password),
        jumlahInput: document.querySelectorAll('input').length,
      };
    })()`);
    console.log("form login:", JSON.stringify(hasLoginForm));

    // Ambil cookie yang tersedia (tanpa login) untuk lihat namanya.
    const cookies = await page.cookies();
    console.log("nama cookie:", cookies.map((c) => c.name).join(", ") || "(kosong)");
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("GAGAL:", e?.message ?? e);
  process.exitCode = 1;
});
