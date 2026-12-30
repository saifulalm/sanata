/**
 * Probe: simpan setelan lewat HALAMAN "Tampilan & Latar" (`/admin/site-content/appearance`),
 * lalu pastikan nilainya benar-benar tersimpan dan bisa dikembalikan.
 *
 * Jalankan:
 *   PROBE_ADMIN_EMAIL=... PROBE_ADMIN_PASSWORD=... node scripts/probe-admin-appearance-save.mjs
 *
 * Kenapa probe ini perlu ada:
 *
 *   Halaman "Tampilan & Latar" memakai komponen `SettingsForm` yang SAMA
 *   dengan `/admin/site-content`, tapi form-nya hanya berisi subset setting
 *   (grup Tampilan & Latar, Brand, Brand RUMAMESRA). Jadi jalur Server
 *   Action-nya berbeda: `setting-base:` untuk setting yang TIDAK ada di
 *   form ini tak terkirim sama sekali.
 *
 *   Kalau ada regresi di `SettingsForm` (mis. bilah simpan lepas, atau
 *   `children` merusak batas form), halaman ini yang paling cepat
 *   menandakaninya — karena form-nya jauh lebih pendek daripada
 *   `/admin/site-content` dan tidak bisa menutupi masalah.
 *
 *   Nilai yang diubah dikembalikan ke semula di akhir probe, jadi probe
 *   ini aman dijalankan berulang kali.
 */

const API_BASE = process.env.API_BASE || "http://localhost:5000/api";
const WEB_BASE = process.env.WEB_BASE || "http://localhost:5001";
const ADMIN_EMAIL = process.env.PROBE_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.PROBE_ADMIN_PASSWORD;
const PAGE = "/admin/site-content/appearance";

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set PROBE_ADMIN_EMAIL dan PROBE_ADMIN_PASSWORD untuk menjalankan probe ini.");
  process.exit(2);
}

const decodeHtml = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

/** Ambil metadata Server Action dari HTML halaman admin. */
function parseAction(html) {
  const actionId = html.match(/ACTION_ID_([a-f0-9]+)/)?.[1];
  const bound = html.match(/name="\$ACTION_2:0" value="([^"]*)"/)?.[1];
  const prev = html.match(/name="\$ACTION_2:1" value="([^"]*)"/)?.[1];
  const actionKey = html.match(/name="\$ACTION_KEY" value="([^"]*)"/)?.[1];
  if (!actionId || !bound || !prev) return null;
  return { actionId, bound, prev, actionKey };
}

/**
 * Kirim POST ke Server Action dengan override satu setting.
 *
 * Field yang TIDAK ikut dikirim tidak berubah — itulah perilaku yang
 * diharapkan Server Action: ia hanya menyimpan setting yang benar-benar
 * berubah, dibandingkan dengan nilai `setting-base:` (snapshot saat form
 * dirender).
 */
async function saveSettings(cookie, overrides) {
  const html = await (await fetch(`${WEB_BASE}${PAGE}`, { headers: { cookie } })).text();
  const meta = parseAction(html);
  if (!meta) throw new Error("Metadata Server Action tidak ditemukan di halaman.");

  const parts = [];
  const push = (name, value) => {
    parts.push(
      `--BOUNDARY\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    );
  };
  push(`$ACTION_ID_${meta.actionId}`, "");
  push("$ACTION_REF_2", "");
  if (meta.actionKey) push("$ACTION_KEY", meta.actionKey);
  push("$ACTION_2:0", decodeHtml(meta.bound));
  push("$ACTION_2:1", decodeHtml(meta.prev));
  for (const [key, value] of Object.entries(overrides)) {
    push(`setting:${key}`, value);
  }

  const body = parts.join("") + `--BOUNDARY--\r\n`;
  const res = await fetch(`${WEB_BASE}${PAGE}`, {
    method: "POST",
    headers: {
      cookie,
      "Content-Type": "multipart/form-data; boundary=BOUNDARY",
    },
    body,
  });
  return res.status;
}

/** Ambil nilai setting apa adanya dari API publik. */
async function publicSetting(key) {
  const res = await fetch(`${API_BASE}/site-content/public`, { cache: "no-store" });
  const json = await res.json();
  return json?.data?.settings?.[key] ?? null;
}

// --- 1. Login ---
const login = await fetch(`${API_BASE}/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
});
const loginJson = await login.json();
const token = loginJson?.data?.accessToken;
if (!token) {
  console.error(`Login gagal (HTTP ${login.status}).`);
  process.exit(1);
}
const cookie = `admin_access=${token}`;
console.log(`[LOGIN] admin masuk, token OK`);

// --- 2. Pastikan halaman Tampilan & Latar benar-benar merender form ---
const html = await (await fetch(`${WEB_BASE}${PAGE}`, { headers: { cookie } })).text();
const punyaForm = /<form[^>]*>/.test(html) && html.includes('name="setting:');
const punyaBilah = html.includes("sticky");
console.log(`[HALAMAN] form=${punyaForm} bilah lengket=${punyaBilah}`);
if (!punyaForm) {
  console.error("Halaman Tampilan & Latar tidak merender form pengaturan.");
  process.exit(1);
}

// --- 3. Ubah satu setting, pastikan tersimpan, lalu kembalikan ---
const KEY = "brand.primary_color";
const SEBELUM = await publicSetting(KEY);
const UJI = "#B58A4A";
console.log(`[SEBELUM] ${KEY} = ${SEBELUM}`);

const status1 = await saveSettings(cookie, { [KEY]: UJI });
console.log(`[SIMPAN] POST HTTP ${status1}`);

const sesudah = await publicSetting(KEY);
console.log(`[SESUDAH] ${KEY} = ${sesudah}`);
const tersimpan = sesudah === UJI;
console.log(`[HASIL] simpan dari halaman Tampilan & Latar: ${tersimpan ? "LULUS" : "GAGAL"}`);

// --- 4. Kembalikan nilai semula lewat halaman yang sama ---
const status2 = await saveSettings(cookie, { [KEY]: SEBELUM });
const kembali = await publicSetting(KEY);
console.log(`[KEMBALI] POST HTTP ${status2} -> ${KEY} = ${kembali}`);

const pulih = kembali === SEBELUM;
console.log(`[HASIL] nilai pulih: ${pulih ? "LULUS" : "GAGAL"}`);

if (!tersimpan || !pulih) process.exit(1);
console.log("[SELESAI] probe lulus");
