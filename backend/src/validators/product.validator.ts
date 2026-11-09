import { z } from "zod";

/**
 * Gambar bisa berupa URL absolut (S3/CDN) atau path relatif hasil unggahan
 * lokal (`/uploads/..`). Validasi `.url()` saja akan menolak yang relatif.
 */
const imageRef = z
  .string()
  .max(500)
  .refine(
    (v) => v === "" || v.startsWith("/") || /^https?:\/\//.test(v),
    "Harus URL absolut atau path yang diawali /"
  )
  .optional()
  .nullable();

export const productSchema = z.object({
  name: z.string().min(2).max(200),
  description: z.string().min(1),
  price: z.coerce.number().nonnegative(),
  compareAtPrice: z.coerce.number().nonnegative().optional().nullable(),
  sku: z.string().max(64).optional().nullable(),
  stock: z.coerce.number().int().nonnegative().default(0),
  isActive: z.coerce.boolean().default(true),
  categoryId: z.string().optional().nullable(),

  // --- SEO ---
  // Sama seperti konten: string kosong disimpan sebagai null agar backend
  // memakai nilai jatuh-balik (nama/deskripsi produk).
  metaTitle: z.string().max(200).optional().nullable(),
  metaDescription: z.string().max(500).optional().nullable(),
  ogImage: imageRef,
  canonicalUrl: z
    .string()
    .max(500)
    .refine((v) => v === "" || /^https?:\/\//.test(v), "Harus URL absolut")
    .optional()
    .nullable(),
  focusKeyword: z.string().max(120).optional().nullable(),
  noIndex: z.boolean().optional(),
});

export const productUpdateSchema = productSchema.partial();

export type ProductInput = z.infer<typeof productSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
