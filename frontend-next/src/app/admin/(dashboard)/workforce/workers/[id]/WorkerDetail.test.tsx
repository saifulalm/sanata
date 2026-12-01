import { describe, expect, test, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Tombol hapus worker di halaman detail.
 *
 * Sebelumnya tombol ini adalah <Link href="/admin/workforce/workers/:id/delete">.
 * Route itu tidak pernah ada di Next.js, jadi klik "Hapus" berakhir di 404 dan
 * worker tak bisa dihapus dari halaman detail. Test ini mengunci bahwa aksi
 * hapus memakai deleteWorker() (HTTP DELETE) dan bukan tautan GET.
 *
 * Test juga mengunci jalur galat, state loading, dan anti-double-submit supaya
 * regresi di masa depan ikut terdeteksi.
 */

const { deleteWorker, push, toast } = vi.hoisted(() => ({
  deleteWorker: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/lib/workforceApi", () => ({
  deleteWorker: (id: string) => deleteWorker(id),
  getWorker: vi.fn(),
  getWorkerAssessments: vi.fn(),
  getWorkerKpis: vi.fn(),
  getWorkerExecutions: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

// Toast harus bisa diamati dari test, jadi `toast` di-hoisted (bukan vi.fn()
// anonim di dalam factory) lalu dikembalikan lewat useToast.
vi.mock("@/components/admin/ToastProviderWrapper", () => ({
  useToast: () => ({ toast }),
}));

import { WorkerDetail } from "./WorkerDetail";
import type { Worker } from "@/lib/workforceApi";

const worker: Worker = {
  id: "wrk-1",
  workerCode: "WRK-001",
  name: "Budi Santoso",
  role: "Tukang",
  ktpNumber: null,
  ktpPhotoUrl: null,
  facePhotoUrl: null,
  phone: "0812",
  address: "Jakarta",
  status: "ACTIVE",
  joinDate: null,
  grade: null,
  rate: null,
  skills: [],
  experienceYears: null,
  certificates: [],
  skillNotes: null,
  ktpVerified: false,
  profileComplete: false,
  personalTools: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("WorkerDetail — hapus worker", () => {
  beforeEach(() => {
    deleteWorker.mockReset();
    push.mockReset();
    toast.mockReset();
    deleteWorker.mockResolvedValue(undefined);
  });

  test("memakai deleteWorker, bukan tautan ke route /delete", async () => {
    const user = userEvent.setup();
    render(
      <WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />
    );

    // Dialog harus dibuka dulu — tautan /delete berada di footer dialog.
    await user.click(screen.getByRole("button", { name: /hapus worker/i }));

    expect(document.querySelector('a[href*="/delete"]')).toBeNull();
  });

  test("konfirmasi hapus memanggil deleteWorker lalu kembali ke daftar worker", async () => {
    const user = userEvent.setup();
    render(
      <WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />
    );

    // Tombol pemicu di header (ikon tong sampah) membuka dialog konfirmasi.
    await user.click(screen.getByRole("button", { name: /hapus worker/i }));
    // Tombol konfirmasi di footer dialog.
    const confirm = await screen.findByRole("button", { name: /^hapus$/i });
    await user.click(confirm);

    await waitFor(() => expect(deleteWorker).toHaveBeenCalledWith("wrk-1"));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/workforce/workers")
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        'Worker "Budi Santoso" berhasil dihapus',
        "success"
      )
    );
  });

  test("gagal hapus → toast error dan tidak pindah halaman", async () => {
    const user = userEvent.setup();
    deleteWorker.mockRejectedValueOnce(new Error("boom"));
    render(
      <WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />
    );

    await user.click(screen.getByRole("button", { name: /hapus worker/i }));
    const confirm = await screen.findByRole("button", { name: /^hapus$/i });
    await user.click(confirm);

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Gagal menghapus worker", "error")
    );
    // Halaman detail tetap dipertahankan — admin bisa mencoba lagi.
    expect(push).not.toHaveBeenCalled();
  });

  test("tombol konfirmasi nonaktif dan label berubah saat request berjalan", async () => {
    const user = userEvent.setup();
    // Promise yang belum resolve — request masih "berjalan".
    let resolveDelete: (() => void) | undefined;
    deleteWorker.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        })
    );
    render(
      <WorkerDetail worker={worker} assessments={[]} kpis={[]} executions={[]} />
    );

    await user.click(screen.getByRole("button", { name: /hapus worker/i }));
    const confirm = await screen.findByRole("button", { name: /^hapus$/i });
    await user.click(confirm);

    await waitFor(() => expect(confirm).toBeDisabled());
    // Accessible name ikut berubah, bukan cuma teks visual (WCAG 2.5.3).
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^menghapus\.\.\.$/i })
      ).toBeInTheDocument()
    );
    // Tombol Batal juga nonaktif selama request berjalan.
    expect(screen.getByRole("button", { name: /^batal$/i })).toBeDisabled();

    // Klik kedua saat request masih berjalan → tidak memanggil API lagi.
    await user.click(confirm);
    expect(deleteWorker).toHaveBeenCalledTimes(1);

    resolveDelete?.();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/workforce/workers")
    );
  });
});
