import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * Tab Media Sosial + form metrik manual.
 *
 * Mock dilakukan pada `@/lib/adminApi.client` — bukan `fetch` global —
 * karena wrapper itu yang menambah prefix `/api` dan membawa cookie auth.
 * Kalau `fetch` global yang dimock, test lolos padahal path yang dikirim
 * ke backend salah (double prefix).
 */

const { adminFetch } = vi.hoisted(() => ({
  adminFetch: vi.fn(),
}));

vi.mock("@/lib/adminApi.client", () => ({
  adminFetch: (path: string, init?: RequestInit) => adminFetch(path, init),
  formatAdminError: (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback,
}));

import { SocialSeoPanel } from "./SocialSeoPanel";
import { SeoDashboardTabs } from "./SeoDashboardTabs";

/** Fixture hasil analyzer dari backend (skor + grade + checks + slop). */
const ANALISIS = {
  platform: "instagram",
  score: 72,
  grade: "cukup",
  checks: [
    { id: "caption", label: "Caption", status: "good", message: "Caption sudah terisi dengan panjang yang wajar." },
    { id: "altText", label: "Alt text", status: "warning", message: "Alt text terlalu pendek (8/10 karakter) — perluas sedikit." },
    { id: "bio", label: "Bio profil", status: "bad", message: "Bio profil wajib diisi untuk platform ini." },
  ],
  slop: { level: "low", score: 12, flagged: false, findings: [] },
  needsAiLabel: false,
};

/** Daftar post — satu milik Sanata, satu milik pihak lain. */
const DAFTAR_POST = [
  {
    id: "post-1",
    platform: "INSTAGRAM",
    url: "https://instagram.com/p/1",
    isOwnedBySanata: true,
    totalViews: 200,
    searchViews: 30,
    searchQueries: ["renovasi dapur"],
    searchShare: 15,
  },
  {
    id: "post-2",
    platform: "FACEBOOK",
    url: "https://facebook.com/p/2",
    isOwnedBySanata: false,
    totalViews: 10,
    searchViews: 0,
    searchQueries: [],
    searchShare: null,
  },
];

const METRIK_TERSIMPAN = {
  postId: "post-1",
  searchViews: 30,
  totalViews: 200,
  searchQueries: ["renovasi dapur"],
  searchShare: 15,
  limitation: null,
};

function pasangMock(
  analysis: unknown = ANALISIS,
  metrik: unknown = METRIK_TERSIMPAN
) {
  adminFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.includes("/metrics")) {
      return { success: true, data: metrik };
    }
    if (path.startsWith("/ai/seo/social/analyze")) {
      return { success: true, data: analysis };
    }
    if (path.startsWith("/social/posts")) {
      return { success: true, data: DAFTAR_POST, meta: { total: DAFTAR_POST.length } };
    }
    return { success: true, data: [] };
  });
}

