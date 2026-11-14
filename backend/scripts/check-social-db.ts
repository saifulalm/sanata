import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const p = new PrismaClient();

async function main() {
  const tables = await p.$queryRawUnsafe<{ table_name: string }[]>(
    "select table_name from information_schema.tables where table_name in ('SocialAccount','SocialPost','SocialTopic','AdminNotification') order by table_name"
  );
  console.log("TABLES:", tables.map((t) => t.table_name).join(", "));
  console.log("accounts:", await p.socialAccount.count());
  console.log("posts:", await p.socialPost.count());
  console.log("topics:", await p.socialTopic.count());
  console.log("notifications:", await p.adminNotification.count());
}

main()
  .catch((e) => {
    console.error("ERR", e.message);
    process.exit(1);
  })
  .finally(() => p.$disconnect());
