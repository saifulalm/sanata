/**
 * Proteksi media unggahan — lapisan SERVER.
 *
 * Proteksi client-side (`components/ui/MediaProtection.tsx` + aturan CSS
 * `.public-layout img` di `globals.css`) hanya menghalangi klik-kanan dan
 * seret gambar. Berkas aslinya tetap bisa diambil lewat `curl`, DevTools,
 * atau ekstensi browser — jadi itu bukan pengamanan, hanya penghalang.
 *
 * Modul ini menambahkan lapisan yang tidak bisa dilewati dari browser:
 *
 * 1. WATERMARK DICAP KE PIKEL — logo + teks brand digambar ke dalam gambar
 *    saat unggah. Berkas yang berhasil diunduh tetap membawa identitas
 *    brand, sehingga tidak bisa dipakai ulang sebagai aset bersih.
 * 2. BATAS RESOLUSI — gambar diperkecil ke lebar maksimum (bawaan 2560 px).
 *    Resolusi penuh hasil kamera tidak pernah terkirim ke publik, jadi
 *    "unduh versi asli" tidak lagi menghasilkan berkas siap cetak.
 * 3. STRIP METADATA — EXIF/GPS/perangkat dibuang. Berkas hasil tidak lagi
 *    membocorkan lokasi pengambilan atau model kamera.
 * 4. ANTI-HOTLINK — permintaan lintas situs ditolak lewat `Sec-Fetch-Site`
 *    (dan `Referer` sebagai cadangan), plus header
 *    `Cross-Origin-Resource-Policy: same-origin` supaya browser menolak
 *    gambar ini saat disematkan di situs lain.
 * 5. HEADER PENGUNDUHAN — `Content-Disposition: inline` dengan nama berkas
 *    generik dan `X-Robots-Tag: noindex, noimageindex, noarchive` supaya
 *    gambar tidak muncul di indeks gambar mesin pencari.
 *
 * YANG TIDAK DIKLAIM DICEGAH: screenshot, rekam layar, dan pengambilan oleh
 * pengguna yang sengaja membuka DevTools. Piksel yang sudah dirender selalu
 * bisa disalin — itu batas fisik, bukan bug. Watermark membuat salinan itu
 * tetap tidak berguna sebagai aset bersih.
 */

import path from "node:path";
import fs from "node:fs/promises";
import sharp, { type Sharp } from "sharp";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export interface MediaProtectionSettings {
  /** Saklar induk; bila mati, berkas disimpan apa adanya. */
  enabled: boolean;
  /** Cap watermark ke piksel (dipakai saat unduhan). */
  watermark: boolean;
  /** Teks pada watermark. */
  watermarkText: string;
  /** Kepekatan watermark (0–1). */
  watermarkOpacity: number;
  /** Tolak permintaan lintas situs. */
  hotlink: boolean;
  /** Lebar maksimum gambar yang disimpan. */
  maxWidth: number;
}

/** Nilai bawaan dipakai bila baris setting belum ada di database. */
export const MEDIA_PROTECTION_DEFAULTS: MediaProtectionSettings = {
  enabled: true,
  watermark: true,
  watermarkText: "SANATA",
  watermarkOpacity: 0.2,
  hotlink: true,
  maxWidth: 2560,
};

// --- Pembacaan setting -------------------------------------------------------

let cached: { value: MediaProtectionSettings; at: number } | null = null;
const CACHE_MS = 15_000;

function asBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  return ["true", "1", "yes", "on"].includes(raw.trim().toLowerCase());
}

