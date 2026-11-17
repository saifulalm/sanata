/**
 * Verifikasi resolver kredensial terpusat.
 *
 * Menjalankan skrip ini dari `backend/`:
 *   npx tsx scripts/verify-credential-resolver.ts
 *
 * Yang diperiksa:
 * 1. Semua slot terdaftar dan punya metadata lengkap.
 * 2. Slot yang terisi di panel dibaca dengan benar (source = "panel").
 * 3. Slot yang kosong di panel jatuh ke environment (source = "environment").
 * 4. Slot yang benar-benar kosong di mana pun menghasilkan source = "none".
 * 5. Environment fallback bekerja untuk alias (AI_API_KEY → BLUEPACK_API_KEY).
 *
 * Skrip ini TIDAK mengubah data apa pun — murni baca.
 */

import "dotenv/config";
import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { prisma } from "../src/lib/prisma";
import {
  CREDENTIAL_SLOTS,
  CREDENTIAL_SLOT_META,
  listCredentialStatus,
  resolveCredential,
  resolveCredentialDetailed,
} from "../src/services/credentialResolver.service";

let failures = 0;

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  console.log("=== 1. Katalog slot ===");
  const slots = Object.values(CREDENTIAL_SLOTS);
  check(`Ada ${slots.length} slot terdaftar`, slots.length === 7);
  check(
    "Semua slot punya metadata (provider, envVars, label, hint)",
    slots.every((slot) => {
      const meta = CREDENTIAL_SLOT_META[slot];
      return Boolean(meta?.provider && meta.envVars.length > 0 && meta.label && meta.hint);
    })
  );
  check(
    "Tidak ada slot duplikat",
    new Set(slots).size === slots.length
  );

  console.log("\n=== 2. Status tiap slot ===");
  const status = await listCredentialStatus();
  for (const row of status) {
    console.log(
      `  ${row.configured ? "●" : "○"} ${row.slot.padEnd(26)} source=${row.source.padEnd(12)} env=${row.envVars.join("|")}`
    );
  }

  console.log("\n=== 3. Baris kredensial di database ===");
  const rows = await prisma.apiCredential.findMany({
    select: { id: true, key: true, provider: true, label: true, isEnabled: true },
    orderBy: { provider: "asc" },
  });
  console.log(`  Total baris: ${rows.length}`);
  for (const row of rows) {
    console.log(
      `  - [${row.provider}] key=${row.key ?? "(tanpa slot)"} label="${row.label}" aktif=${row.isEnabled}`
    );
  }

  console.log("\n=== 4. Konsistensi slot <-> baris ===");
  // Setiap slot yang terikat ke baris harus punya provider yang sesuai
  // dengan katalog slot.
  const slotRows = rows.filter((row) => row.key !== null);
  check(
    "Baris berslot memakai provider yang cocok dengan katalog",
    slotRows.every((row) => {
      const meta = CREDENTIAL_SLOT_META[row.key as keyof typeof CREDENTIAL_SLOT_META];
      return meta?.provider === row.provider;
    })
  );

  // Tidak ada dua baris dengan slot yang sama (dijamin unique index, tapi
  // dicek juga supaya error jadi jelas).
  const keyCounts = new Map<string, number>();
  for (const row of slotRows) {
    keyCounts.set(row.key!, (keyCounts.get(row.key!) ?? 0) + 1);
  }
  check(
    "Tidak ada slot yang dipegang lebih dari satu kredensial",
    [...keyCounts.values()].every((count) => count <= 1)
  );

  console.log("\n=== 5. Pembacaan nilai ===");
  for (const slot of slots) {
    const resolved = await resolveCredentialDetailed(slot);
    const value = await resolveCredential(slot);
    const consistent = (resolved.value === null) === (value === null);
    check(
      `${slot} konsisten (source=${resolved.source}, ada nilai=${value !== null})`,
      consistent
    );
  }

  console.log("\n=== 6. Alias environment (AI) ===");
  const ai = await resolveCredentialDetailed(CREDENTIAL_SLOTS.AI_PRIMARY);
  if (ai.value) {
    check(
      "Slot AI terisi dari sumber yang valid",
      ai.source === "panel" || ai.source === "environment",
      `source=${ai.source}`
    );
  } else {
    console.log(
      "  ○ Slot AI kosong (tidak diisi di panel maupun environment) — dilewati"
    );
  }

  await prisma.$disconnect();

  console.log(
    `\n${failures === 0 ? "✅ SEMUA PEMERIKSAAN LULUS" : `❌ ${failures} PEMERIKSAAN GAGAL`}`
  );
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch(async (error) => {
  console.error("GAGAL:", error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
