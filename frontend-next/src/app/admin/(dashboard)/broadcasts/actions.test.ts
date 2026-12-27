import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBroadcastConnectionAction,
  deleteBroadcastConnectionAction,
  saveBroadcastConnectionAction,
  testBroadcastConnectionAction,
} from "./actions";
import { adminFetch } from "@/lib/adminApi";
import { revalidatePath } from "next/cache";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/adminApi", () => ({
  adminFetch: vi.fn(),
  AdminApiError: class AdminApiError extends Error {},
}));

describe("mutasi koneksi broadcast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminFetch).mockResolvedValue({ data: {} });
  });

  it.each([
    ["tambah", () => createBroadcastConnectionAction({ status: "idle" }, new FormData())],
    ["ubah", () => saveBroadcastConnectionAction("connection-1", new FormData())],
    ["hapus", () => deleteBroadcastConnectionAction("connection-1")],
    ["uji", () => testBroadcastConnectionAction("connection-1")],
  ])("%s memuat ulang Konektivitas", async (_label, action) => {
    await action();
    expect(revalidatePath).toHaveBeenCalledWith("/admin/devices");
  });
});
