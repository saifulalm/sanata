/**
 * Uji cepat modul media sosial opensource.
 * Menjalankan scraping halaman publik Threads (tanpa login) untuk memverifikasi
 * bahwa skrip browser berbasis string berjalan tanpa error `__name`.
 */
import { scrapePublicPage, listPlatforms } from "../src/services/social.service";

async function main() {
  console.log("PLATFORMS:", JSON.stringify(listPlatforms(), null, 2));

  const url = process.argv[2] ?? "https://www.threads.net/@sanata.construction";
  console.log("SCRAPE:", url);
  const result = await scrapePublicPage(url, { waitMs: 4000 });
  console.log("HASIL:", JSON.stringify(result, null, 2).slice(0, 2000));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("GAGAL:", err?.message ?? err);
    process.exit(1);
  });
