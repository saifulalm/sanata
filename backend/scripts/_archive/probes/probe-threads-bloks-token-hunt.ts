/**
 * Probe: cari token IGT di dalam respons JSON bloks.
 *
 * `threads-api` ethersa `Bearer IGT:2:<token>` dari body HTML. Meta kini
 * membalas JSON berisi layout bloks. Kalau token tetap ada, mungkin di
 * field lain (mis. `authorization`, `auth_token`, `session`).
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/probe-threads-bloks-token-hunt.ts
 */

const axios = require("axios");
const crypto = require("crypto");

const BASE_API_URL = "https://i.instagram.com";
const LOGIN_URL = `${BASE_API_URL}/api/v1/bloks/apps/com.bloks.www.bloks.caa.login.async.send_login_request/`;
const BLOKS_VERSION = "5f56efad68e1edec7801f630b5c122704ec5378adbee6609a448f105f34a9c73";
const LATEST_ANDROID_APP_VERSION = "291.0.0.31.111";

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
  return {
    time,
    password: Buffer.concat([
      Buffer.from([1, keyId]),
      iv,
      sizeBuffer,
      rsaEncrypted,
      authTag,
      aesEncrypted,
    ]).toString("base64"),
  };
}

/** Pola yang mungkin memuat token. */
const PATTERNS = [
  /Bearer IGT:2:[A-Za-z0-9_+/=-]+/g,
  /IGT:2:[A-Za-z0-9_+/=-]{20,}/g,
  /"authorization"\s*:\s*"([^"]{20,})"/gi,
  /"auth_token"\s*:\s*"([^"]{20,})"/gi,
  /"session_token"\s*:\s*"([^"]{20,})"/gi,
  /"access_token"\s*:\s*"([^"]{20,})"/gi,
  /"login_token"\s*:\s*"([^"]{20,})"/gi,
  /"bloks_token"\s*:\s*"([^"]{20,})"/gi,
  /"token"\s*:\s*"([A-Za-z0-9_+/=-]{40,})"/gi,
];

async function main() {
  const headers = await fetchPubKeyHeaders();
  const keyId = Number(headers["ig-set-password-encryption-key-id"]);
  const pubKey = headers["ig-set-password-encryption-pub-key"];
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
      server_params: { credential_type: "password", device_id: "android-probe-0000001" },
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

  const body = typeof response.data === "string" ? response.data : JSON.stringify(response.data);
  console.log("status:", response.status, "| panjang:", body.length);

  for (const pattern of PATTERNS) {
    const matches = body.match(pattern);
    if (matches) {
      console.log(`POCOK ${pattern}:`, matches.slice(0, 3).map((m) => String(m).slice(0, 80)));
    }
  }

  // Cari kata kunci bermakna di body.
  for (const keyword of [
    "fallback",
    "CAA_LOGIN",
    "challenge",
    "checkpoint",
    "two_factor",
    "invalid",
    "error",
    "user_id",
    "pk_id",
  ]) {
    const idx = body.toLowerCase().indexOf(keyword.toLowerCase());
    if (idx >= 0) {
      console.log(`\n--- konteks "${keyword}" @${idx} ---`);
      console.log(body.slice(Math.max(0, idx - 120), idx + 220).replace(/\s+/g, " "));
    }
  }
}

main().catch((e) => {
  console.error("GAGAL:", e);
  process.exitCode = 1;
});
