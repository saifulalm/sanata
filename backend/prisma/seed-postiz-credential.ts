/**
 * Simpan API key Postiz ke tabel `ApiCredential` (terenkripsi AES-256-GCM).
 *
 * Provider dipakai `OTHER` karena enum `ApiCredentialProvider` belum punya
 * nilai `POSTIZ` — menambah enum berarti perlu migrasi Prisma, sedangkan
 * instance ini belum punya kanal terhubung sehingga belum bisa dipakai.
 * Setelah migrasi enum `POSTIZ` tersedia, skrip ini bisa dijalankan ulang
 * dengan `provider: "POSTIZ"`.
 *
 * Jalankan: cd backend && npx tsx prisma/seed-postiz-credential.ts
 */
import { ApiCredentialProvider } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { encryptSecret } from "../src/lib/secretCrypto";

const LABEL = "Postiz (self-hosted)";
const BASE_URL = "https://postiz.saiful-dev.my.id/api/public/v1";
/** API key instance Postiz — disimpan terenkripsi, tidak pernah ditampilkan penuh. */
const API_KEY = process.env.POSTIZ_API_KEY ?? "";

async function main() {
  if (!API_KEY) {
    console.error("POSTIZ_API_KEY belum diisi. Jalankan dengan: POSTIZ_API_KEY=<key> npx tsx prisma/seed-postiz-credential.ts");
    process.exitCode = 1;
    return;
  }

  const existing = await prisma.apiCredential.findFirst({ where: { label: LABEL } });

  const data = {
    provider: ApiCredentialProvider.OTHER,
    label: LABEL,
    secret: encryptSecret(API_KEY)!,
    baseUrl: BASE_URL,
    model: null,
    notes: "API key instance Postiz self-hosted untuk integrasi content publish (docs/POSTIZ-INTEGRATION.md).",
    isEnabled: true,
  };

  if (existing) {
    await prisma.apiCredential.update({ where: { id: existing.id }, data });
    console.log(`  ✓ Diperbarui: ${LABEL}`);
  } else {
    await prisma.apiCredential.create({ data });
    console.log(`  ✓ Dibuat: ${LABEL}`);
  }

  const row = await prisma.apiCredential.findFirst({ where: { label: LABEL } });
  console.log(`  baseUrl = ${row?.baseUrl}`);
  console.log(`  secret  = terenkripsi (${row?.secret?.slice(0, 12)}…)`);
}

main()
  .catch((error) => {
    console.error("GAGAL:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
