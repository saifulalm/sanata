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
 */

const deleteWorker = vi.fn();
const push = vi.fn();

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

vi.mock("@/components/admin/ToastProviderWrapper", () => ({
  useToast: () => ({ toast: vi.fn() }),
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
  });
});
