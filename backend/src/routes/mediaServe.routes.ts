import { Router, type Request, type Response } from "express";
import path from "node:path";
import fs from "node:fs";
import { localUploadDir } from "@/lib/storage";
import { logger } from "@/lib/logger";
import {
  buildMediaHeaders,
  getMediaProtectionSettings,
  shouldBlockHotlink,
  stampDownloadWatermark,
} from "@/lib/mediaProtection";

/**
 * Penyajian berkas unggahan dengan proteksi.
 *
 * Menggantikan `express.static(localUploadDir)` yang menyajikan apa pun tanpa
 * syarat: setiap orang bisa mengambil berkas asli lewat `curl`, dan situs lain
 * bisa menyematkan gambar ini sesuka hati.
 *
 * Handler ini tetap mendukung `Range` (dan `ETag`/`Last-Modified`) karena
 * `res.sendFile` menanganinya — tanpa itu, pemutaran video/berkas besar dan
 * pemuatan ulang sebagian akan rusak.
 *
 * Hanya dipakai untuk driver penyimpanan `local`; pada S3/R2 berkas dilayani
 * dari CDN.
 */
export function createMediaServeRouter(): Router {
  const router = Router();

  /**
   * Unduh berkas media dengan watermark brand.
   *
   * Berbeda dari `GET /:filename` di bawah: rute ini adalah jalur UNDUH —
   * berkas dibaca dari disk, watermark dicap ke piksel, lalu dikirim sebagai
   * lampiran. Rute display (`/:filename`) tetap menyajikan berkas apa adanya
   * supaya website & Pustaka Media menampilkan gambar BERSIH.
   *
   * Jadi berkas yang tampil bersih, berkas yang diunduh bertanda tangan.
   */
  router.get("/:filename/download", async (req: Request, res: Response) => {
    const requested = req.params.filename;

    if (!requested || requested !== path.basename(requested) || requested.includes("\0")) {
      res.status(400).json({ success: false, message: "Nama berkas tidak sah" });
      return;
    }

    const absolute = path.join(localUploadDir, requested);

    let buffer: Buffer;
    try {
      buffer = await fs.promises.readFile(absolute);
    } catch {
      res.status(404).json({ success: false, message: "Berkas tidak ditemukan" });
      return;
    }

    const mimeType = mimeFromExtension(requested);
    const stamped = await stampDownloadWatermark(buffer, mimeType);

    const namaBerkas = namaUnduhan(requested, mimeType);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", String(stamped.buffer.length));
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${namaBerkas}"; filename*=UTF-8''${encodeURIComponent(namaBerkas)}`
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, noimageindex, noarchive");

    res.end(stamped.buffer);
  });

  router.get("/:filename", async (req: Request, res: Response) => {
    const requested = req.params.filename;

    // Cegah path traversal: hanya nama berkas polos yang dilayani.
    if (!requested || requested !== path.basename(requested) || requested.includes("\0")) {
      res.status(400).json({ success: false, message: "Nama berkas tidak sah" });
      return;
    }

    const settings = await getMediaProtectionSettings();

    if (settings.enabled && settings.hotlink && shouldBlockHotlink(req)) {
      logger.warn("Permintaan media lintas situs ditolak", {
        filename: requested,
        referer: req.headers.referer,
        secFetchSite: req.headers["sec-fetch-site"],
      });
      res.status(403).json({
        success: false,
        message: "Konten ini dilindungi dan tidak dapat disematkan dari situs lain.",
      });
      return;
    }

    const absolute = path.join(localUploadDir, requested);

    fs.stat(absolute, (err, stat) => {
      if (err || !stat.isFile()) {
        res.status(404).json({ success: false, message: "Berkas tidak ditemukan" });
        return;
      }

      res.sendFile(
        absolute,
        {
          headers: buildMediaHeaders(mimeFromExtension(requested), settings),
          dotfiles: "deny",
          acceptRanges: true,
          // Berkas media bersifat immutable (nama berkas diacak per unggahan,
          // isinya tidak pernah berubah) sehingga aman di-cache lama.
          //
          // TAPI cache privat (`private`) dipilih, bukan `public`: bila
          // `public`, CDN/proxy bisa menyimpan salinan dan melayanannya
          // tanpa pernah menyentuh backend — sehingga pemeriksaan anti-hotlink
          // di atas dilewati sepenuhnya. `private` tetap memberi cache di
          // browser pengguna, tapi salinan tidak bocor ke proxy bersama.
          cacheControl: false,
          maxAge: "365d",
          immutable: true,
        },
        (sendErr) => {
          if (sendErr && !res.headersSent) {
            logger.warn("Gagal mengirim berkas media", { filename: requested, err: sendErr });
            res.status(500).json({ success: false, message: "Gagal mengirim berkas" });
          }
        }
      );
    });
  });

  return router;
}

function mimeFromExtension(filename: string): string {
  switch (path.extname(filename).toLowerCase()) {
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".avif":
      return "image/avif";
    default:
      return "image/jpeg";
  }
}

/**
 * Nama berkas unduhan: nama acak di storage dinormalkan supaya unduhan
 * tetap punya nama yang bisa dibaca manusia.
 */
function namaUnduhan(filename: string, mimeType: string): string {
  const base = path.basename(filename).replace(/\.[^.]+$/, "");
  const bersih = base
    .normalize("NFKD")
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${bersih || "media"}.${ekstensiUntuk(mimeType)}`;
}

function ekstensiUntuk(mimeType: string): string {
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
