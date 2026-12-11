/**
 * Test penanda kepemilikan post pada daftar post media sosial.
 *
 * Latar belakang bisnis:
 * Modul pengukuran metrik internal (search share) HANYA boleh diisi untuk
 * post yang dipublikasikan lewat panel Sanata sendiri. Penanda itu disimpan
 * di kolom `raw` (`publishedBy === "sanata-panel"`), sehingga daftar post
 * harus menandainya agar UI bisa memfilter post yang eligible.
 *
 * Post hasil scraping pihak lain harus bernilai `false` — kalau tidak,
 * admin bisa mengukur metrik post orang lain, dan angkanya jadi tidak
 * bermakna.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const postFindMany = vi.fn();
  const postCount = vi.fn();
  const prismaMock = {
    socialPost: {
      findMany: postFindMany,
      count: postCount,
    },
  };
  return { postFindMany, postCount, prismaMock };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prismaMock }));

import * as socialService from "@/services/social.service";

/** Baris post di database. */
function barisDb(perubahan: Record<string, unknown> = {}) {
  return {
    id: "post-1",
    platform: "INSTAGRAM",
    externalId: "ext-1",
    url: "https://www.instagram.com/p/abc/",
    authorHandle: "sanata",
    authorName: "Sanata Construction",
    caption: "Caption",
    mediaUrl: null,
    thumbnailUrl: null,
    likeCount: 10,
    commentCount: 2,
    repostCount: 1,
    viewCount: 200,
    postedAt: new Date("2026-01-01T00:00:00.000Z"),
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    raw: { publishedBy: "sanata-panel" },
    ...perubahan,
  };
}

describe("daftar post — penanda kepemilikan Sanata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.postCount.mockResolvedValue(0);
  });

  it("menandai post milik Sanata sebagai isOwnedBySanata true", async () => {
    mocks.postFindMany.mockResolvedValue([barisDb()]);

    const hasil = await socialService.listPosts({ page: 1, limit: 20 });

    expect(hasil.data).toHaveLength(1);
    expect(hasil.data[0].isOwnedBySanata).toBe(true);
  });

  it("menandai post hasil scraping pihak lain sebagai false", async () => {
    mocks.postFindMany.mockResolvedValue([
      barisDb({ id: "post-2", raw: { source: "public-page", url: "https://x/y" } }),
    ]);

    const hasil = await socialService.listPosts({ page: 1, limit: 20 });

    expect(hasil.data[0].isOwnedBySanata).toBe(false);
  });

  it("menandai post tanpa kolom raw sebagai false", async () => {
    mocks.postFindMany.mockResolvedValue([barisDb({ id: "post-3", raw: null })]);

    const hasil = await socialService.listPosts({ page: 1, limit: 20 });

    expect(hasil.data[0].isOwnedBySanata).toBe(false);
  });

  it("memfilter post milik Sanata di level query saat ownedBySanata diminta", async () => {
    mocks.postFindMany.mockResolvedValue([]);

    await socialService.listPosts({ page: 1, limit: 20, ownedBySanata: true });

    const args = mocks.postFindMany.mock.calls[0][0];
    expect(args.where.raw).toEqual({
      path: ["publishedBy"],
      equals: "sanata-panel",
    });
  });

  it("tidak memfilter kepemilikan bila ownedBySanata tidak diminta", async () => {
    mocks.postFindMany.mockResolvedValue([]);

    await socialService.listPosts({ page: 1, limit: 20 });

    const args = mocks.postFindMany.mock.calls[0][0];
    expect(args.where.raw).toBeUndefined();
  });
});
