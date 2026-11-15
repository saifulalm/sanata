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
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
});
