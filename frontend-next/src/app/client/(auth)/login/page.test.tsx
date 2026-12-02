import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * Halaman login portal klien.
 *
 * Halaman `/client/register` ada dan berfungsi, tapi sebelumnya tak punya
 * pintu masuk dari halaman login — satu-satunya cara mencapainya adalah
 * mengetik URL. Test ini mengunci bahwa tautan pendaftaran ada dan
 * menunjuk ke alamat yang benar.
 */

// Node >= 22 mengekspos `localStorage` eksperimental global yang membayangi
// implementasi jsdom dan melempar error saat diakses tanpa --localstorage-file.
// Halaman login membaca localStorage untuk mengisi email yang diingat,
// jadi di sini kita-stub dengan implementasi in-memory sederhana.
const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  },
});

import LoginPage from "./page";

describe("halaman login klien", () => {
  test("menyediakan tautan pendaftaran akun", () => {
    render(<LoginPage />);

    const link = screen.getByRole("link", { name: /daftar/i });
    expect(link.getAttribute("href")).toBe("/client/register");
  });
});
