/**
 * Probe sumber riset topik — untuk memastikan tiap sumber benar-benar
 * mengembalikan hasil (bukan sekadar "0").
 *
 * Dijalankan manual:
 *   npx tsx scripts/probe-topic-sources.ts "keyword"
 */

import * as topicService from "@/services/socialTopic.service";

async function main() {
  const keyword = process.argv[2] ?? "konstruksi";
  console.log(`=== Probe sumber topik untuk keyword: "${keyword}" ===\n`);

  const probes: Array<[string, () => Promise<topicService.TopicItem[]>]> = [
    ["GOOGLE_NEWS", () => topicService.fetchGoogleNewsTopics(keyword, 5)],
    ["THREADS", () => topicService.fetchThreadsTopics(keyword, 5)],
    ["INSTAGRAM", () => topicService.fetchInstagramTopics(keyword, 5)],
  ];

  for (const [name, fn] of probes) {
    const started = Date.now();
    try {
      const items = await fn();
      const ms = Date.now() - started;
      console.log(`--- ${name}: ${items.length} item (${ms}ms)`);
      for (const item of items.slice(0, 3)) {
        console.log(`   * ${item.title?.slice(0, 80)}`);
        console.log(`     ${item.url}`);
      }
    } catch (error) {
      const ms = Date.now() - started;
      const message = error instanceof Error ? error.message : String(error);
      console.log(`--- ${name}: GAGAL (${ms}ms) -> ${message}`);
      if (error instanceof Error && error.stack) {
        console.log(error.stack.split("\n").slice(0, 4).join("\n"));
      }
    }
    console.log("");
  }

  process.exit(0);
}

main().catch((error) => {
  console.error("Probe gagal total:", error);
  process.exit(1);
});
