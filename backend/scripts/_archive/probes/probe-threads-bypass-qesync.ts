/**
 * Probe:能否绕过 `qe/sync`（已 404）完成 Threads 登录。
 *
 * `threads-api` 的 `encryptPassword()` 依赖 `syncLoginExperiments()` 返回的
 * 响应头：
 *   - `ig-set-password-encryption-key-id`
 *   - `ig-set-password-encryption-pub-key`
 *
 * 这两个头在别的端点（`GET /api/v1/accounts/login/`）同样会下发，所以可以
 * 直接把 `syncLoginExperiments` 替换成"去别的端点抓头"的实现。
 *
 * 运行：
 *   cd backend && npx tsx scripts/probe-threads-bypass-qesync.ts
 */

const axios = require("axios");
const { ThreadsAPI } = require("threads-api");

/** 库里打包后的 Android 应用版本号（threads-api/build/dynamic-data.js）。 */
const LATEST_ANDROID_APP_VERSION = "291.0.0.31.111";

/** 从备用端点抓取密码加密公钥头。 */
async function fetchPubKeyHeaders() {
  const response = await axios.get("https://i.instagram.com/api/v1/accounts/login/", {
    headers: {
      "User-Agent": `Barcelona ${LATEST_ANDROID_APP_VERSION} Android`,
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    },
    validateStatus: () => true,
  });
  return response.headers ?? {};
}

async function main() {
  const client = new ThreadsAPI({ verbose: true, locale: "id-ID" });

  // 覆盖掉会 404 的 qe/sync。
  client.syncLoginExperiments = async function patched() {
    const headers = await fetchPubKeyHeaders();
    const keyId = headers["ig-set-password-encryption-key-id"];
    const pubKey = headers["ig-set-password-encryption-pub-key"];
    console.log("[patch] keyId:", keyId, "| pubKey?:", Boolean(pubKey));
    if (!keyId || !pubKey) {
      throw new Error("备用端点未下发公钥头");
    }
    return { headers };
  };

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
