/**
 * Uji jalur baca Instagram/Threads tanpa login:
 * 1. Scraping profil Instagram via Puppeteer.
 * 2. Ambil profil Threads via threads-api (tanpa login).
 */
import { scrapePublicPage, fetchThreadsProfile } from "@/services/social.service";

async function main() {
  console.log("=== SCRAPE INSTAGRAM (Puppeteer) ===");
  for (const url of [
    "https://www.instagram.com/sanata.construction/",
    "https://www.instagram.com/instagram/",
  ]) {
    try {
      const res = await scrapePublicPage(url);
      console.log(`OK   ${url}`);
      console.log("     title      :", res.title);
      console.log("     desc       :", res.description?.slice(0, 120));
      console.log("     postLinks  :", res.postLinks.length, res.postLinks.slice(0, 3));
      console.log("     text       :", res.text?.replace(/\s+/g, " ").slice(0, 160));
    } catch (error) {
      console.log(
        `FAIL ${url} -> ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`
      );
    }
  }

  console.log("\n=== PROFIL THREADS (threads-api, tanpa login) ===");
  try {
    const profile = await fetchThreadsProfile("zuck");
    console.log("OK   threads zuck ->", {
      username: profile.username,
      displayName: profile.displayName,
      followers: profile.followers,
      postCount: profile.postCount,
    });
  } catch (error) {
    console.log(
      "FAIL threads ->",
      error instanceof Error ? error.message.slice(0, 300) : String(error)
    );
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
