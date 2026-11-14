/**
 * Migrasi domain email lama `@sanata.id` → `@sanatagroup.id` + reset password default.
 *
 * LATAR BELAKANG:
 * Domain resmi Sanata adalah `sanatagroup.id` (lihat `nginx-centos.conf`).
 * Seed lama masih memakai `@sanata.id`, sehingga database produksi masih
 * menyimpan email akun dengan domain yang sudah tidak dipakai.
 *
 * Skrip ini idempoten — aman dijalankan berulang kali:
 * - Baris yang sudah ber-domain baru dilewati.
 * - Password hanya di-set ulang bila nilainya masih hash lama (deteksi bcrypt).
 *
 * Jalankan:
 *   cd backend && npx tsx prisma/migrate-domain.ts
 */

import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/** Domain lama → domain baru. */
const OLD_DOMAIN = "sanata.id";
const NEW_DOMAIN = "sanatagroup.id";

/** Password default baru (mengikuti permintaan: admin123). */
const DEFAULT_PASSWORDS: Record<string, string> = {
  "admin@sanatagroup.id": "admin123",
  "editor@sanatagroup.id": "admin123",
};

/** Mengganti domain lama pada sebuah string email/nilai. */
function swapDomain(value: string): string | null {
  if (!value.toLowerCase().includes(`@${OLD_DOMAIN}`)) return null;
  return value.replace(new RegExp(`@${OLD_DOMAIN}$`, "i"), `@${NEW_DOMAIN}`);
}

/**
 * Memeriksa apakah sebuah hash bcrypt cocok dengan password tertentu.
 * Bila `value` bukan hash bcrypt (mis. sudah berupa teks polos), hasilnya
 * dianggap tidak cocok supaya password lama tetap di-reset.
 */
async function isCurrentPassword(hash: string, plain: string): Promise<boolean> {
  if (!/^\$2[aby]\$/.test(hash)) return false;
  return bcrypt.compare(plain, hash).catch(() => false);
}

