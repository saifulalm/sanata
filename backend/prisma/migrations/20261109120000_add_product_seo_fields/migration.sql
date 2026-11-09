-- SEO per produk/layanan.
-- Dipakai halaman /services/[slug] dan /projects/[slug] supaya tiap entri
-- katalog punya judul, deskripsi, dan gambar sosial sendiri — bukan hanya
-- judul produk yang tampil di daftar.
ALTER TABLE "Product"
  ADD COLUMN "metaTitle" TEXT,
  ADD COLUMN "metaDescription" TEXT,
  ADD COLUMN "ogImage" TEXT,
  ADD COLUMN "canonicalUrl" TEXT,
  ADD COLUMN "focusKeyword" TEXT,
  ADD COLUMN "noIndex" BOOLEAN NOT NULL DEFAULT false;
