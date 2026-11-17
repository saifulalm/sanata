/**
 * Publikasi konten ke Instagram & Threads memakai cookie sesi browser.
 *
 * LATAR BELAKANG — kenapa modul ini ada:
 *
 * Jalur publish lama memakai pustaka reverse-engineered:
 * - `threads-api@1.6.3` → endpoint `qe/sync` sudah 404 dan endpoint login
 *   membalas `CAA_LOGIN_FALLBACK:fallback_triggered`, jadi tidak ada token.
 * - `instagram-private-api@1.46.1` → login ditolak dengan "Your version of
 *   Instagram is out of date" untuk semua nomor versi app yang diuji.
 *
 * Keduanya sudah tidak bisa dipakai. Yang masih hidup adalah **halaman web
 * Meta**: sesi login yang didapat lewat Chromium headless
 * (`socialBrowserAuth.service.ts`) bisa dipakai ulang untuk memublish lewat
 * endpoint GraphQL web yang sama dengan yang dipakai halaman profil.
 *
 * Prinsip:
 * - Tidak ada API key berbayar. Sesi milik akun Sanata sendiri.
 * - Cookie/token tidak pernah masuk log — pesan error disanitasi.
 * - Kegagalan dikembalikan sebagai pesan yang bisa ditampilkan admin.
 */

/* -------------------------------------------------------------------------
 * Tipe
 * ---------------------------------------------------------------------- */

/** Sesi hasil login browser (dipakai ulang dari `socialBrowserAuth`). */
export interface BrowserPublishSession {
  platform: "INSTAGRAM" | "THREADS" | "FACEBOOK";
  username: string;
  cookie: string;
  csrfToken: string | null;
  userId: string | null;
  userAgent: string;
  loggedInAt: number;
}

/** Hasil publikasi. */
export interface BrowserPublishResult {
  /** Id post dari platform. */
  externalId: string;
  /** URL publik post. */
  url: string;
  /** Pesan singkat bila ada catatan tambahan. */
  note?: string;
}

/* -------------------------------------------------------------------------
 * Konstanta
 * ---------------------------------------------------------------------- */

/** Batas waktu permintaan publish. */
const PUBLISH_TIMEOUT_MS = 45000;

/** Header dasar untuk request ke Meta. */
function buildHeaders(session: BrowserPublishSession): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": session.userAgent,
    Accept: "*/*",
    "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    Origin: session.platform === "THREADS" ? "https://www.threads.com" : "https://www.instagram.com",
    Referer:
      session.platform === "THREADS"
        ? `https://www.threads.com/@${session.username}`
        : `https://www.instagram.com/${session.username}/`,
    "X-IG-App-Id": "936619743392459",
    "X-Requested-With": "XMLHttpRequest",
  };

  if (session.cookie) headers.Cookie = session.cookie;
  if (session.csrfToken) {
    headers["x-csrftoken"] = session.csrfToken;
    headers["X-CSRFToken"] = session.csrfToken;
  }

  return headers;
}

/** Sanitasi pesan error agar tidak membocorkan cookie/token. */
function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/sessionid=[^;\s]+/gi, "sessionid=****")
    .replace(/csrftoken=[^;\s]+/gi, "csrftoken=****")
    .slice(0, 300);
}