async function main() {
  console.log("=== Migrasi domain email & password default ===\n");

  /* ------------------------------------------------------------------
   * 1. User admin/editor — rename email + reset password
   * ---------------------------------------------------------------- */
  const users = await prisma.user.findMany({
    where: { OR: [{ email: { contains: OLD_DOMAIN } }, { email: { contains: NEW_DOMAIN } }] },
  });

  for (const user of users) {
    const nextEmail = swapDomain(user.email) ?? user.email;
    const defaultPassword = DEFAULT_PASSWORDS[nextEmail.toLowerCase()];

    const data: { email?: string; passwordHash?: string } = {};
    if (nextEmail !== user.email) data.email = nextEmail;

    if (defaultPassword) {
      // Jangan timpa password yang sudah diganti admin sendiri.
      const same = await isCurrentPassword(user.passwordHash, defaultPassword);
      if (!same) {
        data.passwordHash = await bcrypt.hash(defaultPassword, 12);
      }
    }

    if (Object.keys(data).length === 0) continue;

    await prisma.user.update({ where: { id: user.id }, data });
    console.log(
      `  ✓ User ${user.email} → ${nextEmail}` +
        (data.passwordHash ? " (password di-reset ke default)" : "")
    );
  }

  /* ------------------------------------------------------------------
   * 2. Client portal — rename email
   * ---------------------------------------------------------------- */
  const clients = await prisma.client.findMany({
    where: { email: { contains: OLD_DOMAIN } },
  });

  for (const client of clients) {
    const nextEmail = swapDomain(client.email);
    if (!nextEmail) continue;

    // Email harus tetap unik. Bila email baru sudah dipakai akun lain,
    // akun lama dilewati agar data tidak bentrok.
    const clash = await prisma.client.findUnique({ where: { email: nextEmail } });
    if (clash) {
      console.log(`  ⚠ Client ${client.email} dilewati — ${nextEmail} sudah dipakai`);
      continue;
    }

    await prisma.client.update({ where: { id: client.id }, data: { email: nextEmail } });
    console.log(`  ✓ Client ${client.email} → ${nextEmail}`);
  }

  /* ------------------------------------------------------------------
   * 3. BroadcastContact.email
   * ---------------------------------------------------------------- */
  const contacts = await prisma.broadcastContact.findMany({
    where: { email: { contains: OLD_DOMAIN } },
  });

  for (const contact of contacts) {
    const nextEmail = contact.email ? swapDomain(contact.email) : null;
    if (!nextEmail) continue;
    await prisma.broadcastContact.update({ where: { id: contact.id }, data: { email: nextEmail } });
    console.log(`  ✓ BroadcastContact ${contact.id} → ${nextEmail}`);
  }

  /* ------------------------------------------------------------------
   * 4. BroadcastChannelConnection.senderIdentity
   * ---------------------------------------------------------------- */
  const connections = await prisma.broadcastChannelConnection.findMany({
    where: { senderIdentity: { contains: OLD_DOMAIN } },
  });

  for (const connection of connections) {
    const nextIdentity = swapDomain(connection.senderIdentity ?? "");
    if (!nextIdentity) continue;
    await prisma.broadcastChannelConnection.update({
      where: { id: connection.id },
      data: { senderIdentity: nextIdentity },
    });
    console.log(`  ✓ BroadcastConnection ${connection.id} → ${nextIdentity}`);
  }

  /* ------------------------------------------------------------------
   * 5. SiteSetting — nilai ber-domain lama (SEO, kontak, sitemap)
   * ---------------------------------------------------------------- */
  const settings = await prisma.siteSetting.findMany({
    where: { value: { contains: OLD_DOMAIN } },
  });

  for (const setting of settings) {
    const nextValue = setting.value.replace(
      new RegExp(`@?${OLD_DOMAIN}`, "g"),
      setting.value.includes(`@${OLD_DOMAIN}`) ? `@${NEW_DOMAIN}` : NEW_DOMAIN
    );
    await prisma.siteSetting.update({ where: { key: setting.key }, data: { value: nextValue } });
    console.log(`  ✓ SiteSetting ${setting.key} → ${nextValue}`);
  }

  /* ------------------------------------------------------------------
   * 6. AuditLog — metadata JSON bisa memuat email lama
   * ---------------------------------------------------------------- */
  // Catatan: Prisma 5.22 belum mendukung filter JSON `path`. Karena itu
  // baris audit disaring lewat query SQL mentah, lalu meta-nya ditulis ulang
  // lewat Prisma biasa.
  const audits = await prisma.$queryRaw<
    Array<{ id: string; meta: Record<string, unknown> | null }>
  >`SELECT id, meta FROM "AuditLog" WHERE meta::text ILIKE ${`%@${OLD_DOMAIN}%`}`;

  let auditUpdated = 0;
  for (const audit of audits) {
    const meta = (audit.meta ?? {}) as Record<string, unknown>;
    const current = typeof meta.email === "string" ? meta.email : null;
    if (!current) continue;
    const next = swapDomain(current);
    if (!next) continue;
    await prisma.auditLog.update({
      where: { id: audit.id },
      data: { meta: { ...meta, email: next } },
    });
    auditUpdated += 1;
  }
  if (auditUpdated > 0) console.log(`  ✓ ${auditUpdated} AuditLog diperbarui`);

  /* ------------------------------------------------------------------
   * Ringkasan
   * ---------------------------------------------------------------- */
  const admin = await prisma.user.findUnique({
    where: { email: "admin@sanatagroup.id" },
    select: { email: true, role: true, isActive: true },
  });
  const editor = await prisma.user.findUnique({
    where: { email: "editor@sanatagroup.id" },
    select: { email: true, role: true, isActive: true },
  });

  console.log("\n=== Hasil ===");
  console.log("  Admin :", admin ?? "TIDAK ADA");
  console.log("  Editor:", editor ?? "TIDAK ADA");
  console.log("  Login admin : admin@sanatagroup.id / admin123");
  console.log("  Login editor: editor@sanatagroup.id / admin123");
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
