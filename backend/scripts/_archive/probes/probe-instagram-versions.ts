/**
 * Probe: cari versi aplikasi Android Instagram yang diterima Meta.
 *
 * Cara kerja:
 * 1. Override `state.constants.APP_VERSION` / `APP_VERSION_CODE`.
 * 2. Panggil endpoint login dengan kredensial dummy.
 * 3. Bedakan jenis error:
 *    - "Your version of Instagram is out of date"  → versi DITOLAK.
 *    - "invalid_user" / "bad_password"             → versi DITERIMA.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-instagram-versions.ts
 */

const mod = require("instagram-private-api");
const Ctor = mod.IgApiClient;

/** Kandidat versi: [APP_VERSION, APP_VERSION_CODE]. */
const VERSIONS: Array<[string, string]> = [
  ["222.0.0.13.114", "350696709"], // bawaan pustaka (2023)
  ["269.0.0.18.75", "314665256"],
  ["300.0.0.29.110", "369923248"],
  ["319.0.0.25.116", "406525526"],
  ["330.0.0.29.115", "458607573"],
  ["339.0.0.18.111", "520212955"],
  ["347.0.0.37.93", "611039988"],
  ["371.0.0.42.109", "712128471"],
  ["385.0.0.44.113", "802756490"],
  ["398.0.0.46.116", "916209210"],
];

async function probe([version, versionCode]: [string, string]) {
  const client = new Ctor();

  // Override konstanta lewat objek `constants` milik state.
  client.state.constants.APP_VERSION = version;
  client.state.constants.APP_VERSION_CODE = versionCode;

  // Pustaka tidak pernah memanggil `generateDevice()` di constructor, padahal
  // endpoint login mewajibkan `device_id`, `uuid`, dan `phone_id`.
  client.state.generateDevice(`probe-${versionCode}`);

  try {
    await client.request.send({ method: "GET", url: "/api/v1/accounts/login/" });
  } catch {
    // Status error tidak masalah — yang penting header pubkey terbaca.
  }

  try {
    await client.account.login("sanatatest_dummy_zzz9", "DummyPass!2345");
    return `${version} -> LOGIN OK (tak terduga)`;
  } catch (error: any) {
    const message = String(error?.message ?? error);
    if (message.toLowerCase().includes("out of date")) {
      return `${version} -> DITOLAK (versi out of date)`;
    }
    if (message.toLowerCase().includes("invalid_user")) {
      return `${version} -> DITERIMA (invalid_user = versi OK)`;
    }
    return `${version} -> ${error?.constructor?.name}: ${message.slice(0, 120)}`;
  }
}

async function main() {
  for (const candidate of VERSIONS) {
    const result = await probe(candidate);
    console.log(result);
  }
}

main().catch((error) => {
  console.error("GAGAL:", error);
  process.exitCode = 1;
});
