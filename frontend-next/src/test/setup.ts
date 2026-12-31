import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Membersihkan DOM antar test supaya query tidak menemukan elemen leftovers.
afterEach(() => {
  cleanup();
});

/**
 * Polyfill `window.matchMedia` untuk jsdom.
 *
 * jsdom belum mengimplementasikan `matchMedia`, sementara beberapa komponen
 * publik memakainya untuk membaca `prefers-reduced-motion` (carousel hero,
 * `HeroSceneCarousel`, `BuildingSceneCanvas`, `ExplodedFloorSection`).
 * Tanpa polyfill, komponen itu gagal saat diuji — bukan karena bug-nya,
 * tapi karena lingkungan testnya.
 *
 * Tiruan ini cukup untuk yang dipakai repo: `matches` (false secara bawaan)
 * plus `addEventListener`/`removeEventListener`/`addListener`/`removeListener`
 * agar komponen boleh berlangganan perubahan tanpa error.
 */
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const matchMedia = (query: string): MediaQueryList => {
    const mql = {
      media: query,
      matches: false,
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      addListener: (listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeListener: (listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      dispatchEvent: () => true,
    };

    return mql as unknown as MediaQueryList;
  };

  Object.defineProperty(window, "matchMedia", {
    value: matchMedia,
    configurable: true,
    writable: true,
  });
}
