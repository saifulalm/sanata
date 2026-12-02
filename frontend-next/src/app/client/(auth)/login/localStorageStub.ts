/**
 * Stub `localStorage` / `sessionStorage` untuk test di environment jsdom.
 *
 * MASALAH YANG INI SELESAIKAN
 * --------------------------
 * Semua `import` ESM dihoist dan dievaluasi SEBELUM body modul berjalan.
 * Kalau definisi stub diletakkan sebagai statement di dalam berkas test,
 * statement itu baru jalan SETELAH seluruh import dievaluasi. Artinya modul
 * yang diimpor (mis. `./page`) sudah dievaluasi tanpa stub — aman sekarang
 * hanya karena `page.tsx` membaca `localStorage` di dalam `useEffect`.
 * Begitu modul itu membaca `localStorage` di level modul, test crash dengan
 * `TypeError: Cannot read properties of undefined (reading 'getItem')` —
 * gejala yang mudah disalahartikan sebagai bug fitur.
 *
 * SOLUSI
 * ------
 * Stub dipisah ke modul sendiri yang dipasang ke `globalThis` di level modul.
 * Dengan mengimpor modul stub LEBIH DAHULU di baris import pertama:
 *
 *   import "./localStorageStub";        // <- dievaluasi lebih dulu
 *   import LoginPage from "./page";     // <- baru dievaluasi setelahnya
 *
 * Modul ESM dievaluasi sesuai urutan deklarasi import, jadi stub sudah aktif
 * sebelum `./page` dievaluasi.
 *
 * CATATAN: Node >= 22 mengekspos `localStorage` eksperimental global yang
 * membayangi implementasi jsdom dan melempar error saat diakses tanpa
 * `--localstorage-file`, jadi di sini kita timpa dengan implementasi
 * in-memory sederhana.
 */

/** Isi store localStorage tiruan (key -> value). */
export const localStorageStore = new Map<string, string>();
/** Isi store sessionStorage tiruan (key -> value). */
export const sessionStorageStore = new Map<string, string>();

/** Membuat objek Storage in-memory dari sebuah Map. */
function createMemoryStorage(store: Map<string, string>): Storage {
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => void store.delete(key),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
  };
}

/**
 * Memasang stub `localStorage` dan `sessionStorage` ke `globalThis`.
 *
 * Fungsi ini dipanggil otomatis saat modul ini diimpor (lihat baris bawah),
 * tapi tetap diekspor supaya bisa dipanggil ulang bila ada test lain yang
 * menimpa global tersebut.
 */
export function installLocalStorageStub(): void {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: createMemoryStorage(localStorageStore),
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    writable: true,
    value: createMemoryStorage(sessionStorageStore),
  });
}

// Pasang stub seketika saat modul ini dievaluasi, supaya berkas test cukup
// mengimpor modul ini DI ATAS import modul yang diuji.
installLocalStorageStub();
