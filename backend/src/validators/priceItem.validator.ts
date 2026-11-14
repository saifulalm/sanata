import { z } from "zod";

const decimalString = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .refine((v) => /^\d+(\.\d+)?$/.test(v.trim()), "Must be a non-negative number");

const priceItemBaseSchema = z.object({
  code: z.string().min(1).max(40),
  name: z.string().min(2).max(200),
  type: z.enum(["LABOR", "MATERIAL", "EQUIPMENT"]),
  unit: z.string().min(1).max(20),
  unitPrice: decimalString,
  /// Daerah acuan master harga satuan (FK ke master `Region`).
  ///
  /// `null` berarti harga master bersifat umum (tidak terikat daerah).
  regionId: z.string().optional().nullable(),
  /// Nama daerah lama (mis. "Jakarta"). Ditolak kalau `regionId` juga
  /// dikirim, karena dua sumber kebenaran sekaligus bisa bertentangan.
  region: z.string().max(100).optional().nullable(),
  isActive: z.boolean().optional(),
  // Asal perubahan harga terakhir: "manual" | "excel" | "scrape".
  // Dipakai untuk menampilkan provenance harga di UI.
  updateSource: z.enum(["manual", "excel", "scrape"]).optional(),
});

export const priceItemSchema = priceItemBaseSchema.refine(
  (v) => !(v.regionId && v.region),
  { message: "Kirim regionId atau region, jangan keduanya" }
);

// Update memakai base schema langsung: `partial()` tidak bisa dipanggil pada
// hasil `refine()` (menjadi ZodEffects, bukan ZodObject).
export const priceItemUpdateSchema = priceItemBaseSchema.partial().refine(
  (v) => !(v.regionId && v.region),
  { message: "Kirim regionId atau region, jangan keduanya" }
);

export type PriceItemInput = z.infer<typeof priceItemSchema>;
export type PriceItemUpdateInput = z.infer<typeof priceItemUpdateSchema>;
