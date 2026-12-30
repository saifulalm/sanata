import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Link from "next/link";
import { SettingsForm } from "./SettingsForm";

// Modul `server-only` melempar error saat diimpor di lingkungan non-server,
// dan `SettingsForm` menarik `@/lib/adminApi` (melalui `./actions` dan
// `media-actions`). Pola yang sama dipakai `lib/cashAdvance.test.ts`.
vi.mock("server-only", () => ({}));

/**
 * Bilah simpan lengket di `/admin/site-content`.
 *
 * Latar belakang: halaman ini memuat SETELAPAN PULUHAN field pengaturan CMS
 * dalam satu `<form>`, sehingga dokumennya bisa mencapai belasan ribu
 * piksel. Tombol "Simpan" yang hanya ada di header panel memaksa admin
 * menggulir kembali ke ATAS halaman untuk menyimpan perubahan.
 *
 * Dua regresi yang harus dicegah test ini:
 *
 * 1. Bilah simpan harus berada DI LUAR `<Panel>`, bukan di dalam.
 *    `Panel` memakai `backdrop-blur-xl`; elemen dengan `backdrop-filter`
 *    membuat containing block, dan `position: sticky` di dalamnya tidak
 *    akan menempel ke viewport.
 *
 * 2. Bilah simpan harus elemen TERAKHIR di dalam `<form>`. Kalau diletakkan
 *    sebelum kartu Legal, `sticky bottom-0` melepaskannya dari layar tepat
 *    di bagian paling bawah halaman — justru di tempat tombol Simpan paling
 *    dibutuhkan.
 *
 * Perilaku `position: sticky` tidak diuji lewat jsdom (jsdom tidak punya
 * layout engine, jadi `getBoundingClientRect` selalu mengembalikan nol).
 * Yang diuji di sini adalah STRUKTUR DOM yang membuat sticky itu bekerja,
 * dan itu yang bisa rusak diam-diam tanpa ketahuan.
 */

vi.mock("./actions", () => ({
  updateSettingsAction: async () => ({ status: "idle" as const }),
}));

const settings = [
  { key: "home.hero.title", label: "Judul Hero", type: "text", group: "Beranda", value: "Judul" },
  { key: "home.hero.subtitle", label: "Subjudul Hero", type: "text", group: "Beranda", value: "Sub" },
] as never[];

describe("SettingsForm — bilah simpan lengket", () => {
  test("bilah simpan ada dan memuat tombol Simpan Pengaturan", () => {
    render(<SettingsForm settings={settings} />);

    const bar = document.querySelector(".sticky");
    expect(bar).not.toBeNull();

    // Ada dua tombol "Simpan Pengaturan": satu di header panel (tetap
    // dipertahankan), satu lagi di bilah lengket.
    const buttons = screen.getAllByRole("button", { name: /simpan pengaturan/i });
    expect(buttons.length).toBe(2);
  });

  test("bilah simpan berada DI LUAR Panel (tidak di dalam elemen backdrop-blur)", () => {
    render(<SettingsForm settings={settings} />);

    const bar = document.querySelector(".sticky") as HTMLElement;
    expect(bar).not.toBeNull();

    // Kalau bilah simpan berada di dalam `Panel`, ia akan punya leluhur
    // dengan `backdrop-filter` — dan sticky tidak akan menempel ke viewport.
    const panel = bar.closest("section");
    expect(panel).toBeNull();
  });

  test("bilah simpan adalah elemen terakhir di dalam form", () => {
    render(<SettingsForm settings={settings} />);

    const form = document.querySelector("form") as HTMLFormElement;
    expect(form).not.toBeNull();

    const bar = document.querySelector(".sticky") as HTMLElement;
    expect(form.lastElementChild).toBe(bar);
  });

  test("konten tambahan dirender di dalam form, sebelum bilah simpan", () => {
    render(
      <SettingsForm settings={settings}>
        <Link href="/admin/site-content/privacy_sections">Kebijakan Privasi</Link>
      </SettingsForm>
    );

    const form = document.querySelector("form") as HTMLFormElement;
    const link = screen.getByRole("link", { name: /kebijakan privasi/i });
    const bar = document.querySelector(".sticky") as HTMLElement;

    // Kartu Legal harus DI DALAM form, kalau tidak batas bawah form
    // berakhir jauh di atas akhir halaman dan bilah simpan terlepas
    // dari layar sebelum admin mencapai bagian paling bawah.
    expect(form.contains(link)).toBe(true);

    // Dan harus mendahului bilah simpan.
    expect(
      link.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  test("bilah simpan berisi tombol submit agar tetap mengirim form", () => {
    render(<SettingsForm settings={settings} />);

    const bar = document.querySelector(".sticky") as HTMLElement;
    const submit = bar.querySelector('button[type="submit"]');
    expect(submit).not.toBeNull();
    expect(submit?.textContent).toMatch(/simpan pengaturan/i);
  });

  test("bilah simpan TIDAK memakai margin negatif, agar rata dengan kartu Panel", () => {
    render(<SettingsForm settings={settings} />);

    const bar = document.querySelector(".sticky") as HTMLElement;
    const classes = bar.className;

    // `-mx-5` membuat bilah melebar 20px ke kiri dan kanan dibanding kartu
    // Panel di atasnya. Tepinya jadi tidak rata dengan isi panel, dan tombol
    // Simpan di bilah bergeser 24px dari tombol Simpan di header panel.
    expect(classes).not.toMatch(/(^|\s)-\w*mx-/);
    // Padding dalam harus sama dengan `px-5` header Panel supaya tepi
    // kanan kedua tombol Simpan jatuh di piksel yang sama.
    expect(classes).toMatch(/(^|\s)px-5(\s|$)/);
  });

  test("wrapper field punya min-w-0, agar tak memaksa halaman melebar di mobile", () => {
    const { container } = render(<SettingsForm settings={settings} />);

    // Item grid punya `min-width: auto` secara bawaan, jadi isinya tak
    // boleh menyusut lebih kecil dari lebar minimumnya. Untuk `<textarea>`
    // berlebar, `min-content` itu berasal dari atribut `cols` bawaan
    // (~400px), bukan dari teks yang ditampilkan — tanpa `min-w-0`, satu
    // field saja sudah memaksa seluruh halaman admin melebar dan
    // memunculkan scroll horizontal di layar 390px.
    const grid = container.querySelector('div[class*="grid"]');
    expect(grid).not.toBeNull();

    const items = Array.from(grid!.children);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.className).toMatch(/(^|\s)min-w-0(\s|$)/);
    }
  });
});
