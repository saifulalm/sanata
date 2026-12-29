import { Router, type Request, type Response } from "express";
import path from "node:path";
import fs from "node:fs";
import { localUploadDir } from "@/lib/storage";
import { logger } from "@/lib/logger";
import {
  buildMediaHeaders,
  getMediaProtectionSettings,
  shouldBlockHotlink,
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
