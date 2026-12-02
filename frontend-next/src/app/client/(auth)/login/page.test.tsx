import { describe, expect, test, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Halaman login portal klien.
 *
 * Halaman `/client/register` ada dan berfungsi, tapi sebelumnya tak punya
 * pintu masuk dari halaman login — satu-satunya cara mencapainya adalah
 * mengetik URL. Test ini mengunci bahwa tautan pendaftaran ada dan
 * menunjuk ke alamat yang benar.
 */

// PENTING: modul stub DIJALANKAN LEBIH DAHULU daripada `./page`.
// Semua import ESM dievaluasi sesuai urutan deklarasi, jadi stub
// `localStorage` sudah terpasang sebelum `./page` dievaluasi. Lihat
// `./localStorageStub.ts` untuk penjelasan lengkapnya.
import { localStorageStore, sessionStorageStore } from "./localStorageStub";

import LoginPage from "./page";

describe("halaman login klien", () => {
  // Bersihkan store tiap test supaya state `client_remember_email` tak bocor
  // antar test (email yang disimpan di satu test akan mengisi field di test lain).
  beforeEach(() => {
    localStorageStore.clear();
    sessionStorageStore.clear();
  });

  test("menyediakan tautan pendaftaran akun", () => {
    render(<LoginPage />);

    const link = screen.getByRole("link", { name: /daftar/i });
    expect(link.getAttribute("href")).toBe("/client/register");
  });
});
