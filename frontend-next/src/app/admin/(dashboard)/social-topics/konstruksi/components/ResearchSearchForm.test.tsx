import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResearchSearchForm } from "@/app/admin/(dashboard)/social-topics/konstruksi/components/ResearchSearchForm";

/**
 * Test alur tombol "Jadikan Prospek" di form riset.
 *
 * Fokus: tombol promotion tak boleh mengirim permintaan kosong, dan
 * hasilnya harus ditampilkan ke admin.
 */

const runResearchMock = vi.hoisted(() => vi.fn());
const promoteResearchLeadsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/socialResearchClient", () => ({
  runResearch: runResearchMock,
  promoteResearchLeads: promoteResearchLeadsMock,
}));

/** Sumber terkonfigurasi minimal. */
const SUMBER = [
  {
    id: "sumber-1",
    kind: "MASTODON_TAG" as const,
    name: "Mastodon #bangunrumah",
    identifier: "bangunrumah",
    isEnabled: true,
    lastRunAt: null,
    lastStatus: null,
    lastItemCount: null,
    lastMessage: null,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  },
];

/** Hasil riset dengan satu item. */
const HASIL_RISET = {
  items: [
    {
      url: "https://mastodon.social/@budi/1",
      title: "Bangun rumah 2 lantai",
      description: "Butuh estimasi biaya",
      author: "budi",
      imageUrl: null,
      publishedAt: null,
      relevance: 80,
      source: "#bangunrumah",
      sourceKind: "MASTODON_TAG" as const,
    },
  ],
  sources: [
    {
      label: "Mastodon #bangunrumah",
      kind: "MASTODON_TAG" as const,
      status: "OK" as const,
      itemCount: 1,
    },
  ],
  keywordsUsed: ["bangun rumah"],
  errors: [],
};

/** Hasil promotion dari backend. */
const HASIL_PROMOTE = {
  promoted: 1,
  contactsLinked: 1,
  contactsCreated: 1,
  skipped: { NOT_PROMOTABLE: 0, NO_AUTHOR: 0 },
  skippedDetail: [],
};

describe("tombol Jadikan Prospek di form riset", () => {
  beforeEach(() => {
    // Mock di-reset tiap test — kalau tidak, call count menumpuk dari
    // test sebelumnya dan assertion "dipanggil sekali" jadi bohong.
    runResearchMock.mockReset();
    promoteResearchLeadsMock.mockReset();
    runResearchMock.mockResolvedValue(HASIL_RISET);
    promoteResearchLeadsMock.mockResolvedValue(HASIL_PROMOTE);
  });

  it("tombol promotion nonaktif sebelum riset dijalankan", () => {
    render(<ResearchSearchForm sources={SUMBER} />);

    const tombolPromotion = screen.getByRole("button", {
      name: /Jadikan Prospek/i,
    });
    expect(tombolPromotion).toBeDisabled();
  });

  it("mengirim parameter pencarian yang sama ke endpoint promotion", async () => {
    const user = userEvent.setup();
    render(<ResearchSearchForm sources={SUMBER} />);

    await user.click(screen.getByRole("button", { name: /Cari Topik/i }));
    await waitFor(() => expect(runResearchMock).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: /Jadikan Prospek/i }));
    await waitFor(() => expect(promoteResearchLeadsMock).toHaveBeenCalled());

    const [args] = promoteResearchLeadsMock.mock.calls[0];
    expect(args.keyword).toBe("biaya bangun rumah");
    expect(args.limit).toBe(20);
  });

  it("menampilkan panel hasil promotion setelah berhasil", async () => {
    promoteResearchLeadsMock.mockResolvedValue({
      ...HASIL_PROMOTE,
      skipped: { NOT_PROMOTABLE: 4, NO_AUTHOR: 0 },
    });

    const user = userEvent.setup();
    render(<ResearchSearchForm sources={SUMBER} />);

    await user.click(screen.getByRole("button", { name: /Cari Topik/i }));
    await waitFor(() => expect(runResearchMock).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: /Jadikan Prospek/i }));

    await waitFor(() =>
      expect(screen.getByText("Hasil Promosi ke Prospek")).toBeTruthy()
    );
    expect(screen.getByText(/Sumber bukan identitas orang: 4/)).toBeTruthy();
  });

  it("menampilkan pesan error bila promotion gagal", async () => {
    promoteResearchLeadsMock.mockRejectedValue(
      new Error("Gagal promoting: database tak terjangkau.")
    );

    const user = userEvent.setup();
    render(<ResearchSearchForm sources={SUMBER} />);

    await user.click(screen.getByRole("button", { name: /Cari Topik/i }));
    await waitFor(() => expect(runResearchMock).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: /Jadikan Prospek/i }));

    await waitFor(() => expect(screen.getByText(/Gagal promoting/)).toBeTruthy());
  });
});
