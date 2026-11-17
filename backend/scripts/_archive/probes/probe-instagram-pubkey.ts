/**
 * Probe: apakah `instagram-private-api` bisa login bila `qe/sync` (endpoint
 * yang sudah 404) dilewati dengan cara mem-'seed' passwordEncryptionPubKey
 * dari header respons endpoint lain.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-instagram-pubkey.ts
 */

const mod = require("instagram-private-api");
const Ctor = mod.IgApiClient;

async function main() {
  const client = new Ctor();

  // Seed kunci enkripsi password dari header respons endpoint ringan.
  try {
    await client.request.send({ method: "GET", url: "/api/v1/accounts/login/" });
  } catch {
    // Status error tidak masalah — yang penting header sudah terbaca.
  }

  console.log(
    "pubKey tersedia:",
    Boolean(client.state.passwordEncryptionPubKey),
    "| keyId:",
    client.state.passwordEncryptionKeyId
  );

  const s = client.state;
  console.log("pubKey nilai:", String(s.passwordEncryptionPubKey).slice(0, 60));
  console.log("csrf:", s.cookieCsrfToken, "| deviceId:", s.deviceId, "| uuid:", s.uuid);

  // Hipotesis: deviceId/uuid belum dibuat karena `generateDevice()` tidak
  // dipanggil constructor. Panggil manual lalu ulangi.
  s.generateDevice("probe-seed");
  console.log(
    "SETELAH generateDevice -> deviceId:",
    s.deviceId,
    "| uuid:",
    s.uuid,
    "| phoneId:",
    s.phoneId
  );

  try {
    const enc = client.account.encryptPassword("DummyPass!2345");
    console.log("encryptPassword OK:", enc.encrypted.slice(0, 40));
  } catch (error: any) {
    console.log("encryptPassword FAIL:", String(error?.message ?? error).slice(0, 300));
  }

  // Sekarang coba login — TIDAK memanggil qe/sync lagi karena pubKey sudah ada.
  try {
    const user = await client.account.login(
      process.env.PROBE_USERNAME ?? "sanatatest_dummy_zzz9",
      process.env.PROBE_PASSWORD ?? "DummyPass!2345"
    );
    console.log("LOGIN OK:", JSON.stringify(user).slice(0, 200));
  } catch (error: any) {
    console.log(
      "LOGIN FAIL:",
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