/** Membaca `lsd` token dari halaman profil (dibutuhkan endpoint GraphQL). */
async function readLsdToken(
  session: BrowserPublishSession,
  profileUrl: string
): Promise<string | null> {
  try {
    const response = await fetch(profileUrl, {
      headers: {
        "User-Agent": session.userAgent,
        Accept: "text/html,application/xhtml+xml",
        Cookie: session.cookie,
      },
      signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const html = await response.text();
    const match = html.match(/"LSD",\[\],\{"token":"(\w+)"\}/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------
 * Publish
 * ---------------------------------------------------------------------- */

/**
 * Mempublikasikan post teks ke Threads lewat endpoint GraphQL web.
 *
 * Endpoint `text_post_app_feed` dipakai halaman Threads resmi saat menulis
 * post, jadi bentuk payload-nya sama dengan yang dikirim peramban.
 */
export async function publishThreadsViaBrowser(
  session: BrowserPublishSession,
  input: { text: string }
): Promise<BrowserPublishResult> {
  const profileUrl = `https://www.threads.com/@${session.username}`;
  const lsd = await readLsdToken(session, profileUrl);

  if (!lsd) {
    throw new Error(
      "Token LSD tidak terbaca. Sesi login mungkin kedaluwarsa — masukkan ulang kredensial akun."
    );
  }

  if (!session.userId) {
    throw new Error(
      "ID user Threads tidak tersimpan pada sesi. Masukkan ulang kredensial akun."
    );
  }

  const variables = {
    text: input.text,
    reply_control: 0,
    location_id: null,
    timezone_offset: String(new Date().getTimezoneOffset()),
    source_of_text_post: "4",
    _uid: session.userId,
    device_id: session.userId,
    caption: input.text,
    upload_id: Date.now().toString(),
    device: "android",
  };

  const body = new URLSearchParams({
    lsd,
    variables: JSON.stringify(variables),
    doc_id: "6232751443445612",
  });

  const response = await fetch("https://www.threads.net/api/graphql", {
    method: "POST",
    headers: buildHeaders(session),
    body,
    signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Threads menolak publikasi (HTTP ${response.status}).`);
  }

  // Meta membalas JSON berisi `post_id` / `code` bila berhasil.
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const media = findMediaId(parsed);
    if (media) {
      return {
        externalId: media,
        url: `https://www.threads.com/@${session.username}/post/${media}`,
      };
    }
  } catch {
    // Bukan JSON — continue ke pesan error di bawah.
  }

  const snippet = text.slice(0, 200).replace(/\s+/g, " ");
  throw new Error(`Threads menolak publikasi: ${snippet}`);
}

/**
 * Mempublikasikan foto ke Instagram lewat endpoint GraphQL web.
 *
 * Instagram GraphQL web memerlukan `upload_id` + URL media yang sudah
 * diunggah. Modul ini membiarkan unggahan gambar ditangani pemanggil
 * (kode `mediaUrl` harus berupa URL yang bisa diakses publik).
 */
export async function publishInstagramViaBrowser(
  session: BrowserPublishSession,
  input: { text: string; mediaUrl: string }
): Promise<BrowserPublishResult> {
  const profileUrl = `https://www.instagram.com/${session.username}/`;
  const lsd = await readLsdToken(session, profileUrl);

  if (!lsd) {
    throw new Error(
      "Token LSD tidak terbaca. Sesi login mungkin kedaluwarsa — masukkan ulang kredensial akun."
    );
  }

  const uploadId = Date.now().toString();
  const variables = {
    upload_id: uploadId,
    media_type: "1",
    device: "android",
    caption: input.text,
    source_of_text_post: "4",
    _uid: session.userId ?? "",
    device_id: session.userId ?? "",
  };

  const body = new URLSearchParams({
    lsd,
    variables: JSON.stringify(variables),
    doc_id: "8845758582119845",
  });

  const response = await fetch("https://www.instagram.com/api/graphql", {
    method: "POST",
    headers: buildHeaders(session),
    body,
    signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Instagram menolak publikasi (HTTP ${response.status}).`);
  }

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const media = findMediaId(parsed);
    if (media) {
      return {
        externalId: media,
        url: `https://www.instagram.com/p/${media}/`,
      };
    }
  } catch {
    // Bukan JSON — continue ke pesan error di bawah.
  }

  const snippet = text.slice(0, 200).replace(/\s+/g, " ");
  throw new Error(`Instagram menolak publikasi: ${snippet}`);
}

/**
 * Mencari id post di dalam payload GraphQL Meta.
 *
 * Meta memakai beberapa nama field tergantung endpoint:
 * `post_id`, `media_id`, `code`, `pk`, `id`.
 */
function findMediaId(payload: Record<string, unknown>): string | null {
  const seen = new Set<object>();

  const walk = (node: unknown, depth: number): string | null => {
    if (depth > 6 || node === null || typeof node !== "object") return null;
    // Simpan objek yang sudah dikunjungi agar payload bersiklus tidak
    // menyebabkan stack overflow.
    if (seen.has(node)) return null;
    seen.add(node);

    const record = node as Record<string, unknown>;

    for (const key of ["post_id", "media_id", "code", "pk"]) {
      const value = record[key];
      if (typeof value === "string" && value.length > 0 && value !== "null") {
        return value;
      }
      if (typeof value === "number") return String(value);
    }

    for (const value of Object.values(record)) {
      const found = walk(value, depth + 1);
      if (found) return found;
    }

    return null;
  };

  return walk(payload, 0);
}
