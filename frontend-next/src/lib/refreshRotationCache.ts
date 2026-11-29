/**
 * Cache rotasi refresh token (sisi server).
 *
 * MASALAH
 * -------
 * Backend mencabut refresh token lama setiap kali rotasi berhasil (replay
 * protection). Namun browser bisa mengirim beberapa request BERBARINGAN yang
 * masih membawa refresh token LAMA — misalnya navigasi utama plus prefetch
 * RSC dari sidebar. Hanya satu dari request itu yang akan berhasil merotasi;
 * sisanya menerima 401 "Refresh token expired or revoked" karena tokennya
 * sudah dicabut oleh request yang menang.
 *
 * Efeknya fatal: proxy menganggap sesi sudah mati, MENGHAPUS cookie refresh,
 * lalu admin terlempar ke halaman login padahal barusan login berhasil.
 *
 * SOLUSI
 * ------
 * Simpan "penerus" setiap refresh token yang baru saja dirotasi, lengkap
 * dengan access token penggantinya. Request berikutnya yang masih membawa
 * refresh token lama bisa memakai penerus itu — hasilnya identik dengan
 * hasil rotasi, dan cookie browser diperbarui ke token yang benar.
 *
 * Cache ini memakai `globalThis` supaya tetap satudespite Next.js membundel
 * tiap entry point (proxy, route handler) ke bundle terpisah — kalau cache
 * disimpan di modul biasa, tiap bundle akan punya salinannya sendiri dan
 * tidak saling melihat.
 *
 * Cache hanya hidup di memori: kalau proses restart, cache kosong dan
 * browser pun sedang memegang cookie baru, jadi tak ada masalah.
 */

/**
 * TTL cache — cukup untuk menutup jendela request paralel yang membawa token
 * lama, tapi sekecil mungkin.
 *
 * Kenapa pendek: cache ini memuat penerus dari refresh token lama. Selama
 * cache hidup, request yang masih membawa token lama bisa memperoleh
 * penerus (yaitu access + refresh token baru). Jendela ini sengaja dibatasi
 * supaya proteksi replay backend tak dilonggarkan lebih dari yang diperlukan —
 * balapan prefetch RSC selesai dalam hitungan milidetik, jadi 60 detik
 * sudah jauh lebih dari cukup.
 */
const ROTATION_CACHE_TTL_MS = 60 * 1000;

/** Batas jumlah entri supaya cache tak tumbuh tanpa kendali. */
const ROTATION_CACHE_MAX_ENTRIES = 200;

interface RotationEntry {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface RotationCacheGlobal {
  __sanataRotationCache?: Map<string, RotationEntry>;
  __sanataRotationInFlight?: Map<string, Promise<RotationTokens>>;
}

/**
 * Bentuk token yang dikembalikan ke pemanggil.
 *
 * Dipakai sebagai nilai kembalian cache maupun hasil rotasi yang sedang
 * berjalan — keduanya berbentuk sama.
 */
export interface RotationTokens {
  accessToken: string;
  refreshToken: string;
}

/**
 * Cache rotasi disimpan di `globalThis` agar tidak terduplikasi oleh bundler
 * Next.js (proxy dan route handler berada di bundle terpisah).
 */
function getCache(): Map<string, RotationEntry> {
  const g = globalThis as RotationCacheGlobal;
  if (!g.__sanataRotationCache) {
    g.__sanataRotationCache = new Map<string, RotationEntry>();
  }
  return g.__sanataRotationCache;
}

/**
 * Map rotasi yang SEDANG berjalan.
 *
 * Dipakai untuk "single-flight": kalau beberapa request paralel membawa
 * refresh token yang sama, hanya satu yang boleh mengabler backend.
 * Request lainnya menunggu hasil yang sama — tanpa membuat rotasi ganda yang
 * saling mencabut token.
 */
function getInFlight(): Map<string, Promise<RotationTokens>> {
  const g = globalThis as RotationCacheGlobal;
  if (!g.__sanataRotationInFlight) {
    g.__sanataRotationInFlight = new Map<string, Promise<RotationTokens>>();
  }
  return g.__sanataRotationInFlight;
}

/**
 * Kunci cache: hash SHA-256 refresh token.
 *
 * Refresh token adalah bearer credential. Menyimpannya mentah di map berarti
 * secret ada di memori proses dalam bentuk yang mudah dibaca, sedangkan
 * hash tetap berfungsi sebagai kunci lookup yang unik.
 */
async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Catat penerus dari refresh token lama ke token baru.
 *
 * Dipanggil setiap kali rotasi berhasil, agar request paralel yang masih
 * membawa token lama bisa memakai token baru.
 */
export async function rememberRotation(
  oldRefreshToken: string,
  tokens: RotationTokens
): Promise<void> {
  if (!oldRefreshToken || !tokens.refreshToken) return;

  const cache = getCache();
  const key = await hashToken(oldRefreshToken);

  // Buang entri kedaluwarsa supaya map tak menumpuk.
  const now = Date.now();
  for (const [k, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(k);
  }

  cache.set(key, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: now + ROTATION_CACHE_TTL_MS,
  });

  // Jaga ukuran cache tetap wajar.
  while (cache.size > ROTATION_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}

/**
 * Cari penerus dari refresh token lama.
 *
 * Mengembalikan `null` bila token itu tidak pernah dirotasi (sesi memang
 * sudah mati) atau cache-nya sudah kedaluwarsa.
 */
export async function lookupRotation(
  oldRefreshToken: string
): Promise<RotationTokens | null> {
  if (!oldRefreshToken) return null;

  const cache = getCache();
  const key = await hashToken(oldRefreshToken);
  const entry = cache.get(key);

  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return { accessToken: entry.accessToken, refreshToken: entry.refreshToken };
}

/**
 * Jalankan rotasi refresh TANPA duplikasi (single-flight).
 *
 * Kalau beberapa request paralel membawa refresh token yang sama, hanya satu
 * yang memanggil `rotate`. Request lainnya menunggu promise yang sama dan
 * memakai hasilnya. Ini mencegah rotasi ganda yang saling mencabut token —
 * penyebab utama sesi admin mati secara acak.
 *
 * @param oldRefreshToken Token yang dirotasi (dipakai sebagai kunci).
 * @param rotate Fungsi yang benar-benar mengabler backend.
 */
export async function singleFlightRotation(
  oldRefreshToken: string,
  rotate: () => Promise<RotationTokens | null>
): Promise<RotationTokens | null> {
  if (!oldRefreshToken) return rotate();

  const key = await hashToken(oldRefreshToken);
  const inFlight = getInFlight();

  const existing = inFlight.get(key);
  if (existing) {
    try {
      return await existing;
    } catch {
      // Rotasi yang gagal akan dihapus dari map; pemanggil bisa mencoba lagi.
      return null;
    }
  }

  const promise = (async () => {
    const result = await rotate();
    if (!result) throw new Error("Refresh gagal.");
    await rememberRotation(oldRefreshToken, result);
    return result;
  })();

  inFlight.set(key, promise);

  try {
    return await promise;
  } catch {
    return null;
  } finally {
    inFlight.delete(key);
  }
}

/** Bersihkan cache (dipakai tes). */
export function clearRotationCache(): void {
  const g = globalThis as RotationCacheGlobal;
  g.__sanataRotationCache?.clear();
  g.__sanataRotationInFlight?.clear();
}
