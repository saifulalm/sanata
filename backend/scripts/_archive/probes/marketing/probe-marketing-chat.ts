import { prisma } from "../src/lib/prisma";

async function main() {
  const cols = await prisma.$queryRawUnsafe<{ column_name: string }[]>(
    "select column_name from information_schema.columns where table_name='MarketingContact'"
  );
  console.log("MarketingContact columns:", cols.map((c) => c.column_name).join(","));

  const tables = await prisma.$queryRawUnsafe<{ table_name: string }[]>(
    "select table_name from information_schema.tables where table_name like 'MarketingChat%'"
  );
  console.log("Chat tables:", JSON.stringify(tables.map((t) => t.table_name)));

  const contacts = await prisma.marketingContact.count();
  const threads = await prisma.marketingChatThread.count();
  console.log("contacts:", contacts, "threads:", threads);

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
