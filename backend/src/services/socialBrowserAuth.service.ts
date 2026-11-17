/**
 * Login media sosial berbasis Chromium headless (Instagram / Threads / Facebook).
 *
 * LATAR BELAKANG — kenapa modul ini ada:
 *
 * Dua pustaka reverse-engineered yang pernah dipakai aplikasi ini sudah
 * TIDAK LAGI BEKERJA karena Meta mengubah endpoint internalnya:
 *
 * - `instagram-private-api@1.46.1` (publish terakhir: Mar 2024) — endpoint
 *   `/api/v1/accounts/login/` membalas **"Your version of Instagram is out of
 *   date"**. Sudah diuji dengan 10 nomor versi aplikasi berbeda (222 → 398)
 *   dan semuanya ditolak, jadi penyebabnya bukan nomor versi, melainkan
 *   signature key + experiments payload yang sudah basi.
 * - `threads-api@1.6.3` (publish terakhir: Jul 2023) — endpoint
 *   `/api/v1/qe/sync/` membalas 404 sehingga_pubkey_ password tak pernah
 *   diperoleh. Bahkan setelah pubkey diambil dari endpoint lain, endpoint
 *   login bloks membalas JSON `CAA_LOGIN_FALLBACK:fallback_triggered`
 *   tanpa token `IGT:2`.
 *
 * Yang MASIH hidup adalah halaman login web Meta. Modul ini memakai
 * Chromium headless (Puppeteer) untuk:
 *
 * 1. Membuka halaman login resmi platform.
 * 2. Mengisi kredensial lewat DOM (bukan request forging).
 * 3. Membaca balasan Meta untuk membedakan "kredensial salah" (login
 *    berhasil secara mekanis) vs "checkpoint / 2FA / akun terkunci".
 * 4. Mengekstrak cookie sesi (`sessionid`, `csrftoken`, `ds_user_id`, ...)
 *    yang nanti dipakai untuk publish.
 *
 * Prinsip:
 * - Tidak ada API key berbayar. Semua relying pada akun Sanata sendiri.
 * - Kredensial & cookie tidak pernah masuk log — pesan error disanitasi.
 * - Timeout ketat di setiap langkah supaya request admin tidak menggantung.
 * - Kegagalan tidak(exception) dilempar ke atas sebagai crash; dikembalikan
 *   sebagai hasil terstruktur supaya pemanggil bisa menampilkan pesan yang
 *   berguna di panel admin.
 */

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Platform yang didukung modul ini. */
export type BrowserLoginPlatform = "INSTAGRAM" | "THREADS" | "FACEBOOK";

/** Hasil percobaan login. */
export type BrowserLoginStatus =
  /** Login berhasil — cookie sesi tersimpan. */
  | "SUCCESS"
  /** Kredensial ditolak Meta (password/username salah). */
  | "INVALID_CREDENTIALS"
  /** Meta meminta verifikasi tambahan (checkpoint / 2FA). */
  | "CHALLENGE_REQUIRED"
  /** Halaman login tidak bisa diakses / tidak ditemukan (mis. Meta mengubah DOM). */
  | "PAGE_UNAVAILABLE"
  /** Gagal teknis lain (timeout, jaringan, browser gagal start). */
  | "ERROR";

/** Hasil lengkap percobaan login lewat browser. */
export interface BrowserLoginResult {
  status: BrowserLoginStatus;
  /** Pesan yang aman ditampilkan ke admin (tanpa kredensial). */
  message: string;
  /** Cookie sesi yang berhasil dikumpulkan (tanpa nilai_until diisi). */
  sessionState: BrowserSessionState | null;
  /** ID user platform bila Meta menyediakannya di halaman. */
  externalUserId: string | null;
}

