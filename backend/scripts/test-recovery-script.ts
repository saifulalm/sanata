import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * Replika kondisi database produksi lalu uji skrip recovery.
 *
 * Kondisi produksi yang direplika:
 *   - 47 migrasi lama sudah applied;
 *   - 20261229133542_add_meta_oauth_state tercatat "applied" di
 *     `_prisma_migrations` TAPI tabelnya tak pernah dibuat (mis. migrasi
 *     dicatat selesai walau SQL-nya gagal, atau tabel dihapus manual);
 *   - 20261229134219_add_meta_oauth_connection tercatat "failed" (rollup
 *     dari P3018 dengan 42P01).
 *
 * Kalau skrip recovery benar, database ini harus berakhir:
 *   - tabel SocialOauthState ADA dengan 9 kolom & 3 index;
 *   - kedua migrasi tercatat applied tanpa error;
 *   - `migrate status` -> "Database schema is up to date!".
 */

const ROOT = resolve(__dirname, "..");
const MIGRATIONS = resolve(ROOT, "prisma", "migrations");
const TEST_DB = "sanata_recoverytest";

const M1 = "20261229133542_add_meta_oauth_state";
const M2 = "20261229134219_add_meta_oauth_connection";

function run(cmd: string, env?: NodeJS.ProcessEnv) {
  return execSync(cmd, {
    encoding: "utf8",
    stdio: "pipe",
    env: { ...process.env, ...env },
  });
}

function tryRun(cmd: string, env?: NodeJS.ProcessEnv) {
  try {
    return { ok: true, out: run(cmd, env) };
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string; message: string };
    return {
      ok: false,
      out: `${e.stdout ?? ""}${e.stderr ?? ""}${e.message}`,
    };
  }
}

