import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Detail inquiry.
 *
 * Tombol "Lihat" di Kotak Masuk menunjuk /admin/inquiries/:id. Route itu tak
 * pernah ada, jadi klik selalu 404 dan admin menganggap pesan tak bisa dibaca.
 * Test ini mengunci bahwa halaman detail benar-benar menampilkan isi pesan
 * dan punya aksi ubah status.
 *
 * `adminFetch` dan `toast` di-hoisted supaya bisa di-assert: mock factory
 * `vi.mock` berjalan sebelum import modul, jadi variabel yang di-hoisted
 * satu-satunya yang bisa ditangkap di dalamnya.
 */

const { adminFetch, toast, refresh } = vi.hoisted(() => ({
  adminFetch: vi.fn(),
  toast: vi.fn(),
  refresh: vi.fn(),
}));

const inquiryFixture = {
  id: "inq-1",
  name: "Budi Santoso",
  email: "budi@example.com",
  phone: "081234567890",
  service: "Konstruksi",
  message: "Mohon informasi biaya renovasi rumah.",
  status: "NEW" as const,
  marketingConsent: true,
  preferredChannel: "WHATSAPP" as const,
  createdAt: "2026-12-01T00:00:00.000Z",
};

vi.mock("@/lib/adminApi.client", () => ({
  adminFetch: (path: string, init?: RequestInit) => adminFetch(path, init),
}));

vi.mock("@/components/admin/ToastProviderWrapper", () => ({
  useToast: () => ({ toast }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn() }),
}));

import { InquiryDetailClient } from "./InquiryDetailClient";

describe("InquiryDetailClient", () => {
  beforeEach(() => {
    adminFetch.mockReset();
    toast.mockReset();
    refresh.mockReset();
    adminFetch.mockResolvedValue({ success: true, data: inquiryFixture });
  });

  test("menampilkan isi pesan lengkap dan data pengirim", () => {
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    expect(screen.getByText(/Mohon informasi biaya renovasi/)).toBeTruthy();
    expect(screen.getByText("budi@example.com")).toBeTruthy();
    expect(screen.getByText("081234567890")).toBeTruthy();
  });

  test("menampilkan aksi ubah status", () => {
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    expect(screen.getByRole("button", { name: /dihubungi/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /ditutup/i })).toBeTruthy();
  });

  test("ubah status memanggil PATCH /inquiries/:id/status lalu menampilkan toast sukses", async () => {
    const user = userEvent.setup();
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    await user.click(screen.getByRole("button", { name: /dihubungi/i }));

    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        "/inquiries/inq-1/status",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "CONTACTED" }),
        })
      )
    );

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.stringContaining("Dihubungi"),
        "success"
      )
    );
  });

  test("gagal mengubah status → toast error dan status tidak berubah", async () => {
    const user = userEvent.setup();
    adminFetch.mockRejectedValueOnce(new Error("boom"));
    render(<InquiryDetailClient inquiry={inquiryFixture} />);

    await user.click(screen.getByRole("button", { name: /dihubungi/i }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.stringContaining("Gagal"),
        "error"
      )
    );
    // Badge status masih "Baru" — status tak boleh berubah saat request gagal.
    expect(screen.getByText("Baru")).toBeTruthy();
  });
});