/** Sesi hasil login browser — disimpan terenkripsi di database. */
export interface BrowserSessionState {
  /** Platform asal sesi. */
  platform: BrowserLoginPlatform;
  /** Handle akun. */
  username: string;
  /** Header `Cookie` lengkap, siap dipakai untuk request HTTP. */
  cookie: string;
  /** Token CSRF Meta (`csrftoken`). */
  csrfToken: string | null;
  /** ID user numerik (kalau ada). */
  userId: string | null;
  /** User agent yang dipakai saat login — harus sama saat publish. */
  userAgent: string;
  /** Waktu login (epoch ms). */
  loggedInAt: number;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** User agent desktop. Harus konsisten antara login dan publish. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Batas waktu membuka halaman login. */
const NAVIGATION_TIMEOUT_MS = 60000;

/** Batas waktu menunggu elemen form muncul. */
const FORM_TIMEOUT_MS = 30000;

/** Batas waktu menunggu balasan login. */
const LOGIN_RESPONSE_TIMEOUT_MS = 30000;

/** Cookie sesi yang memang berguna disimpan. */
const SESSION_COOKIE_NAMES = [
  "sessionid",
  "sessionid_us",
  "ds_user_id",
  "user_id",
  "csrftoken",
  "mid",
  "datr",
  "ig_did",
  "wd",
  "fr",
  "sb",
  "dpr",
  "psid",
  "ps_nts",
];

/* -------------------------------------------------------------------------
 * Util internal
 * ---------------------------------------------------------------------- */

/** Sanitasi pesan error agar tidak membocorkan cookie/token. */
function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/sessionid=[^;\s]+/gi, "sessionid=****")
    .replace(/csrftoken=[^;\s]+/gi, "csrftoken=****")
    .replace(/password[^;\s]*=[^;\s]+/gi, "password=****")
    .slice(0, 300);
}

/** Memuat `puppeteer` secara lazy (tidak di-load saat boot API). */
function loadPuppeteer(): {
  launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser>;
} {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require("puppeteer");
  return mod as {
    launch: (opts: Record<string, unknown>) => Promise<PuppeteerBrowser>;
  };
}

/** Tipe browser minimal yang dipakai modul ini. */
type PuppeteerBrowser = {
  newPage: () => Promise<PuppeteerPage>;
  close: () => Promise<void>;
};

/** Tipe halaman minimal yang dipakai modul ini. */
type PuppeteerPage = {
  setUserAgent: (ua: string) => Promise<void>;
  setViewport: (opts: { width: number; height: number }) => Promise<void>;
  goto: (url: string, opts: { waitUntil?: string; timeout?: number }) => Promise<unknown>;
  waitForSelector: (selector: string, opts: { timeout: number }) => Promise<unknown>;
  type: (selector: string, text: string, opts?: { delay?: number }) => Promise<void>;
  keyboard: { press: (key: string) => Promise<void> };
  mouse: { click: (x: number, y: number) => Promise<void> };
  evaluate: <T>(fn: ((arg: never) => T) | string, arg?: unknown) => Promise<T>;
  cookies: () => Promise<Array<{ name: string; value: string }>>;
  url: () => string;
  content: () => Promise<string>;
  on: (event: string, handler: (...args: never[]) => void) => void;
  close: () => Promise<void>;
};

/** Konfigurasi per platform: URL login + selector form. */
interface PlatformLoginConfig {
  /** Halaman login resmi platform. */
  loginUrl: string;
  /** Selector input username/email. */
  usernameSelector: string;
  /** Selector input password. */
  passwordSelector: string;
  /** Selector tombol submit — dipakai kalau Enter tidak memicu submit. */
  submitSelector: string | null;
  /** Teks tombol submit (fallback saat selector tidak cocok). */
  submitText: string;
  /** Pola URL yang menandakan halaman sesi aktif. */
  loggedInUrlPattern: RegExp;
}

/**
 * Konfigurasi tiap platform.
 *
 * Nama field diverifikasi langsung dari DOM Meta pada 2026-11-15:
 * - Instagram: `input[name="email"]` + `input[name="pass"]`.
 * - Facebook:  `input[name="email"]` + `input[name="pass"]`.
 * - Threads:   input TANPA atribut `name` — harus dicari lewat
 *   `input[type="text"]` dan `input[type="password"]`.
 */
const PLATFORM_CONFIG: Record<BrowserLoginPlatform, PlatformLoginConfig> = {
  INSTAGRAM: {
    loginUrl: "https://www.instagram.com/accounts/login/",
    usernameSelector: 'input[name="email"]',
    passwordSelector: 'input[name="pass"]',
    submitSelector: 'input[type="submit"]',
    submitText: "Log in",
    loggedInUrlPattern: /instagram\.com\/(?!accounts\/login)/i,
  },
  THREADS: {
    loginUrl: "https://www.threads.com/login",
    usernameSelector: 'input[type="text"]',
    passwordSelector: 'input[type="password"]',
    submitSelector: null,
    submitText: "Log in",
    loggedInUrlPattern: /threads\.(com|net)\/(?!login)/i,
  },
  FACEBOOK: {
    loginUrl: "https://www.facebook.com/login",
    usernameSelector: 'input[name="email"]',
    passwordSelector: 'input[name="pass"]',
    submitSelector: 'input[type="submit"]',
    submitText: "Log in",
    loggedInUrlPattern: /facebook\.com\/(?!login)/i,
  },
};

