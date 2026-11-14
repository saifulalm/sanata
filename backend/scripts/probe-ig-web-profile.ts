/** Probe endpoint web_profile_info Instagram (dipakai scraper open source 2026). */
const APP_ID = "936619743392459"; // app id web resmi yang dipakai halaman publik

async function main() {
  const targets = ["instagram", "sanata.construction", "sanata.construction.id"];
  for (const username of targets) {
    const url = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${username}`;
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
          "x-ig-app-id": APP_ID,
          Accept: "application/json",
        },
      });
      const text = await res.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      const user = parsed?.data?.user;
      console.log(
        `${res.status} ${username} len=${text.length} ->`,
        user
          ? {
              username: user.username,
              full_name: user.full_name,
              followers: user.edge_followed_by?.count,
              posts: user.edge_owner_to_timeline_media?.count,
              edges: user.edge_owner_to_timeline_media?.edges?.length,
            }
          : text.slice(0, 160)
      );
    } catch (e) {
      console.log("ERR", username, (e as Error).message);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
