"use server";

import { revalidatePath, updateTag } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import { CATEGORIES_TAG, PRODUCTS_TAG } from "@/lib/api";

export type ProductActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

/**
 * Penyegaran cache setelah perubahan layanan/proyek.
 *
 * `revalidatePath` saja hanya menyegarakan halaman admin yang disebut, sedangkan
 * entri cache fetch halaman publik (`/services`, `/services/<slug>`,
 * `/projects`, `/projects/<slug>`) tetap menyajikan data lama sampai TTL 60
 * detik habis. `updateTag` menutup celah itu dengan semantik
 * read-your-own-writes: request berikutnya menunggu data baru.
 *
 * `updateTag` hanya boleh dipanggil dari Server Action.
 */
function revalidateProducts() {
  updateTag(PRODUCTS_TAG);
  // Kategori ikut disegarkan karena daftar layanan menampilkan nama kategori.
  updateTag(CATEGORIES_TAG);
  revalidatePath("/admin/products");
  revalidatePath("/admin/seo");
}

function buildPayload(formData: FormData) {
  const categoryId = String(formData.get("categoryId") ?? "");
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    price: Number(formData.get("price") ?? 0),
    stock: Number(formData.get("stock") ?? 0),
    sku: String(formData.get("sku") ?? "") || null,
    isActive: formData.get("isActive") === "on",
    categoryId: categoryId || null,

    // SEO — string kosong dikirim sebagai null agar backend memakai nilai
    // jatuh-balik (nama/deskripsi produk).
    metaTitle: String(formData.get("metaTitle") ?? "").trim() || null,
    metaDescription: String(formData.get("metaDescription") ?? "").trim() || null,
    ogImage: String(formData.get("ogImage") ?? "").trim() || null,
    canonicalUrl: String(formData.get("canonicalUrl") ?? "").trim() || null,
    focusKeyword: String(formData.get("focusKeyword") ?? "").trim() || null,
    noIndex: formData.get("noIndex") === "on",
  };
}

export async function createProductAction(_prev: ProductActionState, formData: FormData): Promise<ProductActionState> {
  try {
    await adminFetch("/products", { method: "POST", body: JSON.stringify(buildPayload(formData)) });
    revalidateProducts();
    return { status: "success", message: "Layanan dibuat" };
  } catch (err) {
    return { status: "error", message: err instanceof AdminApiError ? err.message : "Gagal menyimpan layanan" };
  }
}

export async function updateProductAction(id: string, _prev: ProductActionState, formData: FormData): Promise<ProductActionState> {
  try {
    await adminFetch(`/products/${id}`, { method: "PUT", body: JSON.stringify(buildPayload(formData)) });
    revalidateProducts();
    return { status: "success", message: "Layanan diperbarui" };
  } catch (err) {
    return { status: "error", message: err instanceof AdminApiError ? err.message : "Gagal menyimpan layanan" };
  }
}

export async function deleteProductAction(id: string): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/products/${id}`, { method: "DELETE" });
    revalidateProducts();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof AdminApiError ? err.message : "Gagal menghapus layanan" };
  }
}
