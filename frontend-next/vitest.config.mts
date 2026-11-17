import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * Konfigurasi test untuk panel admin Next.js.
 *
 * Alias "@" menunjuk `src/` — sama seperti `tsconfig.paths`, supaya test
 * bisa mengimpor modul aplikasi dengan jalur yang sama seperti production.
 *
 * CATATAN: plugin React (`@vitejs/plugin-react`) sengaja TIDAK dipakai.
 * Plugin itu hanya dibutuhkan untuk Fast Refresh di `next dev`, sedangkan
 * Vitest sudah mengubah JSX/TSX lewat esbuild secara bawaan. Selain lebih
 * ringan, ini membebaskan `tsc` dari parsing d.ts plugin yang butuh
 * TypeScript versi lebih baru (repo memakai TypeScript 5.4.5).
 */
export default defineConfig({
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  resolve: {
    // Repo ini npm-workspaces: `frontend-next/node_modules/react` (19.2.4) dan
    // `node_modules/react` di root (19.2.8) bisa sama-sama terpasang. Kalau
    // `react` dan `react-dom` resolve ke salinan BERBEDA, dispatcher React
    // jadi null → "Cannot read properties of null (reading 'useState')".
    // Alias eksplisit ke root memaksa react + react-dom + react-dom/client
    // memakai satu salinan yang sama. `dedupe` saja tak cukup karena
    // Vite tetap bisa memilih salinan berbeda per-importer.
    alias: [
      { find: /^react$/, replacement: path.resolve(import.meta.dirname, "../node_modules/react") },
      { find: /^react-dom$/, replacement: path.resolve(import.meta.dirname, "../node_modules/react-dom") },
      { find: /^react-dom\/(.*)$/, replacement: path.resolve(import.meta.dirname, "../node_modules/react-dom") + "/$1" },
      { find: "@", replacement: path.resolve(import.meta.dirname, "src") },
    ],
  },
});
