/**
 * Uji langsung fungsi profil Instagram dari service yang bermasalah.
 * Menjalankan jalur kode yang sama dengan panel admin.
 */
import { fetchInstagramProfile } from "@/services/social.service";

async function main() {
  for (const username of ["instagram", "sanata.construction"]) {
    try {
      const profile = await fetchInstagramProfile(username);
      console.log(`OK   ${username} ->`, {
        username: profile.username,
        displayName: profile.displayName,
        followers: profile.followers,
        postCount: profile.postCount,
      });
    } catch (error) {
      console.log(
        `FAIL ${username} ->`,
        error instanceof Error ? error.message.slice(0, 300) : String(error)
      );
    }
  }
}

main().catch((e) => {
  console.error("GAGAL TOTAL:", e);
  process.exitCode = 1;
});
