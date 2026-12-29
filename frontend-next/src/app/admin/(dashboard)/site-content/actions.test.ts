import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Server action pengaturan situs — invalidasi cache publik.
 *
 * Fokusnya: penyimpanan setelan brand (warna, font, bobot, logo) dari panel
 * admin harus SEGERA terlihat di situs publik.
 *
 * `getSiteContent()` di `lib/siteContent.ts` di-cache dengan
 * `next: { revalidate: 300, tags: [SITE_CONTENT_TAG] }`. Tanpa
 * `updateTag(SITE_CONTENT_TAG)`, perubahan brand baru akan muncul paling
 * cepat 5 menit kemudian — persis gejala "sudah disimpan tapi tampilan tak
 * berubah" yang dilaporkan user.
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

import { SITE_CONTENT_TAG } from "@/lib/siteContent";
import { updateSettingsAction } from "@/app/admin/(dashboard)/site-content/actions";

/**
 * Form Data berisi satu setelan brand yang berubah.
 *
 * Field `setting-base:` adalah snapshot nilai saat form dirender — Server
 * Action hanya mengirim key yang nilainya berbeda dari snapshot itu.
 */
function brandForm(key: string, value: string, baseline: string): FormData {
  const fd = new FormData();
  fd.set(`setting:${key}`, value);
  fd.set(`setting-base:${key}`, baseline);
  return fd;
}

describe("server action pengaturan situs — invalidasi cache publik", () => {
  beforeEach(() => {
    adminFetchMock.mockReset();
    revalidatePathMock.mockReset();
    updateTagMock.mockReset();
    adminFetchMock.mockResolvedValue({ success: true, data: [] });
  });

  it("menandai cache site-content saat menyimpan setelan brand", async () => {
    await updateSettingsAction(
      { status: "idle" },
      brandForm("brand.primary_color", "#4E524C", "#C9AD82"),
    );
    expect(updateTagMock).toHaveBeenCalledWith(SITE_CONTENT_TAG);
  });

  it("menandai cache site-content saat menyimpan setelan RUMAMESRA", async () => {
    await updateSettingsAction(
      { status: "idle" },
      brandForm("rumamesra.primary_color", "#4E524C", "#4E524C"),
    );
    expect(updateTagMock).toHaveBeenCalledWith(SITE_CONTENT_TAG);
  });

  it("menandai cache site-content walau tidak ada perubahan (sinkronisasi)", async () => {
    // Tidak ada perubahan -> tak ada yang dikirim ke backend, tapi cache
    // tetap di-invalidate supaya halaman admin menampilkan kondisi
    // terbaru dari tab atau admin lain.
    await updateSettingsAction(
      { status: "idle" },
      brandForm("brand.primary_color", "#C9AD82", "#C9AD82"),
    );
    expect(updateTagMock).toHaveBeenCalledWith(SITE_CONTENT_TAG);
    expect(adminFetchMock).not.toHaveBeenCalled();
  });

  it("mengirim hanya setelan yang benar-benar berubah", async () => {
    const fd = new FormData();
    fd.set("setting:brand.primary_color", "#4E524C");
    fd.set("setting-base:brand.primary_color", "#C9AD82");
    fd.set("setting:brand.secondary_color", "#20282C");
    fd.set("setting-base:brand.secondary_color", "#20282C");

    await updateSettingsAction({ status: "idle" }, fd);

    expect(adminFetchMock).toHaveBeenCalledWith(
      "/site-content/settings",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          settings: [{ key: "brand.primary_color", value: "#4E524C" }],
        }),
      }),
    );
  });
});