/* -------------------------------------------------------------------------
 * Login
 * ---------------------------------------------------------------------- */

/**
 * Melakukan login ke platform lewat Chromium headless.
 *
 * Tidak melempar exception untuk kegagalan yang diharapkan — hasilnya
 * dikembalikan sebagai `BrowserLoginResult` supaya pemanggil bisa
 * menampilkan pesan yang tepat di panel admin.
 */
export async function browserLogin(
  platform: BrowserLoginPlatform,
  username: string,
  password: string
): Promise<BrowserLoginResult> {
  const config = PLATFORM_CONFIG[platform];
  let browser: PuppeteerBrowser | null = null;

  try {
    const puppeteer = loadPuppeteer();
    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-blink-features=AutomationControlled",
      ],
    });

    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_USER_AGENT);
    await page.setViewport({ width: 1280, height: 900 });

    // Tangkap balasan login Meta agar hasilnya deterministik — bukan
    // ditebak dari teks halaman (teks bisa berubah kapan saja).
    //
    // Nilai disimpan lewat holder object + accessor. Alasannya: TypeScript
    // melakukan control-flow narrowing pada variabel biasa, dan assignment
    // di dalam callback `page.on(...)` tidak terlihat oleh analyzer —
    // akibatnya variabel dianggap `null` selamanya.
    const captured: { payload: Record<string, unknown> | null } = {
      payload: null,
    };
    const readCaptured = (): Record<string, unknown> | null => captured.payload;

    page.on("response", ((response: {
      url: () => string;
      status: () => number;
      request: () => { method: () => string };
      text: () => Promise<string>;
    }) => {
      const url = response.url();
      if (!/\/api\/graphql|accounts\/login|bloks/i.test(url)) return;
      if (response.request().method() === "OPTIONS") return;

      void response
        .text()
        .then((body) => {
          // Dua bentuk balasan login Meta:
          // 1. Instagram/Facebook — GraphQL `caa_login_web` dengan
          //    `error_code` / `error_message`.
          // 2. Threads — endpoint `accounts/login/ajax/` dengan
          //    `{ user: true, authenticated: false, status: "ok" }`.
          if (body.includes("caa_login")) {
            try {
              const parsed = JSON.parse(body) as {
                data?: Record<string, Record<string, unknown>>;
              };
              const entry =
                parsed.data?.caa_login_web ?? parsed.data?.caa_login;
              if (entry) captured.payload = entry;
            } catch {
              // Body bukan JSON — abaikan.
            }
            return;
          }

          if (body.includes('"authenticated"')) {
            try {
              const parsed = JSON.parse(body) as Record<string, unknown>;
              captured.payload = {
                ...parsed,
                error_code: parsed.authenticated === false ? "INVALID" : null,
                error_message:
                  parsed.authenticated === false
                    ? "Username atau password salah."
                    : null,
              };
            } catch {
              // Body bukan JSON — abaikan.
            }
          }
        })
        .catch(() => {
          // Body tidak terbaca — abaikan.
        });
    }) as never);

    // Navigasi ke halaman login.
    //
    // WAJIB memakai `networkidle2`, bukan `domcontentloaded`: halaman login
    // Meta dirender React dan form submit baru aktif setelah bundle selesai
    // dimuat. Dengan `domcontentloaded`, penekanan Enter tidak memicu
    // submit sama sekali sehingga login selalu "gagal tanpa pesan".
    const response = await page.goto(config.loginUrl, {
      waitUntil: "networkidle2",
      timeout: NAVIGATION_TIMEOUT_MS,
    });

    const status = (response as { status?: () => number } | undefined)?.status?.() ?? 0;
    if (status >= 400) {
      return {
        status: "PAGE_UNAVAILABLE",
        message: `Halaman login ${platform} tidak dapat diakses (HTTP ${status}).`,
        sessionState: null,
        externalUserId: null,
      };
    }

    // Tunggu form login muncul. Meta mengubah DOM secara berkala, jadi
    // kegagalan di sini berarti "perlu perbarui selector", bukan error
    // kredensial.
    try {
      await page.waitForSelector(config.usernameSelector, { timeout: FORM_TIMEOUT_MS });
    } catch {
      return {
        status: "PAGE_UNAVAILABLE",
        message:
          `Form login ${platform} tidak ditemukan. Struktur halaman Meta berubah — ` +
          "perlu pembaruan selector.",
        sessionState: null,
        externalUserId: null,
      };
    }

    await page.type(config.usernameSelector, username, { delay: 40 });
    await page.type(config.passwordSelector, password, { delay: 40 });

    // Submit.
    //
    // Strategi dua tahap:
    // 1. Klik tombol submit bila bisa ditemukan (via selector atau teks).
    //    Tombol Instagram/Facebook berada di overlay sehingga `click()`
    //    biasa gagal — karena itu diklik lewat koordinat mouse.
    // 2. Kalau tombol tidak ketemu, tekan Enter dari field password.
    //
    // Threads TIDAK bereaksi terhadap Enter — form-nya hanya menerima
    // klik tombol, jadi tahap 1 wajib untuk platform itu.
    const submitted = await submitLoginForm(page, config);
    if (!submitted) {
      await page.keyboard.press("Enter");
    }

    // Tunggu balasan login.
    const deadline = Date.now() + LOGIN_RESPONSE_TIMEOUT_MS;
    while (Date.now() < deadline && !readCaptured()) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    const currentUrl = page.url();
    const cookies = await page.cookies();
    const sessionCookie = cookies.find(
      (c) => c.name === "sessionid" || c.name === "sessionid_us"
    );

    //_CASE 1 — Meta membalas "kredensial salah": mekanismenya jalan, dan
    // kalau cookie sesi tetap muncul berarti login justru BERHASIL.
    if (sessionCookie) {
      const sessionState = buildSessionState(
        platform,
        username,
        cookies,
        await readUserId(page)
      );
      return {
        status: "SUCCESS",
        message: `Login ${platform} berhasil.`,
        sessionState,
        externalUserId: sessionState?.userId ?? null,
      };
    }

    //_CASE 2 — Meta membalas error spesifik lewat GraphQL.
    const loginResult = readCaptured();
    if (loginResult) {
      const message = extractLoginMessage(loginResult);
      const errorCode = String(loginResult.error_code ?? "");

      if (isChallengeError(errorCode, message, currentUrl)) {
        return {
          status: "CHALLENGE_REQUIRED",
          message:
            `Login ${platform} meminta verifikasi tambahan (checkpoint/2FA). ` +
            "Selesaikan verifikasi di browser, lalu simpan ulang sesi.",
          sessionState: null,
          externalUserId: null,
        };
      }

      if (isInvalidCredentialError(errorCode, message, currentUrl)) {
        return {
          status: "INVALID_CREDENTIALS",
          message: `Username atau password ${platform} salah.`,
          sessionState: null,
          externalUserId: null,
        };
      }

      if (message) {
        return {
          status: "ERROR",
          message: `Login ${platform} gagal: ${message}`,
          sessionState: null,
          externalUserId: null,
        };
      }
    }

    //_CASE 3 — Tidak ada cookie dan tidak ada payload: baca teks halaman
    // untuk pesan terakhir.
    const bodyText = await readBodyText(page);
    if (isInvalidCredentialError("", bodyText, currentUrl)) {
      return {
        status: "INVALID_CREDENTIALS",
        message: `Username atau password ${platform} salah.`,
        sessionState: null,
        externalUserId: null,
      };
    }
    if (isChallengeError("", bodyText, currentUrl)) {
      return {
        status: "CHALLENGE_REQUIRED",
        message:
          `Login ${platform} meminta verifikasi tambahan (checkpoint/2FA). ` +
          "Selesaikan verifikasi di browser, lalu simpan ulang sesi.",
        sessionState: null,
        externalUserId: null,
      };
    }

    return {
      status: "ERROR",
      message:
        `Login ${platform} gagal tanpa pesan yang bisa dibaca. ` +
        `URL akhir: ${currentUrl.slice(0, 120)}`,
      sessionState: null,
      externalUserId: null,
    };
  } catch (error) {
    return {
      status: "ERROR",
      message: `Login ${platform} gagal: ${safeErrorMessage(error)}`,
      sessionState: null,
      externalUserId: null,
    };
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}