describe("SocialSeoPanel", () => {
  beforeEach(() => {
    adminFetch.mockReset();
    pasangMock();
  });

  it("menampilkan field yang berubah saat platform berpindah", async () => {
    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    // Instagram: caption, alt text, nama akun, bio profil.
    expect(await screen.findByLabelText(/^Caption/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Alt text/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nama akun/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Bio profil/)).toBeInTheDocument();

    // YouTube: judul + deskripsi, accompanied batas karakter.
    await user.selectOptions(screen.getByLabelText("Platform"), "youtube");

    expect(screen.getByLabelText(/Judul video/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Deskripsi/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Alt text/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Nama akun/)).not.toBeInTheDocument();
    expect(screen.getByText(/maks\. 100 karakter/)).toBeInTheDocument();
  });

  it("mengirim satu payload per platform ke endpoint analyzer", async () => {
    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    await screen.findByLabelText(/^Caption/);
    await user.type(screen.getByLabelText(/^Caption/), "Renovasi dapur Jakarta Timur selesai bulan ini");
    await user.type(screen.getByLabelText(/Alt text/), "Dapur baruCompleted");
    await user.type(screen.getByLabelText("Kata kunci utama"), "renovasi dapur");

    await user.click(screen.getByRole("button", { name: /analisis/i }));

    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        "/ai/seo/social/analyze",
        expect.objectContaining({ method: "POST" })
      )
    );

    const body = JSON.parse(
      (adminFetch.mock.calls.find((call) => call[0] === "/ai/seo/social/analyze")?.[1] as RequestInit)
        .body as string
    );
    expect(body.platform).toBe("instagram");
    expect(body.primaryKeyword).toBe("renovasi dapur");
    expect(body.bestPreviousCaptions).toEqual([]);
    expect(body.requiresAiLabel).toBe(false);
    expect(body.caption).toContain("Renovasi dapur");
  });

  it("menampilkan bad, warning, dan good dari response tanpa menghitung ulang skor", async () => {
    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    await screen.findByLabelText(/^Caption/);
    await user.type(screen.getByLabelText(/^Caption/), "Renovasi dapur Jakarta Timur selesai bulan ini");
    await user.type(screen.getByLabelText(/Alt text/), "Dapur baru selesai");
    await user.click(screen.getByRole("button", { name: /analisis/i }));

    // Skor & grade diambil dari backend, bukan dihitung ulang di client.
    expect(await screen.findByText(/72/)).toBeInTheDocument();
    expect(screen.getByText("Cukup")).toBeInTheDocument();

    // Ketiga status check dari server tampil apa adanya.
    expect(screen.getByText("Caption sudah terisi dengan panjang yang wajar.")).toBeInTheDocument();
    expect(screen.getByText(/Alt text terlalu pendek/)).toBeInTheDocument();
    expect(screen.getByText("Bio profil wajib diisi untuk platform ini.")).toBeInTheDocument();
    expect(screen.getByText("Baik")).toBeInTheDocument();
    expect(screen.getByText("Perlu Perhatian")).toBeInTheDocument();
    expect(screen.getByText("Perlu Perbaikan")).toBeInTheDocument();
  });

  it("default checkbox label AI aktif untuk sumber caption AI", async () => {
    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    await screen.findByLabelText(/^Caption/);
    const labelAi = screen.getByLabelText(/wajib label AI/i) as HTMLInputElement;
    expect(labelAi.checked).toBe(false);

    await user.click(screen.getByLabelText(/dibuat dengan AI/i));
    expect((screen.getByLabelText(/wajib label AI/i) as HTMLInputElement).checked).toBe(true);

    // Uncheck → muncul peringatan, tapi tidak mengubah isi caption.
    await user.click(screen.getByLabelText(/wajib label AI/i));
    expect((screen.getByLabelText(/wajib label AI/i) as HTMLInputElement).checked).toBe(false);
    expect(
      screen.getByText(/label AI belum dicentang/i)
    ).toBeInTheDocument();
  });

  it("menyimpan metrik manual tanpa mengirim searchShare", async () => {
    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    const pemilih = (await screen.findByLabelText(/post milik sanata/i)) as HTMLInputElement;
    await user.selectOptions(pemilih, "post-1");

    await waitFor(() => expect(screen.getByLabelText(/total views/i)).toBeInTheDocument());

    await user.clear(screen.getByLabelText(/total views/i));
    await user.type(screen.getByLabelText(/total views/i), "200");
    await user.clear(screen.getByLabelText(/search views/i));
    await user.type(screen.getByLabelText(/search views/i), "30");
    await user.clear(screen.getByLabelText(/kueri pencarian/i));
    await user.type(screen.getByLabelText(/kueri pencarian/i), "renovasi dapur");

    await user.click(screen.getByRole("button", { name: /simpan metrik/i }));

    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        "/social/posts/post-1/metrics",
        expect.objectContaining({ method: "PATCH" })
      )
    );

    const body = JSON.parse(
      (adminFetch.mock.calls.find((call) => call[0] === "/social/posts/post-1/metrics")?.[1] as RequestInit)
        .body as string
    );
    expect(body).toEqual({
      searchViews: 30,
      totalViews: 200,
      searchQueries: ["renovasi dapur"],
    });
    expect(body.searchShare).toBeUndefined();

    // searchShare tampil dari response server (15%).
    expect(await screen.findByText("15%")).toBeInTheDocument();
  });

  it("menampilkan catatan keterbatasan dan tidak menganggap data kosong sebagai nol", async () => {
    pasangMock(ANALISIS, {
      postId: "post-1",
      searchViews: null,
      totalViews: null,
      searchQueries: [],
      searchShare: null,
      limitation: "Data traffic Search tidak tersedia seragam untuk platform ini.",
    });

    const user = userEvent.setup();
    render(<SocialSeoPanel />);

    const pemilih = (await screen.findByLabelText(/post milik sanata/i)) as HTMLInputElement;
    await user.selectOptions(pemilih, "post-1");
    await waitFor(() => expect(screen.getByLabelText(/total views/i)).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /simpan metrik/i }));

    // searchShare null → "belum tersedia", bukan 0%.
    const belumTersedia = await screen.findAllByText(/belum tersedia/i);
    expect(belumTersedia.length).toBeGreaterThan(0);
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    // Limitasi dari server ditampilkan.
    expect(screen.getByText(/Data traffic Search tidak tersedia seragam/)).toBeInTheDocument();
  });

  it("hanya menampilkan post milik Sanata", async () => {
    render(<SocialSeoPanel />);

    const pemilih = (await screen.findByLabelText(/post milik sanata/i)) as HTMLInputElement;
    const opsi = Array.from(pemilih.querySelectorAll("option"))
      .map((o) => o.value)
      .filter((value) => value !== "");
    expect(opsi).toEqual(["post-1"]);
  });
});

describe("SeoDashboardTabs", () => {
  beforeEach(() => {
    adminFetch.mockReset();
    pasangMock();
  });

  it("render awal tetap menunjukkan konten ringkasan server", async () => {
    render(
      <SeoDashboardTabs
        overview={<p>Konten ringkasan dari server</p>}
        social={<SocialSeoPanel />}
      />
    );

    expect(screen.getByText("Konten ringkasan dari server")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /ringkasan/i })).toHaveAttribute("aria-selected", "true");
  });

  it("klik tab Media Sosial menampilkan panel client", async () => {
    const user = userEvent.setup();
    render(
      <SeoDashboardTabs
        overview={<p>Konten ringkasan dari server</p>}
        social={<p>Panel media sosial</p>}
      />
    );

    await user.click(screen.getByRole("tab", { name: /media sosial/i }));

    expect(screen.getByText("Panel media sosial")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /media sosial/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("Konten ringkasan dari server")).not.toBeInTheDocument();
  });
});
