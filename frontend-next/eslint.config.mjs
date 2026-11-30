import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),

  // Skrip utilitas legacy di luar bundel aplikasi Next.js.
  //
  // File-file ini dijalankan langsung oleh Node (bukan bagian dari build
  // aplikasi) dan masih memakai CommonJS `require()` serta variabel yang
  // sengaja dibiarkan tak terpakai. Aturan `no-require-imports` dan
  // `no-unused-vars` tidak relevan untuk file-file ini, jadi keduanya
  // dimatikan khusus untuk skrip legacy tersebut.
  {
    files: ["create_page.js", "gen_page.js", "scripts/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
]);

export default eslintConfig;
