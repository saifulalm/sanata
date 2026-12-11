import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WatchForm } from "./WatchForm";

vi.mock("@/lib/projectMonitorClient", () => ({
  createWatch: vi.fn(),
}));

import { createWatch } from "@/lib/projectMonitorClient";

describe("WatchForm", () => {
  beforeEach(() => {
    vi.mocked(createWatch).mockReset();
    vi.mocked(createWatch).mockResolvedValue({ id: "w1" });
  });

  it("menampilkan pratinjau tag dari kata kunci", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    expect(await screen.findByText(/bangunrumah/)).toBeTruthy();
  });

  it("menolak nama terlalu pendek", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    expect(await screen.findByText(/minimal 3 karakter/i)).toBeTruthy();
    expect(createWatch).not.toHaveBeenCalled();
  });

  it("mengirim handle Instagram tanpa tanda @", async () => {
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/nama pantauan/i), "Bangun rumah");
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.type(screen.getByLabelText(/handle instagram/i), "@sanata, ,!!");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    await waitFor(() => expect(createWatch).toHaveBeenCalled());
    const payload = vi.mocked(createWatch).mock.calls[0][0];
    expect(payload.instagramHandles).toEqual(["sanata"]);
  });

  it("menampilkan pesan error dari server", async () => {
    vi.mocked(createWatch).mockRejectedValue(new Error("Gagal menyimpan pantauan."));
    render(<WatchForm onCreated={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/nama pantauan/i), "Bangun rumah");
    await userEvent.type(screen.getByLabelText(/kata kunci/i), "bangun rumah");
    await userEvent.click(screen.getByRole("button", { name: /simpan/i }));
    expect(await screen.findByText(/gagal menyimpan pantauan/i)).toBeTruthy();
  });
});
