/**
 * Probe regresi sumber pantauan proyek.
 *
 * Menjalankan tiap sumber sungguhan lalu mencetak statusnya.
 *
 * Exit code 1 bila ada sumber **aktif** yang gagal — supaya bisa dipakai
 * sebagai gerbang sebelum deploy.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"
 */

import { collectSourceOutcomes } from "@/services/projectMonitor/discovery";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";

/**
 * Sumber yang statusnya HARUS berhasil — kalau gagal, gerbang gagal.
 *
 * Daftar ini mengikuti sumber yang benar-benar diambil otomatis.
 * Sumber yang DITOLAK robots.txt tak masuk sini — mereka wajib tampil
 * eksplisit dengan statusnya, bukan dianggap gagal.
 */
const SUMBER_AKTIF = new Set([
  "THREADS",
  "INSTAGRAM",
  "BING_NEWS",
  "MASTODON_TAG",
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
]);

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const handles = (process.env.IG_HANDLES ?? "sudutsipil,rumahsimple,abadirizki").split(",");
  const tags = deriveTags(keyword);

  console.log(`Kata kunci: "${keyword}"`);
  console.log(`Tag: ${tags.join(", ")}`);
  console.log(`Handle IG: ${handles.join(", ")}\n`);

  const { items, outcomes } = await collectSourceOutcomes({
    keyword,
    tags,
    instagramHandles: handles,
    limit: 8,
    maxComments: 5,
    // Sumber open ikut dijalankan — probe harus memverifikasi SEMUA
    // sumber aktif, bukan hanya Meta.
    includeOpenSources: true,
  });

  console.log("=== STATUS SUMBER ===");
  for (const outcome of outcomes) {
    console.log(
      `[${outcome.status}] ${outcome.label} → ${outcome.itemCount} item${
        outcome.message ? ` (${outcome.message})` : ""
      }`
    );
  }

  console.log(`\nItem mentah: ${items.length}`);

  const signal = items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`Item yang jadi signal: ${signal.length}`);
  for (const item of signal.slice(0, 12)) {
    console.log(
      `- [${item.evidenceChannel}] @${item.username}: ${item.evidenceText
        .slice(0, 110)
        .replace(/\n/g, " ")}`
    );
  }

  console.log("\n=== SUMBER DIBLOKIR ===");
  for (const outcome of blockedOutcomes()) {
    console.log(`[${outcome.status}] ${outcome.label}`);
  }

  // ------------------------------------------------------------------
  // Gerbang
  // ------------------------------------------------------------------
  const gagal = outcomes.filter(
    (row) => SUMBER_AKTIF.has(row.platform) && row.status === "ERROR"
  );

  if (gagal.length > 0) {
    console.error(
      `\nGAGAL: ${gagal.length} sumber aktif error: ${gagal
        .map((row) => `${row.platform} (${row.message ?? "tanpa pesan"})`)
        .join(" | ")}`
    );
    process.exit(1);
  }

  if (signal.length === 0) {
    console.error("\nGAGAL: tidak ada signal yang terdeteksi dari sumber aktif.");
    process.exit(1);
  }

  console.log("\nSemua sumber aktif normal.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
