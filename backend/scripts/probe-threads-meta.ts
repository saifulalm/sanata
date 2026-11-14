/** Men dumping meta tag Threads untuk menentukan pemetaan field yang benar. */
async function main() {
  const url = "https://www.threads.net/@zuck";
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    },
  });
  const html = await res.text();
  const metas = html.match(/<meta[^>]+>/g) ?? [];
  for (const m of metas) {
    if (/og:|description|title/i.test(m)) console.log(m.slice(0, 300));
  }
  const t = html.match(/<title>([^<]*)<\/title>/i)?.[1];
  console.log("TITLE:", t);
  console.log("hasThreadsCount:", /(\d[\d.,]*)\s*Threads/.test(html));
  console.log("snippet bio-ish:", (html.match(/"biography":"([^"]*)"/) || [])[1]);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
