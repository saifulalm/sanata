/**
 * Gerbang jeda antar permintaan ke host yang sama.
 *
 * ATURAN MODUL: jeda **≥ 20 detik** antar permintaan ke host yang sama.
 * Threads & Instagram sama-sama di belakang Meta (pemilik yang sama),
 * jadi jeda dihitung per **pemilik host**, bukan per domain — domain
 * berbeda tapi pemilik yang sama tetap tak boleh saling membanjiri.
 *
 * Jeda diterapkan di lapis DISCOVERY (bukan di scheduler), supaya
 * pemanggilan manual dari panel admin juga aman terhadap rate limit
 * Meta — bukan cuma eksekusi terjadwal.
 *
 * Cara kerjanya: gerbang tidak menambah jeda 20 detik setiap kali.
 * Ia mencatat waktu request terakhir per pemilik host, lalu menunggu
 * HANYA bila request berikutnya datang terlalu cepat. Karena setiap
 * pengambilan halaman lewat Puppeteer sudah memakan waktu render
 * (puluhan detik), jeda tambahan sering kali tak dibutuhkan.
 */

/** Kepemilikan host yang dipakai bersama. */
type HostOwner = "meta" | string;

/** Jeda minimum antar request ke host yang sama (milidetik). */
const DEFAULT_MIN_INTERVAL_MS = 20_000;

/** Waktu request terakhir per pemilik host. */
const lastRequestAt = new Map<HostOwner, number>();

/**
 * Membaca jeda minimum dari environment.
 *
 * Default 20 detik sesuai aturan modul. Nilai environment dibaca
 * SETIAP pemanggilan (bukan sekali saat load modul) supaya test bisa
 * mengatalkan jeda tanpa harus memuat ulang modul — dan sebagai knob
 * operasional bila IP sedang diblokir Meta.
 */
function readMinInterval(): number {
  const raw = process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS;
  if (raw === undefined) return DEFAULT_MIN_INTERVAL_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_MIN_INTERVAL_MS;
  return parsed;
}

/**
 * Memetakan URL ke pemilik host-nya.
 *
 * `threads.net` & `instagram.com` → "meta" (pemilik sama).
 * Host lain → hostname-nya sendiri.
 */
function resolveOwner(url: string): HostOwner {
  let hostname = url;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = url.toLowerCase();
  }

  if (hostname.endsWith("threads.net") || hostname.endsWith("instagram.com")) {
    return "meta";
  }

  return hostname || "unknown";
}

/**
 * Menunggu sampai aman untuk requesting host yang sama.
 *
 * Fungsi ini TIDAK melempar — menunggu adalah perilaku normal.
 */
export async function awaitHostGate(url: string): Promise<void> {
  const minInterval = readMinInterval();
  if (minInterval <= 0) return;

  const owner = resolveOwner(url);
  const last = lastRequestAt.get(owner);
  const now = Date.now();

  if (last !== undefined) {
    const waitMs = minInterval - (now - last);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  // Catat waktu PASCA jeda — jadi jeda diukur antar request yang
  // benar-benar selesai, bukan antar request yang mulai.
  lastRequestAt.set(owner, Date.now());
}

/**
 * Mengosongkan catatan jeda (dipakai test).
 */
export function resetHostGate(): void {
  lastRequestAt.clear();
}
