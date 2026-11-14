/**
 * Setel ulang password seluruh akun backoffice (ADMIN + EDITOR) menjadi
 * `admin123` pada domain resmi `@sanatagroup.id`.
 *
 * Idempoten — aman dijalankan berulang kali.
 * Jalankan: cd backend && npx tsx prisma/reset-admin-password.ts
 */
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/** Domain resmi Sanata Group. */
const DOMAIN = "sanatagroup.id";

/** Password default baru untuk seluruh akun backoffice. */
const NEW_PASSWORD = "admin123";

async function main() {
  const users = await prisma.user.findMany({
    where: { email: { endsWith: `@${DOMAIN}` } },
  });

  if (users.length === 0) {
    console.log(`⚠ Tidak ada user dengan domain @${DOMAIN}.`);
    return;
  }

  const passwordHash = await bcrypt.hash(NEW_PASSWORD, 12);

  for (const user of users) {
    const same = await bcrypt.compare(NEW_PASSWORD, user.passwordHash).catch(() => false);
    if (same) {
      console.log(`  • ${user.email} — password sudah sesuai, dilewati`);
      continue;
    }
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    console.log(`  ✓ ${user.email} — password di-reset ke "${NEW_PASSWORD}"`);
  }

  console.log(`\n=== Hasil ===`);
  for (const user of await prisma.user.findMany({ where: { email: { endsWith: `@${DOMAIN}` } } })) {
    const ok = await bcrypt.compare(NEW_PASSWORD, user.passwordHash);
    console.log(`  ${user.email} (${user.role}) → ${ok ? "OK" : "GAGAL"}`);
  }
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