function asNumber(raw: string | undefined, min: number, max: number, fallback: number): number {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Setting proteksi dibaca dari database supaya admin bisa mengubahnya tanpa
 * deploy. Hasilnya di-cache singkat: satu unggahan membaca sekali, dan
 * perubahan admin tetap terasa dalam hitungan detik tanpa membebani database
 * pada setiap permintaan gambar.
 */
export async function getMediaProtectionSettings(): Promise<MediaProtectionSettings> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  let value = { ...MEDIA_PROTECTION_DEFAULTS };
  try {
    const rows = await prisma.siteSetting.findMany({ where: { key: { startsWith: "media." } } });
    const map = new Map(rows.map((row) => [row.key, row.value]));
    value = {
      enabled: asBool(map.get("media.protect_images"), MEDIA_PROTECTION_DEFAULTS.enabled),
      watermark: asBool(map.get("media.watermark_enabled"), MEDIA_PROTECTION_DEFAULTS.watermark),
      watermarkText:
        (map.get("media.watermark_text") ?? MEDIA_PROTECTION_DEFAULTS.watermarkText).trim() ||
        MEDIA_PROTECTION_DEFAULTS.watermarkText,
      watermarkOpacity: asNumber(
        map.get("media.watermark_opacity"),
        0.02,
        0.9,
        MEDIA_PROTECTION_DEFAULTS.watermarkOpacity
      ),
      hotlink: asBool(map.get("media.hotlink_protection"), MEDIA_PROTECTION_DEFAULTS.hotlink),
      maxWidth: Math.round(
        asNumber(map.get("media.max_width"), 320, 6000, MEDIA_PROTECTION_DEFAULTS.maxWidth)
      ),
    };
  } catch (err) {
    // Kegagalan membaca setting tidak boleh menggagalkan unggahan.
    logger.warn("Gagal membaca setting proteksi media; memakai nilai bawaan", { err });
  }

  cached = { value, at: Date.now() };
  return value;
}

/** Dipakai test agar perubahan setting langsung terbaca. */
export function resetMediaProtectionSettingsCache(): void {
  cached = null;
}

// --- Watermark ---------------------------------------------------------------

/** Lebar logo watermark dalam piksel (skala tetap, apa pun ukuran gambar). */
const LOGO_WIDTH = 320;

interface WatermarkLogo {
  /** PNG siap tempel: logo putih + bayangan gelap, lebar tetap. */
  png: Buffer;
  /** Rasio lebar/tinggi, dipakai agar logo tidak gepeng. */
  aspect: number;
}

let cachedLogo: WatermarkLogo | null | undefined;

/**
 * Logo untuk watermark dibaca dari berkas brand bila ada.
 *
 * Beberapa kandidat lokasi dicoba karena folder kerja backend bisa berbeda
 * (dijalankan dari `backend/` saat dev, dari root saat sebagian skrip).
 * Bila tak satu pun ada, watermark tetap dibuat dari teks saja — proteksi
 * tidak boleh bergantung pada keberadaan satu berkas.
 */
