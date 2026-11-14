/** Probe oEmbed Threads — jalur baca caption post tanpa login. */
async function main() {
  const postUrl = "https://www.threads.net/@zuck/post/DfihFPxkaZ1";
  const urls = [
    `https://www.threads.net/oembed?url=${encodeURIComponent(postUrl)}`,
    `https://graph.facebook.com/v18.0/instagram_oembed?url=${encodeURIComponent(postUrl)}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
        },
      });
      const text = await res.text();
      console.log(`${res.status} ${url.slice(0, 80)}...`);
      console.log("   ", text.slice(0, 400));
    } catch (e) {
      console.log("ERR", url, (e as Error).message);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
