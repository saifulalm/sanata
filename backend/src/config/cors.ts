/**
 * Resolver daftar origin yang diizinkan untuk CORS (HTTP) dan Socket.IO.
 *
 * Latar belakang:
 * `CLIENT_URL` hanya berisi satu origin (mis. `http://localhost:5001`).
 * Selama pengembangan lokal, panel admin sering diakses lewat
 * `http://127.0.0.1:5001` — hostname berbeda, origin berbeda, sehingga
 * browser memblokir XHR dan panel menampilkan "Backend admin tidak dapat
 * dijangkau" padahal backend sehat.
 *
 * Aturan:
 * - Origin yang-listed eksplisit selalu diizinkan.
 * - Varian loopback dari origin loopback yang-listed juga diizinkan
 *   (`localhost` <-> `127.0.0.1` <-> `[::1]`, port sama).
 * - Varian HTTPS/HTTP dengan host sama TIDAK otomatis diizinkan, kecuali
 *   keduanya loopback pada mode pengembangan.
 * - Di produksi tidak ada(origin) yang diizinkan otomatis; hanya daftar
 *   eksplisit dari `CLIENT_URL` / `ADDITIONAL_CLIENT_URLS`.
 */

import { env } from "@/config/env";

/** Origin loopback yang sering dipakai browser saat pengembangan lokal. */
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]", "::1"];

/**
 * Urai origin menjadi bagian-bagiannya.
 *
 * @param origin URL origin, misalnya `http://localhost:5001`.
 * @returns Objek `{ protocol, host, port }` atau `null` bila tak valid.
 */
function parseOrigin(origin: string): { protocol: string; host: string; port: string } | null {
  try {
    const url = new URL(origin);
    return {
      protocol: url.protocol,
      // `URL.host` memuat port; pisahkan agar bisa dibandingkan.
      host: url.hostname.toLowerCase(),
      port: url.port || (url.protocol === "https:" ? "443" : "80"),
    };
  } catch {
    return null;
  }
}

/**
 * Apakah hostname termasuk loopback (localhost / 127.0.0.1 / ::1).
 */
function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.includes(host);
}

/**
 * Susun daftar origin yang diizinkan.
 *
 * Sumber:
 * - `CLIENT_URL` (wajib).
 * - `ADDITIONAL_CLIENT_URLS` — daftar origin tambahan dipisah koma (opsional).
 *
 * @returns Daftar origin unik yang boleh memanggil API backend.
 */
export function resolveAllowedOrigins(): string[] {
  const configured = [env.clientUrl, ...(env.additionalClientUrls ?? [])]
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  const origins = new Set<string>();

  for (const origin of configured) {
    origins.add(origin);

    const parsed = parseOrigin(origin);
    if (!parsed) continue;

    // Tambahkan varian loopback untuk origin loopback: accessing lewat
    // `127.0.0.1` harus tetap boleh saat origin utama `localhost`.
    if (isLoopbackHost(parsed.host)) {
      for (const host of LOOPBACK_HOSTS) {
        origins.add(`${parsed.protocol}//${host}:${parsed.port}`);
        origins.add(`${parsed.protocol}//${host}`);
      }
    }
  }

  return Array.from(origins);
}

/**
 * Cek apakah sebuah origin diizinkan.
 *
 * @param origin Origin dari header `Origin`, atau `undefined` untuk
 *               permintaan non-browser (curl, health check, SSR server).
 * @returns `true` bila origin diizinkan, `false` bila tidak.
 */
export function createOriginChecker() {
  const allowed = resolveAllowedOrigins();
  const allowedParsed = allowed
    .map((origin) => ({ origin, parsed: parseOrigin(origin) }))
    .filter((item) => item.parsed !== null);

  return (origin: string | undefined): boolean => {
    // Permintaan tanpa header Origin (curl, SSR internal, health check)
    // tidak perlu CORS — biarkan lewat.
    if (!origin) return true;

    const parsed = parseOrigin(origin);
    if (!parsed) return false;

    const exactMatch = allowedParsed.find((item) => item.origin === origin);
    if (exactMatch) return true;

    // Varian loopback: hostname berbeda tapi host + port sama.
    if (isLoopbackHost(parsed.host)) {
      return allowedParsed.some(
        (item) =>
          item.parsed !== null &&
          isLoopbackHost(item.parsed.host) &&
          item.parsed.port === parsed.port
      );
    }

    return false;
  };
}

/**
 * Delegate CORS untuk paket `cors` (Express) dan Socket.IO.
 *
 * KEDUA pustaka memanggil opsi `origin` dengan kontrak yang sama:
 * `origin(requestOrigin, callback)` — argumen pertama adalah string origin
 * (bukan objek request!), dan allowance diberikan lewat callback.
 *
 * PERINGATAN: kalau callback tak pernah dipanggil, request akan menggantung
 * tanpa respons — gejalanya terlihat seperti backend mati padahal server
 * sehat. Selalu panggil `callback(null, allow)`.
 *
 * @returns Fungsi yang cocok dengan API opsi `origin` pada kedua pustaka.
 */
export function createCorsOriginDelegate(): (
  requestOrigin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => void {
  const checker = createOriginChecker();

  return (requestOrigin, callback) => {
    callback(null, checker(requestOrigin));
  };
}
