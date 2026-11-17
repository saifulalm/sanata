/**
 * Probe: apakah login Threads (bloks Meta) masih berfungsi.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-threads-login.ts
 */

const { ThreadsAPI } = require("threads-api");

async function main() {
  const client = new ThreadsAPI();
  try {
    const result = await client.login(
      process.env.PROBE_USERNAME ?? "sanatatest_dummy_zzz9",
      process.env.PROBE_PASSWORD ?? "DummyPass!2345"
    );
    console.log("THREADS LOGIN OK:", JSON.stringify(result).slice(0, 300));
  } catch (error: any) {
    console.log(
      "THREADS LOGIN FAIL:",
      error?.constructor?.name,
      "|",
      String(error?.message ?? error).slice(0, 400)
    );
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
