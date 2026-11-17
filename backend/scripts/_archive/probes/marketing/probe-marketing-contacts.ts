/**
 * Probe data kontak marketing: duplikasi nomor, format nomor, dan cakupan
 * kontak yang bisa dicocokkan dengan pesan masuk WhatsApp.
 *
 * Jalankan: cd backend && npx tsx scripts/probe-marketing-contacts.ts
 */
import { prisma } from "@/lib/prisma";

/** Normalisasi nomor ke digit saja — sama dengan `cleanPhone` di service. */
function digits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

async function main() {
  const contacts = await prisma.marketingContact.findMany({
    select: { id: true, name: true, phone: true, email: true, status: true, consentMarketing: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(`total kontak: ${contacts.length}`);
  console.log(
    contacts
      .map(
        (c) =>
          `${c.name} | ${c.phone ?? "-"} | ${c.email ?? "-"} | ${c.status} | consent=${
            c.consentMarketing ? "Y" : "N"
          }`
      )
      .join("\n")
  );

  // Deteksi nomor yang sama setelah normalisasi — ini yang menyebabkan
  // pemetaan pesan masuk ambigu.
  const map = new Map<string, string[]>();
  for (const c of contacts) {
    const d = digits(c.phone);
    if (!d) continue;
    const key = d.startsWith("0") ? `62${d.slice(1)}` : d.startsWith("62") ? d : d.length <= 10 ? `62${d}` : d;
    map.set(key, [...(map.get(key) ?? []), c.name]);
  }
  const dupes = [...map.entries()].filter(([, names]) => names.length > 1);
  console.log(`\nnomor duplikat: ${dupes.length}`);
  for (const [key, names] of dupes) console.log(`  ${key} -> ${names.join(", ")}`);

  const withoutPhone = contacts.filter((c) => !digits(c.phone));
  console.log(`kontak tanpa nomor: ${withoutPhone.length}`);

  // Pesan masuk yang sudah tercatat — apakah ada yang cocok dengan kontak?
  const events = await prisma.whatsAppInboundEvent.findMany({
    where: { event: "message.received" },
    select: { id: true, senderId: true, senderName: true, body: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  console.log(`\nevent message.received tercatat: ${events.length}`);
  for (const e of events) {
    const d = digits(e.senderId);
    const match = contacts.find((c) => digits(c.phone) && digits(c.phone).slice(-10) === d.slice(-10));
    console.log(
      `  ${e.createdAt.toISOString()} dari=${e.senderId} cocok=${match?.name ?? "TIDAK ADA"} body="${(e.body ?? "").slice(0, 60)}"`
    );
  }

  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
