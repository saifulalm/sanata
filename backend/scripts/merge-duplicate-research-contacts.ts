/**
 * Merging kontak marketing kembar yang dibuat oleh jalur riset.
 *
 * Bug: sebelum ada kunci `marketingContactId` pada lead, promotion yang
 * dijalankan berulang membuat kontak BARU untuk orang yang sama — karena
 * Mastodon & RSS umumnya tak memuat nomor di bio, jadi pencocokan
 * nomor/surel tak pernah menemukan kontak yang sudah ada.
 *
 * Skrip ini menggabungkan kontak kembar: satu kontak dipertahankan (yang
 * tertaut ke lead), lead & kontak lain diarahkan ke sana, lalu kontak
 * kembar dihapus. Data admin (catatan, tag, skor) digabung, bukan
 * ditimpa.
 *
 * Jalankan: npx tsx scripts/merge-duplicate-research-contacts.ts
 */

import { prisma } from "../src/lib/prisma";

/** Menggabungkan dua daftar tag tanpa duplikat. */
function mergeTags(a: unknown, b: unknown): string[] {
  const lama = Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  const baru = Array.isArray(b) ? b.filter((x): x is string => typeof x === "string") : [];
  return Array.from(new Set([...lama, ...baru]));
}

/** Menggabungkan catatan tanpa baris duplikat. */
function mergeNotes(a: string | null, b: string | null): string | null {
  const gabung = new Set<string>();
  for (const sumber of [a, b]) {
    for (const baris of (sumber ?? "").split("\n")) {
      const bersih = baris.trim();
      if (bersih) gabung.add(bersih);
    }
  }
  const hasil = Array.from(gabung).join("\n");
  return hasil || null;
}

/** Menjalankan skrip. */
async function main(): Promise<void> {
  const kontakRiset = await prisma.marketingContact.findMany({
    where: { source: "RISET_KONSTRUKSI" },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      tags: true,
      notes: true,
      leadScore: true,
    },
  });

  console.log(`Kontak hasil riset: ${kontakRiset.length}`);

  // Kelompokkan berdasarkan nama (tanpa prefiks "Riset: ") — nama kontak
  // hasil riset diturunkan dari username lead, jadi sama = orang sama.
  const kelompok = new Map<string, typeof kontakRiset>();
  for (const kontak of kontakRiset) {
    const kunci = kontak.name.replace(/^Riset:\s*/, "").trim().toLowerCase();
    const daftar = kelompok.get(kunci) ?? [];
    daftar.push(kontak);
    kelompok.set(kunci, daftar);
  }

  let digabung = 0;

  for (const [kunci, daftar] of kelompok) {
    if (daftar.length <= 1) continue;

    console.log(`\nKontak kembar untuk "${kunci}": ${daftar.length} baris`);

    // Kontak utama = kontak yang tertaut ke lead. Kalau tak ada, ambil
    // yang tertua.
    const leads = await prisma.scrapedLeadProfile.findMany({
      where: {
        marketingContactId: { in: daftar.map((k) => k.id) },
      },
      select: { id: true, marketingContactId: true, platform: true, username: true },
    });

    const idUtama =
      leads[0]?.marketingContactId ?? daftar[0].id;
    const utama = daftar.find((k) => k.id === idUtama) ?? daftar[0];
    const lain = daftar.filter((k) => k.id !== utama.id);

    console.log(`  Dipertahankan: ${utama.id} (${utama.name})`);

    let tags = utama.tags;
    let notes = utama.notes;
    let skor = utama.leadScore;

    for (const kembar of lain) {
      tags = mergeTags(tags, kembar.tags);
      notes = mergeNotes(notes, kembar.notes);
      skor = Math.max(skor, kembar.leadScore);
      console.log(`  Digabung: ${kembar.id} (${kembar.name})`);
    }

    await prisma.marketingContact.update({
      where: { id: utama.id },
      data: {
        tags: tags as never,
        notes,
        leadScore: skor,
        phone: utama.phone ?? lain.find((k) => k.phone)?.phone ?? null,
        email: utama.email ?? lain.find((k) => k.email)?.email ?? null,
      },
    });

    // Arahkan semua lead ke kontak utama.
    await prisma.scrapedLeadProfile.updateMany({
      where: { marketingContactId: { in: lain.map((k) => k.id) } },
      data: { marketingContactId: utama.id },
    });

    // Hapus kontak kembar.
    await prisma.marketingContact.deleteMany({
      where: { id: { in: lain.map((k) => k.id) } },
    });

    digabung += lain.length;
  }

  console.log(`\nTotal kontak kembar yang digabung: ${digabung}`);
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    prisma.$disconnect();
  });
