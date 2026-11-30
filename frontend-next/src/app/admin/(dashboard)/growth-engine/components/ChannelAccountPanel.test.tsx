import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChannelAccountPanel } from "./ChannelAccountPanel";
import type { ChannelAccount } from "@/lib/accountRegistryResources";

/**
 * Membuat satu baris registry untuk keperluan tes.
 *
 * Default-nya berstatus `ACTIVE` supaya tes lain bisa mengubahnya
 * satu per satu tanpa mengulang seluruh bentuk datanya.
 */
function buatAkun(perubahan: Partial<ChannelAccount> = {}): ChannelAccount {
  return {
    id: "acc-1",
    platform: "INSTAGRAM",
    username: "sanata.construction",
    displayName: "Sanata Construction",
    label: null,
    status: "ACTIVE",
    origin: "manual",
    notes: null,
    storedStatus: "ACTIVE",
    capabilities: {
      canScrape: true,
      canPublish: true,
      canBroadcast: false,
      canSendWhatsapp: false,
    },
    socialAccountId: null,
    automationAccountId: null,
    broadcastConnections: [],
    createdAt: "2026-11-27T00:00:00.000Z",
    updatedAt: "2026-11-27T00:00:00.000Z",
    ...perubahan,
  };
}

describe("ChannelAccountPanel", () => {
  it("menampilkan platform, username, dan status registry", () => {
    render(<ChannelAccountPanel initialAccounts={[buatAkun()]} />);

    // "Instagram" muncul dua kali — versi tabel (md ke atas) dan versi
    // kartu (di bawah md). Keduanya dirender bersamaan di DOM.
    expect(screen.getAllByText("Instagram").length).toBeGreaterThan(0);
    expect(screen.getAllByText("sanata.construction").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Aktif").length).toBeGreaterThan(0);
  });

  it("status DEGRADED memakai warna badge peringatan, bukan hijau", () => {
    render(
      <ChannelAccountPanel
        initialAccounts={[buatAkun({ status: "DEGRADED" })]}
      />
    );

    const badge = screen.getAllByText("Perlu Perhatian")[0];
    // Badge `warning` memakai kelas amber — kondisi ini harus menonjol,
    // bukan terlihat seperti akun yang sehat.
    expect(badge.className).toContain("amber");
  });

  it("hanya kapabilitas aktif yang ditampilkan", () => {
    render(<ChannelAccountPanel initialAccounts={[buatAkun()]} />);

    expect(screen.getAllByText("Scraping · Publish").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Broadcast/)).not.toBeInTheDocument();
  });

  it("menampilkan keadaan kosong bila registry belum berisi akun", () => {
    render(<ChannelAccountPanel initialAccounts={[]} />);

    expect(
      screen.getByText("Belum ada akun di registry")
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("menawarkan tombol tambah akun manual", () => {
    render(<ChannelAccountPanel initialAccounts={[]} />);

    // Keadaan kosong mengajak admin "tambahkan akun manual" — jadi harus
    // ada jalan untuk melakukannya, bukan hanya teks ajakan.
    expect(
      screen.getByRole("button", { name: /tambah akun/i })
    ).toBeInTheDocument();
  });

  it("form tambah akun menampilkan pilihan platform dan kolom username", async () => {
    const user = userEvent.setup();
    render(<ChannelAccountPanel initialAccounts={[]} />);

    await user.click(screen.getByRole("button", { name: /tambah akun/i }));

    expect(
      await screen.findByRole("dialog", { name: /tambah akun/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/platform/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
  });
});
