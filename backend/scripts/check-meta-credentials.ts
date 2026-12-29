import { prisma } from "@/lib/prisma";

/**
 * Probe satu-off: tampilkan slot kredensial Meta yang TERISI (tanpa
 * membocorkan nilainya). Dipakai untuk memeriksa apakah App ID / App Secret
 * sudah diisi lewat panel Kredensial.
 */
(async () => {
  const rows = await prisma.apiCredential.findMany({
    select: { provider: true, key: true, secret: true, isEnabled: true },
    orderBy: { key: "asc" },
  });

  for (const row of rows) {
    const filled = Boolean(row.secret && row.secret.length > 0);
    console.log(
      `${row.provider} | ${row.key} | filled=${filled} | enabled=${row.isEnabled}`,
    );
  }

  console.log(`TOTAL: ${rows.length} kredensial terdaftar`);
  await prisma.$disconnect();
})();
