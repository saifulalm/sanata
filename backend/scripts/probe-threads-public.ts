/** Probe beberapa jalur baca Threads publik untuk cari yang masih hidup. */
import { fetchPublicPostLinks, fetchThreadsPublicProfile } from "@/services/socialPublicFallback.service";

async function main() {
  const urls = [
    "https://www.threads.net/@zuck",
    "https://www.threads.com/@zuck",
    "https://www.threads.net/@zuck?__a=1&__d=dis",
    "https://www.threads.net/api/graphql",
    "https://www.threads.net/oembed?url=https://www.threads.net/@zuck",
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
          Accept: "text/html,application/json",
        },
      });
      const text = await res.text();
      const title = text.match(/<title>([^<]*)<\/title>/i)?.[1] ?? null;
      console.log(`${res.status} len=${text.length} ${url}`);
      console.log(
        `   title=${title} | userData=${text.includes("userData")} | loginWall=${/Log in|Log in with/i.test(
          text.slice(0, 3000)
        )}`
      );
    } catch (e) {
      console.log("ERR", url, (e as Error).message);
    }
  }

  console.log("\n--- fallback puppeteer ---");
  const profile = await fetchThreadsPublicProfile("zuck");
  console.log("profile:", profile);
  const links = await fetchPublicPostLinks("https://www.threads.net/@zuck");
  console.log("links:", links.length, links.slice(0, 3));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