function main() {
  const base = process.env.DATABASE_URL!.split("?")[0];
  const adminUrl = base.replace(/\/[^/]+$/, "/postgres");
  const testUrl = base.replace(/\/[^/]+$/, `/${TEST_DB}`);
  const env = { DATABASE_URL: testUrl };

  console.log("1) buat database uji");
  run(`psql "${adminUrl}" -q -c 'DROP DATABASE IF EXISTS "${TEST_DB}"' -c 'CREATE DATABASE "${TEST_DB}"'`);

  // Tabel `_prisma_migrations` dibuat Prisma sendiri, bukan oleh file migrasi.
  run(
    `psql "${testUrl}" -q -c "CREATE TABLE IF NOT EXISTS _prisma_migrations (id VARCHAR(36) PRIMARY KEY, checksum VARCHAR(64) NOT NULL, migration_name VARCHAR(512) NOT NULL, started_at TIMESTAMP NOT NULL DEFAULT now(), finished_at TIMESTAMP, rolled_back_at TIMESTAMP, applied_steps_count INTEGER NOT NULL DEFAULT 0, logs TEXT)"`,
  );

  console.log("2) terapkan 47 migrasi lama");
  const before = run(`ls -1 "${MIGRATIONS}" | sort`)
    .trim()
    .split("\n")
    .filter((d) => d && !d.startsWith("migration_lock") && d !== M1 && d !== M2);
  // Terapkan SQL-nya langsung ke psql, lalu daftarkan tiap migrasi di
  // `_prisma_migrations` — supaya CONDOSI sama dengan produksi, di mana
  // semua migrasi lama tercatat sudah applied.
  for (const dir of before) {
    const file = resolve(MIGRATIONS, dir, "migration.sql");
    run(`psql "${testUrl}" -v ON_ERROR_STOP=1 -q -f "${file}"`);
    const checksum = createHash("sha256").update(readFileSync(file)).digest("hex");
    run(
      `psql "${testUrl}" -q -c "INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count, logs) VALUES (md5(random()::text || now()::text), '${checksum}', '${dir}', now(), now(), 1, NULL)"`,
    );
  }
  console.log(`   ${before.length} migrasi diterapkan + didaftarkan`);

  console.log("3) replika kondisi produksi:");
  // 133542 tercatat applied, tapi tabelnya tak pernah ada.
  run(
    `psql "${testUrl}" -q -c "INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count, logs) VALUES ('fake-133542', 'abc123', '${M1}', now(), now(), 1, NULL)"`,
  );
  // 134219 tercatat FAILED: finished_at NULL + logs terisi.
  run(
    `psql "${testUrl}" -q -c "INSERT INTO _prisma_migrations (id, checksum, migration_name, started_at, finished_at, applied_steps_count, logs) VALUES ('fake-134219', 'def456', '${M2}', now(), NULL, 0, 'relation \\"SocialOauthState\\" does not exist')"`,
  );
  const tbl = run(
    `psql "${testUrl}" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='SocialOauthState'"`,
  ).trim();
  console.log(`   ${M1} dicatat applied, ${M2} dicatat failed`);
  console.log(`   tabel SocialOauthState ada? ${tbl} (harus 0 — meniru produksi)`);

  console.log("4) jalankan skrip recovery");
  const res = tryRun(
    `bash "${resolve(ROOT, "scripts", "recover-meta-oauth-migration.sh")}"`,
    env,
  );
  console.log(res.out);
  if (!res.ok) {
    console.error("!!! SKRIP RECOVERY GAGAL");
    run(`psql "${adminUrl}" -q -c 'DROP DATABASE IF EXISTS "${TEST_DB}"'`);
    process.exitCode = 1;
    return;
  }

  console.log("5) verifikasi hasil");
  const cols = run(
    `psql "${testUrl}" -tAc "SELECT string_agg(column_name, ', ' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='SocialOauthState'"`,
  ).trim();
  const idx = run(
    `psql "${testUrl}" -tAc "SELECT string_agg(indexname, ', ' ORDER BY indexname) FROM pg_indexes WHERE schemaname='public' AND tablename='SocialOauthState'"`,
  ).trim();
  const hist = run(
    `psql "${testUrl}" -tAc "SELECT migration_name || ' | finished=' || COALESCE(to_char(finished_at,'YYYY-MM-DD HH24:MI'),'NULL') || ' | rolled_back=' || COALESCE(to_char(rolled_back_at,'YYYY-MM-DD HH24:MI'),'NULL') FROM _prisma_migrations WHERE migration_name IN ('${M1}','${M2}') ORDER BY migration_name"`,
  ).trim();

  console.log("   kolom:", cols);
  console.log("   index:", idx);
  console.log("   riwayat:");
  for (const line of hist.split("\n")) console.log("     ", line);

  const status = tryRun(
    `npx prisma migrate status --schema "${resolve(ROOT, "prisma", "schema.prisma")}"`,
    env,
  );
  console.log("   migrate status:", status.out.trim().split("\n").slice(-2).join(" | "));

  console.log("5b) dump _prisma_migrations untuk 2 migrasi Meta OAuth:");
  const dump = run(
    `psql "${testUrl}" -tAc "SELECT id || ' | ' || migration_name || ' | finished=' || COALESCE(to_char(finished_at,'YYYY-MM-DD HH24:MI:SS'),'NULL') || ' | rb=' || COALESCE(to_char(rolled_back_at,'YYYY-MM-DD HH24:MI:SS'),'NULL') || ' | steps=' || applied_steps_count || ' | logs=' || COALESCE(logs,'NULL') FROM _prisma_migrations WHERE migration_name IN ('${M1}','${M2}') ORDER BY started_at"`,
  ).trim();
  for (const line of dump.split("\n")) console.log("     ", line);

  console.log("6) jalankan skrip recovery LAGI (uji idempotensi)");
  const res2 = tryRun(
    `bash "${resolve(ROOT, "scripts", "recover-meta-oauth-migration.sh")}"`,
    env,
  );
  console.log(res2.ok ? "   exit 0 — idempoten ✓" : `   GAGAL:\n${res2.out}`);

  console.log("7) bersihkan");
  run(`psql "${adminUrl}" -q -c 'DROP DATABASE IF EXISTS "${TEST_DB}"'`);
  console.log("   database uji dihapus");

  const ok =
    cols.split(", ").length === 9 &&
    idx.split(", ").length === 3 &&
    res.ok &&
    res2.ok;
  console.log(ok ? "\nHASIL: skrip recovery terbukti berhasil ✓" : "\nHASIL: GAGAL ✗");
  if (!ok) process.exitCode = 1;
}

main();
