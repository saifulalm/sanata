import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
  resolve: { alias: [{ find: /^@\/(.*)$/, replacement: path.resolve(import.meta.dirname, "src") + "/$1" }] },
});