/**
 * Mencoba clk tombol submit form login.
 *
 * Mengembalikan `true` bila tombol ditemukan dan diklik, `false` bila
 * tidak — pemanggil lalu memakai Enter sebagai cadangan.
 */
async function submitLoginForm(
  page: PuppeteerPage,
  config: PlatformLoginConfig
): Promise<boolean> {
  // Cari koordinat tombol submit di dalam browser. Koordinat diambil di
  // dalam konteks browser (bukan fungsi) agar helper `__name` hasil
  // transpilasi tsx/esbuild tidak ikut terserialisasi — kalau ikut,
  // eksekusi di browser gagal dengan "ReferenceError: __name is not defined".
  const position = (await page.evaluate(`(() => {
    const selectors = ${JSON.stringify(
      [config.submitSelector].filter(Boolean)
    )};
    const candidates = [];

    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        candidates.push(el);
      }
    }

    // Hanya elemen yang benar-benar terlihat yang layak diklik. Meta
    // menyisakan <input type="submit"> yang transparan (0x0 piksel) sebagai
    // fallback native browser — kalau elemen itu dipakai, klik tidak pernah
    // sampai ke tombol yang sebenarnya.
    const visible = candidates.filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    // Fallback: cari elemen yang teksnya persis "Log in" (tombol Meta
    // adalah DIV[role="button"], bukan <button>).
    if (visible.length === 0) {
      const wanted = ${JSON.stringify(config.submitText)}.toLowerCase();
      for (const el of document.querySelectorAll('[role="button"], button')) {
        const text = (el.innerText || '').trim().toLowerCase();
        if (text !== wanted) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) visible.push(el);
      }
    }

    if (visible.length === 0) return null;

    const rect = visible[0].getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  })()`)) as { x: number; y: number } | null;

  if (!position) return false;

  try {
    await page.mouse.click(position.x, position.y);
    return true;
  } catch {
    return false;
  }
}

