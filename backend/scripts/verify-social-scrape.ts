/**
 * Verifikasi fungsi scraping Instagram/Threads versi perbaikan.
 * Menguji: profil, link post, dan detail post (caption + like + tanggal).
 */
import {
  fetchInstagramProfile,
  fetchInstagramPosts,
  fetchThreadsProfile,
  fetchThreadsPosts,
} from "@/services/social.service";

async function main() {
  console.log("=== THREADS PROFIL ===");
  const tp = await fetchThreadsProfile("zuck");
  console.log(JSON.stringify(tp, null, 2));

  console.log("\n=== THREADS POSTS (limit 3) ===");
  const tposts = await fetchThreadsPosts("zuck", 3);
  console.log(
    JSON.stringify(
      tposts.map((p) => ({
        id: p.externalId,
        url: p.url,
        caption: p.caption?.slice(0, 80),
        author: p.authorHandle,
        like: p.likeCount,
        posted: p.postedAt?.toISOString(),
        media: p.mediaUrl ? "ada" : null,
      })),
      null,
      2
    )
  );

  console.log("\n=== INSTAGRAM PROFIL ===");
  const ip = await fetchInstagramProfile("instagram");
  console.log(JSON.stringify(ip, null, 2));

  console.log("\n=== INSTAGRAM POSTS (limit 3) ===");
  const iposts = await fetchInstagramPosts("instagram", 3);
  console.log(
    JSON.stringify(
      iposts.map((p) => ({
        id: p.externalId,
        url: p.url,
        caption: p.caption?.slice(0, 80),
        like: p.likeCount,
        comment: p.commentCount,
        posted: p.postedAt?.toISOString(),
        media: p.mediaUrl ? "ada" : null,
      })),
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
