/**
 * Script untuk apply migration Conversation System
 * Jalankan: node prisma/apply-conversation-migration.js
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  console.log('Applying Conversation System migration...');

  // Check if tables exist
  const tablesExist = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables 
    WHERE schemaname = 'public' AND tablename IN ('Conversation', 'Message')
  `;

  if (Array.isArray(tablesExist) && tablesExist.length >= 2) {
    console.log('Tables Conversation and Message already exist, skipping.');
    await prisma.$disconnect();
    return;
  }

  // Create Conversation table
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Conversation" (
      "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text PRIMARY KEY,
      "rabId" TEXT NOT NULL UNIQUE,
      "title" TEXT NOT NULL DEFAULT '',
      "status" TEXT NOT NULL DEFAULT 'ACTIVE',
      "unreadClientCount" INTEGER NOT NULL DEFAULT 0,
      "unreadPMCount" INTEGER NOT NULL DEFAULT 0,
      "pmUserId" TEXT,
      "pmUserName" TEXT,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  console.log('Created Conversation table');

  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Conversation_rabId_idx" ON "Conversation"("rabId")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Conversation_status_idx" ON "Conversation"("status")`);

  // Create Message table
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "Message" (
      "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text PRIMARY KEY,
      "convId" TEXT NOT NULL,
      "senderId" TEXT NOT NULL,
      "senderType" TEXT NOT NULL,
      "senderName" TEXT NOT NULL,
      "senderAvatar" TEXT,
      "content" TEXT NOT NULL,
      "messageType" TEXT NOT NULL DEFAULT 'TEXT',
      "attachments" JSONB,
      "isReadClient" BOOLEAN NOT NULL DEFAULT false,
      "isReadPM" BOOLEAN NOT NULL DEFAULT false,
      "readAtClient" TIMESTAMPTZ,
      "readAtPM" TIMESTAMPTZ,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "replyToId" TEXT,
      "isDeleted" BOOLEAN NOT NULL DEFAULT false,
      "deletedAt" TIMESTAMPTZ,
      CONSTRAINT "Message_convId_fkey" FOREIGN KEY ("convId") 
        REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT "Message_replyToId_fkey" FOREIGN KEY ("replyToId") 
        REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE
    )
  `);
  console.log('Created Message table');

  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Message_convId_createdAt_idx" ON "Message"("convId", "createdAt" DESC)`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Message_senderId_idx" ON "Message"("senderId")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Message_convId_senderType_idx" ON "Message"("convId", "senderType")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "Message_replyToId_idx" ON "Message"("replyToId")`);

  // Create conversation for existing RABs
  const existingConvs = await prisma.$queryRaw`
    SELECT "rabId" FROM "Conversation"
  `;
  const existingRabIds = new Set(existingConvs.map(c => c.rabId));

  const rabs = await prisma.$queryRaw`
    SELECT "id", "title" FROM "Rab"
  `;

  let created = 0;
  for (const rab of rabs) {
    if (!existingRabIds.has(rab.id)) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "Conversation" ("id", "rabId", "title", "createdAt", "updatedAt") 
         VALUES (gen_random_uuid()::text, $1, $2, NOW(), NOW())`,
        rab.id, rab.title || ''
      );
      created++;
    }
  }
  console.log(`Created ${created} conversation(s) for existing RABs`);

  console.log('Migration completed successfully!');
}

main()
  .catch(e => {
    console.error('Migration failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
