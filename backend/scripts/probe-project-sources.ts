/**
 * Probe regresi sumber pantauan proyek.
 *
 * Menjalankan tiap sumber sungguhan lalu mencetak statusnya. Exit code 1
 * bila ada sumber AKTIF yang gagal — supaya bisa dipakai sebagai gerbang.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-project-sources.ts "bangun rumah"
 */

import { discoverThreads } from "@/services/projectMonitor/discovery/threads";
import { discoverInstagram } from "@/services/projectMonitor/discovery/instagram";
import { discoverOpenSources } from "@/services/projectMonitor/discovery/openSources";
import { blockedOutcomes } from "@/services/projectMonitor/discovery/blocked";
import { deriveTags, isProjectSignal } from "@/services/projectMonitor/signals";
import { extractProjectContact } from "@/services/projectMonitor/contact";

async function main(): Promise<void> {
  const keyword = process.argv[2] ?? "bangun rumah";
  const tags = deriveTags(keyword);
  console.log(`Kata kunci: "${keyword}" → tag: ${tags.join(", ")}`);

  // ------------------------------------------------------------------
  // Threads
  // ------------------------------------------------------------------
  const hasil = await discoverThreads({ tags, limit: 8, maxComments: 5 });

  console.log(`\n=== THREADS ===`);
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

  // ------------------------------------------------------------------
  // Instagram
  // ------------------------------------------------------------------
  const handles = (process.env.IG_HANDLES ?? "sudutsipil,rumahsimple,abadirizki").split(",");
  const ig = await discoverInstagram({ handles, limit: 3, maxComments: 5 });

  console.log(`\n=== INSTAGRAM ===`);
  console.log(`Profil dengan bio: ${ig.bios.length}`);
  for (const bio of ig.bios) {
    const kontak = extractProjectContact({ bioText: bio.bio, externalUrl: null });
    console.log(`- @${bio.handle}: ${bio.bio.slice(0, 90).replace(/\n/g, " ")}`);
    console.log(`  kontak: wa=${kontak.whatsapp ?? "-"} email=${kontak.email ?? "-"}`);
  }
  console.log(`Item mentah: ${ig.items.length}`);
  if (ig.error) console.log(`Error: ${ig.error}`);

  const signalIg = ig.items.filter((item) => isProjectSignal(item.evidenceText));
  console.log(`Item yang jadi signal: ${signalIg.length}`);
  for (const item of signalIg.slice(0, 10)) {
    console.log(
      `- [${item.evidenceChannel}] @${item.username}: ${item.evidenceText.slice(0, 110).replace(/\n/g, " ")}`
    );
  }

  // ------------------------------------------------------------------
  // Sumber open
  // ------------------------------------------------------------------
  const open = await discoverOpenSources({ keyword, limit: 5 });

  console.log(`\n=== SUMBER OPEN ===`);
  for (const outcome of open.outcomes) {
    console.log(
      `[${outcome.status}] ${outcome.label} → ${outcome.itemCount} item${outcome.message ? ` (${outcome.message})` : ""}`
    );
  }
  console.log(`Total item sumber open: ${open.items.length}`);

  // ------------------------------------------------------------------
  // Sumber yang diblokir
  // ------------------------------------------------------------------
  console.log(`\n=== SUMBER DIBLOKIR ===`);
  for (const outcome of blockedOutcomes()) {
    console.log(`[${outcome.status}] ${outcome.label}`);
  }

  const jumlahOk = open.outcomes.filter((row) => row.status === "OK" && row.itemCount > 0).length;
  if (jumlahOk < 3) {
    console.error(
      `GAGAL: hanya ${jumlahOk} sumber open yang berstatus OK dengan item > 0 (minimal 3).`
    );
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
