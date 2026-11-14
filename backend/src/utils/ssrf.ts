/**
 * Guard SSRF (Server-Side Request Forgery).
 *
 * Endpoint scraping menerima URL dari user. Tanpa validasi, admin (atau
 * penyerang yang berhasil login) bisa membuat server menjemput alamat
 * internal seperti `http://169.254.169.254/` (metadata cloud),
 * `http://localhost:5000/` (API internal), atau `http://10.0.0.5/` (jaringan
 * privat). Response-nya lalu dikembalikan ke pemanggil — ini kebocoran data
 * internal.
 *
 * Aturan yang ditegakkan:
 * 1. Skema harus `http:` atau `https:` (menolak `file:`, `gopher:`, `data:`).
 * 2. Host tidak boleh berupa alamat IP privat/loopback/link-local.
 * 3. Resolusi DNS diperiksa — nama domain yang mengarah ke IP privat
 *    ditolak (DNS rebinding sederhana).
 * 4. Allowlist opsional lewat env `SCRAPE_ALLOWED_HOSTS` (daftar dipisah
 *    koma). Kalau diisi, hanya host di daftar itu yang boleh diakses.
 */

import dns from "node:dns/promises";
import net from "node:net";
import { ApiError } from "@/utils/ApiError";

/** Host yang selalu ditolak, apa pun hasil resolusinya. */
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "metadata",
  "metadata.google.internal",
]);

/**
 * Periksa apakah sebuah alamat IP berada di jaringan yang tidak boleh
 * dijangkau dari server (loopback, privat, link-local, CGNAT, multicast).
 */
export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 (privat)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local + metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (privat)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (privat)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 (IETF protocol assignments)
    if (a >= 224) return true; // multicast + reserved

    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();

    if (lower === "::1" || lower === "::") return true; // loopback / unspecified
    if (lower.startsWith("fe80")) return true; // link-local
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    // IPv4-mapped (::ffff:127.0.0.1) harus dicek sebagai IPv4.
    if (lower.startsWith("::ffff:")) {
      return isBlockedIp(lower.slice("::ffff:".length));
    }

    return false;
  }

  // Bukan bentuk IP — biarkan pemeriksaan DNS yang menentukan.
  return false;
}

/**
 * Ambil daftar host yang diizinkan dari env.
 *
 * `SCRAPE_ALLOWED_HOSTS="tokopedia.com,shopee.co.id"` — bila kosong, semua
 * host publik diperbolehkan.
 */
export function getAllowedHosts(): string[] {
  const raw = process.env.SCRAPE_ALLOWED_HOSTS?.trim();
  if (!raw) return [];

  return raw
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Pastikan URL aman untuk dijemput server.
 *
 * Melempar `ApiError.badRequest` bila URL tidak lolos pemeriksaan.
 */
export async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw ApiError.badRequest("URL tidak valid");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw ApiError.badRequest("Skema URL harus http atau https");
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (!hostname) {
    throw ApiError.badRequest("Host URL tidak boleh kosong");
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw ApiError.badRequest("Host tersebut tidak diizinkan untuk scraping");
  }

  const allowed = getAllowedHosts();
  if (allowed.length > 0) {
    const permitted = allowed.some(
      (h) => hostname === h || hostname.endsWith(`.${h}`)
    );
    if (!permitted) {
      throw ApiError.badRequest(
        `Host "${hostname}" tidak ada di daftar izin scraping (SCRAPE_ALLOWED_HOSTS)`
      );
    }
  }

  // IP langsung: tidak perlu resolusi DNS.
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw ApiError.badRequest("Alamat jaringan internal tidak boleh diakses");
    }
    return url;
  }

  // Nama domain: pastikan tidak mengarah ke alamat internal.
  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch {
    throw ApiError.badRequest("Host tidak dapat diresolusi");
  }

  if (addresses.length === 0) {
    throw ApiError.badRequest("Host tidak dapat diresolusi");
  }

  const blocked = addresses.find((a) => isBlockedIp(a.address));
  if (blocked) {
    throw ApiError.badRequest("Host mengarah ke alamat jaringan internal");
  }

  return url;
}
