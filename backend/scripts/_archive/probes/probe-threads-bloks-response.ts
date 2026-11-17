/**
 * Probe: apa yang sebenarnya dikembalikan endpoint bloks login Threads?
 *
 * `threads-api` membaca `response.data` dari axios, lalu mem-parse
 * `Bearer IGT:2:<token>` di dalamnya. Kalau `.data` undefined, berarti
 * respons Meta tidak berbentuk teks HTML seperti yang diharapkan.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-threads-bloks-response.ts
 */

const axios = require("axios");
const crypto = require("crypto");

const BASE_API_URL = "https://i.instagram.com";
const LOGIN_URL = `${BASE_API_URL}/api/v1/bloks/apps/com.bloks.www.bloks.caa.login.async.send_login_request/`;
const BLOKS_VERSION = "5f56efad68e1edec7801f630b5c122704ec5378adbee6609a448f105f34a9c73";
const SIGNATURE_KEY = "9193488027538fd3450b83b7d05286d4ca9599a0f7eeed90d8c85925698a05dc";
const LATEST_ANDROID_APP_VERSION = "291.0.0.31.111";

/** Ambil公钥头 dari endpoint login. */
async function fetchPubKeyHeaders() {
  const response = await axios.get(`${BASE_API_URL}/api/v1/accounts/login/`, {
    headers: {
      "User-Agent": `Barcelona ${LATEST_ANDROID_APP_VERSION} Android`,
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    },
    validateStatus: () => true,
  });
  return response.headers ?? {};
}

/** Enkripsi password dengan RSA+AES-GCM, sama seperti threads-api. */
function encryptPassword(password: string, keyId: number, pubKeyB64: string) {
  const randKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const rsaEncrypted = crypto.publicEncrypt(
    {
      key: Buffer.from(pubKeyB64, "base64").toString(),
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    randKey
  );
  const cipher = crypto.createCipheriv("aes-256-gcm", randKey, iv);
  const time = Math.floor(Date.now() / 1000).toString();
  cipher.setAAD(Buffer.from(time));
  const aesEncrypted = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  const sizeBuffer = Buffer.alloc(2, 0);
  sizeBuffer.writeInt16LE(rsaEncrypted.byteLength, 0);
  const authTag = cipher.getAuthTag();
  const payload = Buffer.concat([
    Buffer.from([1, keyId]),
    iv,
    sizeBuffer,
    rsaEncrypted,
    authTag,
    aesEncrypted,
  ]).toString("base64");
  return { time, password: payload };
}

async function main() {
  const headers = await fetchPubKeyHeaders();
  const keyId = Number(headers["ig-set-password-encryption-key-id"]);
  const pubKey = headers["ig-set-password-encryption-pub-key"];
  console.log("keyId:", keyId, "| pubKey?:", Boolean(pubKey));

  const enc = encryptPassword(
    process.env.PROBE_PASSWORD ?? "DummyPass!2345",
    keyId,
    pubKey
  );

  const params = encodeURIComponent(
    JSON.stringify({
      client_input_params: {
        password: `#PWD_INSTAGRAM:4:${enc.time}:${enc.password}`,
        contact_point: process.env.PROBE_USERNAME ?? "sanatatest_dummy_zzz9",
        device_id: "android-probe-0000001",
      },
      server_params: {
        credential_type: "password",
        device_id: "android-probe-0000001",
      },
    })
  );
  const clientContext = encodeURIComponent(
    JSON.stringify({ bloks_version: BLOKS_VERSION, styles_id: "instagram" })
  );

  const response = await axios.post(
    LOGIN_URL,
    `params=${params}&bk_client_context=${clientContext}&bloks_versioning_id=${BLOKS_VERSION}`,
    {
      headers: {
        "User-Agent": `Barcelona ${LATEST_ANDROID_APP_VERSION} Android`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      responseType: "text",
      validateStatus: () => true,
    }
  );

  console.log("status:", response.status);
  console.log("content-type:", response.headers["content-type"]);
  const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data);
  console.log("panjang body:", body.length);
  console.log("body (2000 karakter pertama):\n", body.slice(0, 2000));
  console.log("\nada token IGT?", body.includes("Bearer IGT:2:"));
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
