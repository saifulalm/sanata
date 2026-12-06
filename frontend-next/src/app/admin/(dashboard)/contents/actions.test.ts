import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Test server action konten & katalog.
 *
 * Fokusnya: SETIAP mutasi harus memanggil `updateTag` dengan tag cache yang
 * sesuai. Tanpa itu, halaman publik tetap menyajikan data lama sampai TTL 60
 * detik habis — persis gejala "sudah disimpan tapi tampilan tak berubah" yang
 * dilaporkan user.
 *
 * `next/cache` di-mock karena `updateTag` hanya boleh dipanggil dari Server
 * Action dan butuh konteks Next.js yang tak ada di lingkungan test.
 */

const adminFetchMock = vi.hoisted(() => vi.fn());
const revalidatePathMock = vi.hoisted(() => vi.fn());
const updateTagMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/adminApi", () => ({
  adminFetch: adminFetchMock,
  AdminApiError: class AdminApiError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
  updateTag: updateTagMock,
}));

import { CATEGORIES_TAG, CONTENTS_TAG, PRODUCTS_TAG } from "@/lib/api";
import {
  createContentAction,
  deleteContentAction,
  updateContentAction,
} from "@/app/admin/(dashboard)/contents/actions";
import {
  createProductAction,
  deleteProductAction,
  updateProductAction,
} from "@/app/admin/(dashboard)/products/actions";
import {
  createCategoryAction,
  deleteCategoryAction,
  updateCategoryAction,
} from "@/app/admin/(dashboard)/categories/actions";

/** FormData minimal untuk Server Action konten. */
function contentForm() {
  const fd = new FormData();
  fd.set("title", "Judul Uji");
  fd.set("body", "<p>isi</p>");
  fd.set("type", "POST");
  fd.set("status", "PUBLISHED");
  return fd;
}

/** FormData minimal untuk Server Action produk. */
function productForm() {
  const fd = new FormData();
  fd.set("name", "Layanan Uji");
  fd.set("description", "deskripsi");
  fd.set("price", "1000");
  fd.set("stock", "1");
  return fd;
}

describe("server action konten — invalidasi cache publik", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "c1" } });
  });

  it("menandai cache contents saat membuat artikel", async () => {
    await createContentAction({ status: "idle" }, contentForm());
    expect(updateTagMock).toHaveBeenCalledWith(CONTENTS_TAG);
  });

  it("menandai cache contents saat menyunting artikel", async () => {
    await updateContentAction("c1", { status: "idle" }, contentForm());
    expect(updateTagMock).toHaveBeenCalledWith(CONTENTS_TAG);
  });

  it("menandai cache contents saat menghapus artikel", async () => {
    await deleteContentAction("c1");
    expect(updateTagMock).toHaveBeenCalledWith(CONTENTS_TAG);
  });

  it("tetap menyegarakan halaman admin", async () => {
    await updateContentAction("c1", { status: "idle" }, contentForm());
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/contents");
  });
});

describe("server action produk — invalidasi cache publik", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "p1" } });
  });

  it("menandai cache products saat membuat layanan", async () => {
    await createProductAction({ status: "idle" }, productForm());
    expect(updateTagMock).toHaveBeenCalledWith(PRODUCTS_TAG);
  });

  it("menandai cache products saat menyunting layanan", async () => {
    await updateProductAction("p1", { status: "idle" }, productForm());
    expect(updateTagMock).toHaveBeenCalledWith(PRODUCTS_TAG);
  });

  it("menandai cache products saat menghapus layanan", async () => {
    await deleteProductAction("p1");
    expect(updateTagMock).toHaveBeenCalledWith(PRODUCTS_TAG);
  });
});

describe("server action kategori — invalidasi cache publik", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: { id: "k1" } });
  });

  function categoryForm() {
    const fd = new FormData();
    fd.set("name", "Kategori Uji");
    return fd;
  }

  it("menandai cache categories saat membuat kategori", async () => {
    await createCategoryAction({ status: "idle" }, categoryForm());
    expect(updateTagMock).toHaveBeenCalledWith(CATEGORIES_TAG);
  });

  it("menandai cache categories saat menyunting kategori", async () => {
    await updateCategoryAction("k1", { status: "idle" }, categoryForm());
    expect(updateTagMock).toHaveBeenCalledWith(CATEGORIES_TAG);
  });

  it("menandai cache categories saat menghapus kategori", async () => {
    await deleteCategoryAction("k1");
    expect(updateTagMock).toHaveBeenCalledWith(CATEGORIES_TAG);
  });
});
