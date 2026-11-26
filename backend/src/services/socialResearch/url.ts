/**
 * Kanonikalisasi URL untuk dedup hasil riset.
 *
 * Satu artikel yang sama bisa muncul dari beberapa keyword dengan URL
 * yang berbeda tipis: parameter pelacak (`utm_*`, `fbclid`), slash di
 * akhir path, huruf besar pada host, atau hash. Tanpa normalisasi, panel
 * admin menampilkan artikel kembar beberapa kali.
 */

/** Parameter query yang hanya untuk pelacakan — dibuang saat dedup. */
const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "fbclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "ref",
  "referrer",
  "source",
];

/**
 * Menghasilkan bentuk kanonik sebuah URL.
 *
 * URL yang tak valid dikembalikan apa adanya — lebih baik daripada
 *Dibuang, karena caller mungkin masih memakainya sebagai kunci.
 */
export function canonicalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed;
  }

  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  url.protocol = url.protocol.toLowerCase();

  for (const param of TRACKING_PARAMS) {
    url.searchParams.delete(param);
  }

  // Samakan urutan parameter supaya URL yang sama tak terlihat berbeda.
  url.searchParams.sort();

  // Slash di akhir path tanpa query dihapus ("/berita/" → "/berita").
  if (
    url.pathname.length > 1 &&
    url.pathname.endsWith("/") &&
    !url.search
  ) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}
