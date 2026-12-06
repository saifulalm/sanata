import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  CATEGORIES_TAG,
  CONTENTS_TAG,
  PRODUCTS_TAG,
  getArticleBySlug,
  getArticles,
  getCategories,
  getLatestArticles,
  getProductBySlug,
  getProducts,
} from "@/lib/api";

/**
 * Cache fetch Next.js untuk artikel/layanan/kategori.
 *
 * Tanpa `next.tags`, entri cache hanya bisa disegarkan lewat TTL 60 detik —
 * itu sebabnya artikel yang baru disimpan admin "tidak berubah" di halaman
 * publik. Tag membuat Server Action bisa memakai `updateTag` untuk memaksa
 * penyegaran seketika.
 *
 * Test ini mengunci KONTRAK: setiap fetch data publik yang dibaca halaman
 * publik harus membawa tag yang sesuai. Tanpa itu, `updateTag` di Server
 * Action jadi tak berefek dan bug "tersimpan tapi tak berubah" kembali.
 */
describe("api — tag cache data publik", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: [], meta: { page: 1, pageSize: 9, total: 0, totalPages: 0 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Tag yang dibawa pada panggilan fetch terakhir. */
  function lastTags(): string[] {
    const init = fetchMock.mock.calls.at(-1)?.[1] as
      | { next?: { tags?: string[] } }
      | undefined;
    return init?.next?.tags ?? [];
  }

  it("menandai fetch daftar artikel dengan tag contents", async () => {
    await getArticles();
    expect(lastTags()).toContain(CONTENTS_TAG);
  });

  it("menandai fetch artikel terbaru dengan tag contents", async () => {
    await getLatestArticles();
    expect(lastTags()).toContain(CONTENTS_TAG);
  });

  it("menandai fetch detail artikel dengan tag contents", async () => {
    await getArticleBySlug("uji");
    expect(lastTags()).toContain(CONTENTS_TAG);
  });

  it("menandai fetch daftar layanan dengan tag products", async () => {
    await getProducts();
    expect(lastTags()).toContain(PRODUCTS_TAG);
  });

  it("menandai fetch detail layanan dengan tag products", async () => {
    await getProductBySlug("renovasi-rumah").catch(() => undefined);
    expect(lastTags()).toContain(PRODUCTS_TAG);
  });

  it("menandai fetch kategori dengan tag categories", async () => {
    await getCategories();
    expect(lastTags()).toContain(CATEGORIES_TAG);
  });

  it("mempertahankan TTL revalidate agar cache tetap expires sendiri", async () => {
    await getArticles();
    const init = fetchMock.mock.calls.at(-1)?.[1] as
      | { next?: { revalidate?: number } }
      | undefined;
    expect(init?.next?.revalidate).toBe(60);
  });
});