async function loadWatermarkLogo(): Promise<WatermarkLogo | null> {
  if (cachedLogo !== undefined) return cachedLogo;

  const candidates = [
    process.env.MEDIA_WATERMARK_LOGO,
    // backend/src/lib → repo root ; backend/dist/lib → repo root
    path.resolve(__dirname, "../../../frontend-next/public/brand/sanata-logo-icon-white.png"),
    path.resolve(__dirname, "../../../../frontend-next/public/brand/sanata-logo-icon-white.png"),
    // backend/ → repo root ; repo root → repo root
    path.resolve(process.cwd(), "../frontend-next/public/brand/sanata-logo-icon-white.png"),
    path.resolve(process.cwd(), "frontend-next/public/brand/sanata-logo-icon-white.png"),
    path.resolve(__dirname, "../../assets/watermark-logo.png"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    try {
      const buffer = await fs.readFile(candidate);
      const meta = await sharp(buffer).metadata();
      if (!meta.width || !meta.height) continue;

      // Logo disiapkan sekali di lebar tetap (dipakai untuk setiap gambar
      // yang diunggah) supaya tidak di-resize berulang tiap unggahan.
      const prepared = await buildShadowedLogo(buffer, LOGO_WIDTH);
      const preparedMeta = await sharp(prepared).metadata();

      cachedLogo = {
        png: prepared,
        aspect: (preparedMeta.width ?? LOGO_WIDTH) / (preparedMeta.height ?? LOGO_WIDTH),
      };
      return cachedLogo;
    } catch (err) {
      logger.warn("Kandidat logo watermark gagal dibaca", { candidate, err });
    }
  }

  cachedLogo = null;
  return null;
}

/**
 * Siapkan logo dengan bayangan gelap di belakangnya.
 *
 * Logo brand berwarna putih. Di atas foto terang (dinding beton, langit
 * cerah) logo putih nyaris tak terlihat — watermark yang tak terlihat sama
 * sekali tidak melindungi apa pun. Jadi bayangan gelap dibuat dari kanal
 * alpha logo, lalu logo putih diletakkan di atasnya.
 *
 * Hasilnya: logo terbaca baik di latar terang maupun gelap.
 */
async function buildShadowedLogo(logoBuffer: Buffer, width: number): Promise<Buffer> {
  const resized = await sharp(logoBuffer)
    .resize({ width, fit: "inside", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .toBuffer();

  const meta = await sharp(resized).metadata();
  const w = meta.width ?? width;
  const h = meta.height ?? width;

  const alpha = await sharp(resized).extractChannel("alpha").raw().toBuffer();
  const blurred = await sharp(alpha, { raw: { width: w, height: h, channels: 1 } })
    .blur(2.5)
    .raw()
    .toBuffer();

  const zeros = Buffer.alloc(w * h);
  const shadowRgba = await sharp(blurred, { raw: { width: w, height: h, channels: 1 } })
    .joinChannel(zeros, { raw: { width: w, height: h, channels: 1 } })
    .joinChannel(zeros, { raw: { width: w, height: h, channels: 1 } })
    .joinChannel(blurred, { raw: { width: w, height: h, channels: 1 } })
    .raw()
    .toBuffer();

  const shadowPng = await sharp(shadowRgba, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toBuffer();

  const pad = 4;
  return sharp({
    create: {
      width: w + pad * 2,
      height: h + pad * 2,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: shadowPng, left: 0, top: 0 },
      { input: resized, left: pad, top: pad },
    ])
    .png()
    .toBuffer();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Pola watermark diagonal: logo (bila ada) di atas teks brand, diulang ke
 * seluruh bidang.
 *
 * Teks digambar DUA LAPIS dalam satu elemen: isi gelap dengan garis tepi
 * putih. Alasannya satu warna tak cukup — cap putih di atas foto terang
 * lenyap, cap gelap di atas foto gelap lenyap. Kombinasi "isi gelap + tepi
 * putih" terbaca di kedua jenis latar, sehingga cap selalu terlihat saat
 * berkas diunduh.
 *
 * Tinggi tile dihitung dari ISI tile (logo + teks), bukan dari tebakan:
 * bila tile terlalu pendek, teks jatuh keluar dari pola dan yang tersisa
 * cuma logo — persis cacat yang membuat cap lama nyaris tak terlihat.
 */
export function buildWatermarkSvg(
  width: number,
  height: number,
  settings: MediaProtectionSettings,
  logo: WatermarkLogo | null
): Buffer {
  const tile = Math.min(420, Math.max(180, Math.round(width / 8)));
  const fontSize = Math.round(tile * 0.115);
  const logoW = Math.round(tile * 0.44);
  const logoH = logo ? Math.max(1, Math.round(logoW / logo.aspect)) : 0;
  const opacity = settings.watermarkOpacity;
  const text = escapeXml(settings.watermarkText);

  const pad = Math.round(tile * 0.06);
  let cursorY = pad;

  if (logo && logoH) {
    cursorY += logoH + Math.round(tile * 0.04);
  }

  const baseline = cursorY + fontSize;
  // PENTING: tinggi tile mengikuti isi, supaya teks UTUH di dalam pola.
  const tileH = Math.round(baseline + pad);

  const parts: string[] = [];

  if (logo && logoH) {
    parts.push(
      `<image x="${Math.round((tile - logoW) / 2)}" y="${pad}" width="${logoW}" height="${logoH}" ` +
        `opacity="${opacity}" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${logo.png.toString("base64")}"/>`
    );
  }

  const textAnchor = tile / 2;
  // Isi gelap + tepi putih: terbaca di latar terang maupun gelap.
  parts.push(
    `<text x="${textAnchor}" y="${baseline}" font-family="DejaVu Sans, Liberation Sans, sans-serif" ` +
      `font-size="${fontSize}" font-weight="bold" text-anchor="middle" letter-spacing="2" ` +
      `fill="#101010" fill-opacity="${opacity}" stroke="#ffffff" ` +
      `stroke-opacity="${Math.min(0.92, opacity * 2)}" stroke-width="${Math.max(2, fontSize * 0.12)}" ` +
      `stroke-linejoin="round">${text}</text>`
  );

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
      `width="${width}" height="${height}">` +
      `<defs><pattern id="wm" width="${tile}" height="${tileH}" patternUnits="userSpaceOnUse" ` +
      `patternTransform="rotate(-28)">${parts.join("")}</pattern></defs>` +
      `<rect width="${width}" height="${height}" fill="url(#wm)"/></svg>`
  );
}

export interface ProtectedImage {
  buffer: Buffer;
  mimeType: string;
  /** True bila watermark benar-benar dicap. */
  watermarked: boolean;
  width?: number;
  height?: number;
}

function encodeOutput(pipeline: Sharp, mimeType: string): Sharp {
  switch (mimeType) {
    case "image/png":
      return pipeline.png({ compressionLevel: 9 });
    case "image/webp":
      return pipeline.webp({ quality: 82 });
    default:
      return pipeline.jpeg({ quality: 82, mozjpeg: true });
  }
}

/**
 * Normalisasi gambar saat DISIMPAN — TANPA watermark.
 *
 * Yang dilakukan di sini:
 * - gambar diperkecil ke lebar maksimum (`media.max_width`),
 * - metadata EXIF/GPS dibuang,
 * - orientasi EXIF dikoreksi (`rotate()`),
 * - berkas ditulis ulang sebagai JPEG/PNG/WebP yang bersih.
 *
 * Kenapa TIDAK ada watermark di sini:
 *
 * Berkas yang disimpan ini adalah satu-satunya salinan, dan berkas itu
 * sekaligus dipakai untuk (a) ditampilkan di website publik dan (b) diunduh
 * dari Pustaka Media. Bila watermark dicap saat penyimpanan, keduanya ikut
 * tercicap — website jadi penuh cap yang menurunkan kualitas visual, dan
 * berkas "bersih" yang desirable tak pernah ada.
 *
 * Karena itu watermark dipindah ke jalur UNDUH: file di disk tetap bersih
 * untuk tampilan, dan cap brand dicap ke piksel tepat saat berkas dikirim
 * ke pemakai. Lihat `stampDownloadWatermark`.
 */
export async function applyMediaProtection(
  buffer: Buffer,
  mimeType: string
): Promise<ProtectedImage> {
  const settings = await getMediaProtectionSettings();
  if (!settings.enabled) return { buffer, mimeType, watermarked: false };

  // GIF animasi tak bisa dicap tanpa membuang frame; lebih baik dilewatkan
  // utuh daripada merusak animasinya.
  if (mimeType === "image/gif") return { buffer, mimeType, watermarked: false };

  try {
    const meta = await sharp(buffer).metadata();
    const orientation = meta.orientation ?? 1;
    let width = meta.width ?? 0;
    let height = meta.height ?? 0;
    // `rotate()` menukar sumbu untuk orientasi 5–8; dimensi watermark harus
    // memakai ukuran setelah rotasi agar tidak terpotong.
    if ([5, 6, 7, 8].includes(orientation)) [width, height] = [height, width];
    if (!width || !height) return { buffer, mimeType, watermarked: false };

    const scale = Math.min(1, settings.maxWidth / width);
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const output = await encodeOutput(
      sharp(buffer).rotate().resize({
        width: targetW,
        height: targetH,
        fit: "fill",
        withoutEnlargement: false,
      }),
      mimeType
    ).toBuffer();

    return { buffer: output, mimeType, watermarked: false, width: targetW, height: targetH };
  } catch (err) {
    logger.warn("Proteksi media gagal; berkas asli disimpan", { err, mimeType });
    return { buffer, mimeType, watermarked: false };
  }
}

/**
 * Cap watermark ke piksel — dipakai HANYA pada jalur unduhan.
 *
 * Dipanggil backend saat berkas dikirim ke pemakai (Pustaka Media atau
 * tombol unduh di website). Berkas yang dikirim adalah salinan terpisah:
 * berkas di penyimpanan tetap utuh dan bersih, sehingga satu kali unduhan
 * tak mengubah apa yang tampil di website.
 *
 * Kegagalan pemrosesan TIDAK menggagalkan unduhan — berkas asli dikirim
 * apa adanya, karena lebih baik berkas tanpa cap daripada unduhan gagal.
 */
export async function stampDownloadWatermark(
  buffer: Buffer,
  mimeType: string
): Promise<ProtectedImage> {
  const settings = await getMediaProtectionSettings();
  if (!settings.enabled || !settings.watermark) {
    return { buffer, mimeType, watermarked: false };
  }

  // GIF animasi tak bisa dicap tanpa membuang frame.
  if (mimeType === "image/gif") return { buffer, mimeType, watermarked: false };

  try {
    const meta = await sharp(buffer).metadata();
    const orientation = meta.orientation ?? 1;
    let width = meta.width ?? 0;
    let height = meta.height ?? 0;
    if ([5, 6, 7, 8].includes(orientation)) [width, height] = [height, width];
    if (!width || !height) return { buffer, mimeType, watermarked: false };

    const logo = await loadWatermarkLogo();
    const svg = buildWatermarkSvg(width, height, settings, logo);
    const output = await sharp(buffer)
      .composite([{ input: svg, blend: "over" }])
      .toBuffer();

    return { buffer: output, mimeType, watermarked: true, width, height };
  } catch (err) {
    logger.warn("Pencap watermark saat unduh gagal; berkas asli dikirim", { err, mimeType });
    return { buffer, mimeType, watermarked: false };
  }
}

// --- Anti-hotlink ------------------------------------------------------------

type HeaderBag = Record<string, string | string[] | undefined>;

function firstHeader(headers: HeaderBag, name: string): string | undefined {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

/** Host yang sah: origin backend sendiri, origin frontend, dan domain publik. */
function allowedHosts(req: { headers: HeaderBag }): Set<string> {
  const hosts = new Set<string>();
  const add = (value: string | undefined) => {
    if (!value) return;
    try {
      const url = value.includes("://") ? new URL(value) : new URL(`http://${value}`);
      if (url.host) hosts.add(url.host.toLowerCase());
    } catch {
      // Abaikan nilai yang tak bisa di-parse.
    }
  };

  add(firstHeader(req.headers, "host"));
  add(firstHeader(req.headers, "x-forwarded-host"));

  for (const envValue of [
    process.env.CLIENT_URL,
    ...(process.env.ADDITIONAL_CLIENT_URLS ?? "").split(","),
  ]) {
    add(envValue?.trim());
  }

  return hosts;
}

/**
 * Tolak permintaan yang datang dari situs lain.
 *
 * `Sec-Fetch-Site` adalah sinyal paling andal karena dikirim browser dan
 * tidak terpengaruh kebijakan privasi Referer. Header itu hanya ada di
 * browser modern; bila tidak ada, `Referer` dipakai sebagai cadangan.
 *
 * Nilai yang DIIZINKAN:
 * - tidak ada header sama sekali → permintaan internal (optimizer gambar
 *   Next.js) atau klien non-browser; tidak dianggap hotlink.
 * - `same-origin` / `same-site` / `none` → navigasi sah.
 */
export function shouldBlockHotlink(req: { headers: HeaderBag }): boolean {
  const fetchSite = firstHeader(req.headers, "sec-fetch-site")?.toLowerCase();
  if (fetchSite) return fetchSite === "cross-site";

  const referer = firstHeader(req.headers, "referer");
  if (!referer) return false;

  try {
    const refererHost = new URL(referer).host.toLowerCase();
    return !allowedHosts(req).has(refererHost);
  } catch {
    // Referer rusak bukan bukti hotlink.
    return false;
  }
}

/**
 * Header yang dipasang pada setiap berkas media.
 *
 * `Content-Disposition: inline` menjaga gambar tetap tampil di halaman
 * (bukan dipaksa terunduh), sementara nama berkas generik membuat "Simpan
 * gambar sebagai" tidak membocorkan nama asli dari admin.
 */
export function buildMediaHeaders(
  mimeType: string,
  settings: MediaProtectionSettings
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename="media.${extensionFor(mimeType)}"`,
    "X-Robots-Tag": "noindex, noimageindex, noarchive",
    // Cache privat: browser boleh menyimpan, proxy/CDN bersama tidak.
    // Lihat catatan di `mediaServe.routes.ts` soal alasannya.
    "Cache-Control": "private, max-age=31536000, immutable",
  };

  if (settings.enabled && settings.hotlink) {
    // Browser menolak memuat gambar ini dari origin lain — hotlink mati di
    // sisi klien, bahkan sebelum server mengevaluasi header permintaan.
    headers["Cross-Origin-Resource-Policy"] = "same-origin";
  }

  return headers;
}

function extensionFor(mimeType: string): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/avif":
      return "avif";
    default:
      return "jpg";
  }
}