/**
 * Membaca pesan error dari payload login Meta.
 *
 * `error_message` Meta tidak selalu string — pada respons Facebook ia
 * berupa objek `{ text: "...", inline_style_ranges: [...] }`. Karena itu
 * pesan diekstrak dari bentuk-bentuk yang berbeda.
 */
export function extractLoginMessage(payload: Record<string, unknown>): string {
  const raw = payload.error_message ?? payload.message;

  if (typeof raw === "string") return raw;

  if (raw && typeof raw === "object") {
    const text = (raw as { text?: unknown }).text;
    if (typeof text === "string") return text;
  }

  return "";
}

/** Menyusun objek sesi dari cookie yang dikumpulkan. */
function buildSessionState(
  platform: BrowserLoginPlatform,
  username: string,
  cookies: Array<{ name: string; value: string }>,
  userId: string | null
): BrowserSessionState {
  const usable = cookies.filter((c) => SESSION_COOKIE_NAMES.includes(c.name));
  const csrf = cookies.find((c) => c.name === "csrftoken")?.value ?? null;

  return {
    platform,
    username,
    cookie: usable.map((c) => `${c.name}=${c.value}`).join("; "),
    csrfToken: csrf,
    userId,
    userAgent: BROWSER_USER_AGENT,
    loggedInAt: Date.now(),
  };
}

/** Membaca id user Meta dari halaman (kalau ada di DOM). */
async function readUserId(page: PuppeteerPage): Promise<string | null> {
  try {
    const result = await page.evaluate(`(() => {
      const match = document.documentElement.innerHTML.match(/"user_id"\\s*:\\s*"(\\d+)"/);
      if (match) return match[1];
      const link = document.querySelector('a[href*="/_u/"]');
      if (link) {
        const href = link.getAttribute('href') || '';
        const m = href.match(/_u\\/(\\d+)/);
        if (m) return m[1];
      }
      return null;
    })()`);
    return typeof result === "string" ? result : null;
  } catch {
    return null;
  }
}

/** Membaca teks halaman (dipotong) untuk pesan error terakhir. */
async function readBodyText(page: PuppeteerPage): Promise<string> {
  try {
    const text = await page.evaluate(
      "document.body ? document.body.innerText.slice(0, 1500) : ''"
    );
    return typeof text === "string" ? text : "";
  } catch {
    return "";
  }
}

/** Mendeteksi apakah Meta meminta verifikasi tambahan. */
function isChallengeError(
  errorCode: string,
  message: string,
  url: string
): boolean {
  const haystack = `${errorCode} ${message} ${url}`.toLowerCase();
  return (
    haystack.includes("checkpoint") ||
    haystack.includes("challenge") ||
    haystack.includes("two_factor") ||
    haystack.includes("two-factor") ||
    haystack.includes("verification") ||
    haystack.includes("confirm_you_are")
  );
}

/** Mendeteksi apakah Meta menolak kredensial. */
function isInvalidCredentialError(
  errorCode: string,
  message: string,
  url: string
): boolean {
  const haystack = `${errorCode} ${message} ${url}`.toLowerCase();
  return (
    haystack.includes("invalid_user") ||
    haystack.includes("bad_password") ||
    haystack.includes("incorrect") ||
    haystack.includes("wrong password") ||
    haystack.includes("isn't connected to an account") ||
    haystack.includes("not connected to an account") ||
    haystack.includes("login information you entered is incorrect") ||
    // Kode generik dari normalisasi balasan Threads.
    haystack.includes("invalid")
  );
}
