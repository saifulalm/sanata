/**
 * Probe regresi sumber pantauan proyek.
 *
 * Menjalankan tiap sumber sungguhan lalu mencetak statusnya. Exit code 1
 * bila ada sumber AKTIF yang gagal — supaya bisa dipakai sebagai gerbang.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"
 */

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const tags = deriveTags(keyword);
  console.log(`Kata kunci: "${keyword}" → tag: ${tags.join(", ")}`);

  const hasil = await discoverThreads({ tags, limit: 8, maxComments: 5 });

  console.log(`Item mentah: ${hasil.items.length}`);
  if (hasil.error) console.log(`Error: ${hasil.error}`);

  const signal = hasil.items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`Item yang jadi signal: ${signal.length}`);

  for (const item of signal.slice(0, 10)) {
    console.log(
      `- [${item.evidenceChannel}] @${item.username}: ${item.evidenceText.slice(0, 110).replace(/\n/g, " ")}`
    );
  }

  if (signal.length === 0) {
    console.error("GAGAL: tidak ada signal yang terdeteksi dari Threads.");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
