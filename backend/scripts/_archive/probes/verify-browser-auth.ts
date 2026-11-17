/**
 * Uji modul `socialBrowserAuth.service.ts` untuk ketiga platform.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-browser-auth.ts
 */

import { browserLogin } from "@/services/socialBrowserAuth.service";

const USERNAME = process.env.PROBE_USERNAME ?? "sanatatest_dummy_zzz9";
const PASSWORD = process.env.PROBE_PASSWORD ?? "DummyPass!2345";

async function main() {
  const platforms = ["INSTAGRAM", "THREADS", "FACEBOOK"] as const;

  for (const platform of platforms) {
    console.log(`\n===== ${platform} =====`);
    const started = Date.now();
    const result = await browserLogin(platform, USERNAME, PASSWORD);
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);

    console.log("status  :", result.status);
    console.log("pesan   :", result.message);
    console.log("durasi  :", elapsed, "detik");
    console.log("userId  :", result.externalUserId ?? "(tidak ada)");
    console.log(
      "cookie  :",
      result.sessionState
        ? `${result.sessionState.cookie.split("; ").length} cookie, csrf=${
            result.sessionState.csrfToken ? "ada" : "tidak ada"
          }`
        : "(tidak ada)"
    );
  }
}

main().catch((error) => {
  console.error("GAGAL:", error);
  process.exitCode = 1;
});
