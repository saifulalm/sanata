import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import path from "node:path";
import fs from "node:fs/promises";
import { asyncHandler } from "@/utils/asyncHandler";
import { ApiError } from "@/utils/ApiError";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { parsePagination, buildMeta } from "@/utils/pagination";
import { putFile, removeFileQuietly, localUploadDir, storageDriverName } from "@/lib/storage";
import { applyMediaProtection, stampDownloadWatermark } from "@/lib/mediaProtection";

/**
 * Pustaka media: berkas yang sudah diunggah bisa dicari dan dipakai ulang,
 * bukan hanya diunggah sekali lalu hilang dari jangkauan admin.
 */
export const list = asyncHandler(async (req: Request, res: Response) => {
  const { page, pageSize, skip, take } = parsePagination(req.query as Record<string, unknown>);
  const search = (req.query.search as string | undefined)?.trim();
  const type = req.query.type as string | undefined;

  const where: Prisma.MediaWhereInput = {
    ...(search ? { filename: { contains: search, mode: "insensitive" } } : {}),
    ...(type === "image" ? { mimeType: { startsWith: "image/" } } : {}),
    ...(type === "file" ? { NOT: { mimeType: { startsWith: "image/" } } } : {}),
  };

  const [items, total, aggregate] = await Promise.all([
    prisma.media.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: { product: { select: { id: true, name: true, slug: true } } },
    }),
    prisma.media.count({ where }),
    prisma.media.aggregate({ _sum: { size: true }, _count: { _all: true } }),
  ]);

  res.json({
    success: true,
    data: items,
    meta: {
      ...buildMeta(page, pageSize, total),
      totalFiles: aggregate._count._all,
      totalSize: aggregate._sum.size ?? 0,
    },
  });
});

export const uploadMedia = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw ApiError.badRequest("No file uploaded");

  // Normalisasi gambar SEBELUM berkas menyentuh penyimpanan:
  // - gambar diperkecil ke lebar maksimum,
  // - metadata EXIF/GPS dibuang,
  // - orientasi dikoreksi.
  //
  // TIDAK ada watermark di tahap ini, dan itu disengaja. Berkas yang
  // tersimpan adalah master BERSIH yang dipakai dua jalur sekaligus:
  // ditampilkan di website & Pustaka Media, dan menjadi sumber salinan
  // ber-watermark saat diunduh. Bila watermark dicap saat unggah, website
  // ikut tercicap dan tak ada berkas bersih yang desirable.
  //
  // Watermark dicap di jalur unduhan — lihat `downloadMedia`.
  const protectedImage = req.file.mimetype.startsWith("image/")
    ? await applyMediaProtection(req.file.buffer, req.file.mimetype)
    : { buffer: req.file.buffer, mimeType: req.file.mimetype, watermarked: false };

  const stored = await putFile(protectedImage.buffer, req.file.originalname, protectedImage.mimeType);

  const media = await prisma.media.create({
    data: {
      url: stored.url,
      storageKey: stored.key,
      filename: req.file.originalname,
      mimeType: protectedImage.mimeType,
      size: protectedImage.buffer.length,
      productId: req.body.productId || null,
    },
  });

  res.status(201).json({
    success: true,
    data: {
      ...media,
      // Kontrak baru: berkas yang disimpan adalah master BERSIH.
      // `watermarked` selalu false di sini karena cap brand baru dibuat
      // saat berkas DIUNDUH, bukan saat disimpan.
      watermarked: protectedImage.watermarked,
      // Penanda bahwa berkas disimpan dalam bentuk sudah dinormalisasi
      // (diperkecil, metadata dibuang) — berguna untuk memastikan admin
      // tahu berkas di penyimpanan bukan unggahan mentah.
      normalized: protectedImage.width !== undefined,
    },
  });
});

export const deleteMedia = asyncHandler(async (req: Request, res: Response) => {
  const media = await prisma.media.findUnique({ where: { id: req.params.id } });
  if (!media) throw ApiError.notFound("Media not found");

  await prisma.media.delete({ where: { id: req.params.id } });

  // Berkas fisik dihapus setelah barisnya hilang; kegagalannya tidak
  // membatalkan penghapusan (ditangani di dalam removeFileQuietly).
  if (media.storageKey) await removeFileQuietly(media.storageKey);

  res.json({ success: true, data: null });
});

/**
 * Unduh berkas media — DENG watermark brand.
 *
 * Perbedaan penting terhadap `GET /uploads/:filename` (jalur TAMPILAN):
 *
 * - `mediaServe` menyajikan berkas apa adanya untuk `next/image` di website
 *   dan Pustaka Media. Berkasnya bersih, tanpa cap.
 * - Handler ini adalah jalur UNDUH: berkas dibaca, watermark dicap ke piksel,
 *   lalu dikirim sebagai lampiran (`attachment`) supaya peramban mencarinya
 *   ke disk.
 *
 * Pemisahan ini membuat dua hal terpenuhi sekaligus: yang tampil di
 * website selalu bersih, dan siapa pun yang mengunduh menerima berkas
 * bertanda tangan brand.
 */
export const downloadMedia = asyncHandler(async (req: Request, res: Response) => {
  const media = await prisma.media.findUnique({ where: { id: req.params.id } });
  if (!media) throw ApiError.notFound("Media not found");

  // Berkas non-gambar tak punya piksel untuk dicap — ditolak dengan pesan
  // jelas, bukan diam-diam mengirim berkas tanpa cap.
  if (!media.mimeType.startsWith("image/")) {
    throw ApiError.badRequest("Berkas ini bukan gambar, sehingga tak bisa diberi watermark");
  }

  const buffer = await readMediaBuffer(media.storageKey, media.url);
  if (!buffer) throw ApiError.notFound("Berkas media tidak ditemukan di penyimpanan");

  const stamped = await stampDownloadWatermark(buffer, media.mimeType);
  const namaBerkas = namaUnduhan(media.filename, media.mimeType);

  res.setHeader("Content-Type", media.mimeType);
  res.setHeader("Content-Length", String(stamped.buffer.length));
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${namaBerkas}"; filename*=UTF-8''${encodeURIComponent(namaBerkas)}`
  );
  // Unduhan adalah aksi eksplisit — tak ada gun guidesnya di-cache/CDN.
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, noimageindex, noarchive");

  res.end(stamped.buffer);
});

/**
 * Baca bytes berkas media dari penyimpanan aktif.
 *
 * Driver lokal: berkas dibaca dari disk. Driver S3/R2: berkas diambil dari
 * CDN publik, sehingga tak ada trafik lewat backend.
 */
async function readMediaBuffer(
  storageKey: string | null,
  url: string
): Promise<Buffer | null> {
  if (storageDriverName() === "s3") {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      logger.warn("Gagal mengambil berkas media dari CDN", { url, err });
      return null;
    }
  }

  const key = storageKey ?? path.basename(url);
  const safe = path.basename(key);
  try {
    return await fs.readFile(path.join(localUploadDir, safe));
  } catch (err) {
    logger.warn("Gagal membaca berkas media dari disk", { file: safe, err });
    return null;
  }
}

/**
 * Nama berkas unduhan: nama asli dinormalkan, ekstensi mengikuti tipe MIME
 * yang tersimpan (bukan tipe unggahan asli, yang bisa tak cocok bila admin
 * menimpa berkas).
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
