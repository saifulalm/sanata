import { PrismaClient } from "@prisma/client";
import { execSync } from "node:child_process";
import { resolve } from "node:path";

/**
 * Uji portabilitas migrasi Meta OAuth terhadap database BERSIH.
 *
 * Skenario yang ditiru: database produksi yang tak pernah menjalankan
 * migrasi `20261229133542_add_meta_oauth_state`, tapi sudah punya seluruh
 * migrasi sebelumnya (termasuk yang membuat index yang dulu di-DROP oleh
 * migrasi mentah).
 *
 * Kalau migrasi ini masih punya drift, database bersih ini akan gagal —
 * persis seperti yang terjadi di produksi.
 */

const prisma = new PrismaClient();

/** Prefix database uji — dibersihkan di akhir. */
const TEST_DB = "sanata_migtest_oauth";

/** Absolut, karena skrip bisa dijalankan dari direktori mana pun. */
const ROOT = resolve(__dirname, "..");
const MIGRATIONS_DIR = resolve(ROOT, "prisma", "migrations");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum di-set");

  // psql tak bisa parse query param Prisma (`?schema=public`) — dibuang.
  const baseUrl = url.split("?")[0];
  const adminUrl = baseUrl.replace(/\/[^/]+$/, "/postgres");
  const testUrl = baseUrl.replace(/\/[^/]+$/, `/${TEST_DB}`);

  console.log("1) buat database uji bersih");
  execSync(
    `psql "${adminUrl}" -c 'DROP DATABASE IF EXISTS "${TEST_DB}"' -c 'CREATE DATABASE "${TEST_DB}"'`,
    { stdio: "inherit" },
  );

  console.log("2) jalankan SEMUA migrasi sebelum Meta OAuth");
  const before = execSync(
    `ls -1 "${MIGRATIONS_DIR}" | sort | grep -v '20261229133542\\|20261229134219'`,
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .filter((dir) => dir && !dir.startsWith("migration_lock"));

  for (const dir of before) {
    const sql = resolve(MIGRATIONS_DIR, dir, "migration.sql");
    try {
      execSync(`psql "${testUrl}" -v ON_ERROR_STOP=1 -q -f "${sql}"`, {
        stdio: "pipe",
      });
    } catch (error) {
      const out = String(error.stdout ?? "") + String(error.stderr ?? "");
      console.error(`   GAGAL di ${dir}: ${out.slice(-500)}`);
      throw error;
    }
  }
  console.log(`   ${before.length} migrasi diterapkan`);

  console.log("3) jalankan dua migrasi Meta OAuth");
  for (const dir of [
    "20261229133542_add_meta_oauth_state",
    "20261229134219_add_meta_oauth_connection",
  ]) {
    const sql = resolve(MIGRATIONS_DIR, dir, "migration.sql");
    execSync(`psql "${testUrl}" -v ON_ERROR_STOP=1 -q -f "${sql}"`, {
      stdio: "pipe",
    });
    console.log(`   ${dir} OK`);
  }

  console.log("4) jalankan ulang dua migrasi Meta OAuth (uji idempotensi)");
  for (const dir of [
    "20261229133542_add_meta_oauth_state",
    "20261229134219_add_meta_oauth_connection",
  ]) {
    const sql = resolve(MIGRATIONS_DIR, dir, "migration.sql");
    execSync(`psql "${testUrl}" -v ON_ERROR_STOP=1 -q -f "${sql}"`, {
      stdio: "pipe",
    });
    console.log(`   ${dir} OK (idempoten)`);
  }

  console.log("5) cek hasil akhir");
  const cols = await prisma.$queryRawUnsafe<Array<{ column_name: string }>>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'SocialOauthState' ORDER BY ordinal_position`,
  );
  console.log(
    "   kolom SocialOauthState:",
    cols.map((c) => c.column_name).join(", "),
  );

  const idx = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(
    `SELECT indexname FROM pg_indexes WHERE tablename = 'SocialOauthState'`,
  );
  console.log(
    "   index:",
    idx.map((i) => i.indexname).join(", "),
  );

  console.log("6) bersihkan");
  execSync(`psql "${adminUrl}" -c 'DROP DATABASE IF EXISTS "${TEST_DB}"'`, {
    stdio: "inherit",
  });
  console.log("   database uji dihapus");

  console.log("\nHASIL: migrasi Meta OAuth portabel ke database bersih ✓");
}

main()
  .catch(async (error) => {
    console.error("\nGAGAL:", error instanceof Error ? error.message : error);
    // Pastikan database uji tak tertinggal.
    try {
      const url = process.env.DATABASE_URL!;
      const adminUrl = url.split("?")[0].replace(/\/[^/]+$/, "/postgres");
      execSync(
        `psql "${adminUrl}" -c 'DROP DATABASE IF EXISTS "${TEST_DB}"'`,
        { stdio: "ignore" },
      );
    } catch {
      /* biarkan */
    }
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
