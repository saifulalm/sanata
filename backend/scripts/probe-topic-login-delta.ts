/**
 * Probe Mendalam — apa yang berubah kalau scraping pakai sesi login?
 *
 * Menguji 4 jalur untuk platform yang sama, lalu membandingkan hasilnya:
 *
 *  A. HASHTAG PUBLIK    — halaman tag, tanpa login
 *  C. META GRAPHQL      — endpoint pencarian internal, butuh cookie sesi
 *  D. DENGAN LOGIN      — Meta GraphQL + cookie sesi nyata
 *
 * Jalur D butuh sesi login yang valid. Skrip ini mencari sesi yang bisa
 * dipakai dari database (SocialAccount / SocialAutomationAccount) dan
 * melaporkannya kalau tidak ada.
 *
 * Jalankan:
 *   cd backend && npx tsx scripts/probe-topic-login-delta.ts "biaya bangun rumah"
 */

import { prisma } from "@/lib/prisma";
import { decryptJson } from "@/lib/secretCrypto";
import { scrapeTrends } from "@/services/socialRadar/NetworkInterceptScraper";
import {
  fetchInstagramTopics,
  fetchThreadsTopics,
} from "@/services/socialTopic.service";

/** Bentuk cookie yang bisa dipakai scraper Meta. */
interface MetaSession {
  cookie: string;
  fbDtsg?: string | null;
  lsd?: string | null;
  igAppId?: string | null;
  userAgent?: string | null;
  source: string;
}

/** Membaca satu token dari header cookie. */
function readToken(cookie: string, name: string): string | null {
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`, "i"));
  return match ? match[1] : null;
}

/** Mencari cookie sesi Meta yang tersimpan di database. */
async function findUsableSession(): Promise<MetaSession | null> {
  const accounts = await prisma.socialAccount.findMany({
    where: { platform: { in: ["INSTAGRAM", "THREADS", "FACEBOOK"] } },
    select: {
      platform: true,
      username: true,
      sessionState: true,
      sessionStatus: true,
    },
  });

  for (const account of accounts) {
    if (!account.sessionState) continue;
    const state = decryptJson<{
      cookie?: string;
      csrfToken?: string | null;
      userAgent?: string | null;
    }>(account.sessionState);
    if (!state?.cookie) continue;

    return {
      cookie: state.cookie,
      fbDtsg: readToken(state.cookie, "fb_dtsg"),
      lsd: readToken(state.cookie, "lsd"),
      igAppId: readToken(state.cookie, "ig_app_id"),
      userAgent: state.userAgent ?? null,
      source: `SocialAccount ${account.platform} @${account.username} (${account.sessionStatus})`,
    };
  }

  const automations = await prisma.socialAutomationAccount.findMany({
    select: {
      platform: true,
      label: true,
      credentialsEncrypted: true,
      status: true,
    },
  });

  for (const auto of automations) {
    if (!auto.credentialsEncrypted) continue;
    const creds = decryptJson<{
      cookie?: string;
      fbDtsg?: string | null;
      lsd?: string | null;
      igAppId?: string | null;
      userAgent?: string | null;
    }>(auto.credentialsEncrypted);
    if (!creds?.cookie) continue;

    return {
      cookie: creds.cookie,
      fbDtsg: creds.fbDtsg ?? readToken(creds.cookie, "fb_dtsg"),
      lsd: creds.lsd ?? readToken(creds.cookie, "lsd"),
      igAppId: creds.igAppId ?? readToken(creds.cookie, "ig_app_id"),
      userAgent: creds.userAgent ?? null,
      source: `SocialAutomationAccount ${auto.platform} "${auto.label}" (${auto.status})`,
    };
  }

  return null;
}

/** Merangkum hasil satu probe. */
function ringkas(
  label: string,
  items: Array<{ url: string; title?: string | null }>,
  ms: number
) {
  const urls = new Set(items.map((i) => i.url));
  const titles = new Set(
    items.map((i) => (i.title ?? "").trim()).filter((t) => t.length > 0)
  );
  console.log(
    `  ${label.padEnd(20)} item=${String(items.length).padStart(3)}  unik=${String(
      urls.size
    ).padStart(3)}  judul-unik=${String(titles.size).padStart(3)}  ${ms}ms`
  );
  for (const item of items.slice(0, 2)) {
    console.log(`      · ${(item.title ?? "(tanpa judul)").slice(0, 80)}`);
    console.log(`        ${item.url}`);
  }
}

async function main() {
  const keyword = process.argv[2] ?? "biaya bangun rumah";

  console.log(`\n=== PROBE DELTA LOGIN: "${keyword}" ===`);
  console.log("(bandingkan jumlah & keunikan hasil)\n");

  console.log("A. HASHTAG PUBLIK (tanpa login)");
  for (const [name, fn] of [
    ["INSTAGRAM", () => fetchInstagramTopics(keyword, 15)],
    ["THREADS", () => fetchThreadsTopics(keyword, 15)],
  ] as const) {
    const started = Date.now();
    try {
      const items = await fn();
      ringkas(name, items, Date.now() - started);
    } catch (error) {
      console.log(
        `  ${name.padEnd(20)} GAGAL -> ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  const session = await findUsableSession();
  console.log("\nSESI LOGIN:");
  if (session) {
    console.log(`  ditemukan via ${session.source}`);
    console.log(
      `  cookie=${session.cookie.length} char  fb_dtsg=${
        session.fbDtsg ? "ada" : "-"
      }  lsd=${session.lsd ? "ada" : "-"}  ig_app_id=${
        session.igAppId ? "ada" : "-"
      }`
    );
  } else {
    console.log(
      "  TIDAK ADA sesi login tersimpan (SocialAccount.sessionState & SocialAutomationAccount kosong)."
    );
  }

  console.log("\nC. META GRAPHQL TANPA SESI (kontrol)");
  for (const platform of ["INSTAGRAM", "THREADS", "FACEBOOK"] as const) {
    const started = Date.now();
    try {
      const trends = await scrapeTrends({
        keyword,
        platform,
        limit: 15,
        credentials: null,
      });
      ringkas(
        platform,
        trends.map((t) => ({ url: t.postUrl, title: t.contentText })),
        Date.now() - started
      );
    } catch (error) {
      console.log(
        `  ${platform.padEnd(20)} GAGAL -> ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  console.log("\nD. META GRAPHQL DENGAN SESI LOGIN");
  if (!session) {
    console.log(
      "  Dilewati — tidak ada cookie sesi. Jalur login akan mengembalikan 0 hasil / login wall."
    );
  } else {
    for (const platform of ["INSTAGRAM", "THREADS", "FACEBOOK"] as const) {
      const started = Date.now();
      try {
        const trends = await scrapeTrends({
          keyword,
          platform,
          limit: 15,
          credentials: session,
        });
        ringkas(
          platform,
          trends.map((t) => ({ url: t.postUrl, title: t.contentText })),
          Date.now() - started
        );
      } catch (error) {
        console.log(
          `  ${platform.padEnd(20)} GAGAL -> ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  await prisma.$disconnect();
  process.exit(0);
}

main().catch((error) => {
  console.error("Probe gagal total:", error);
  process.exit(1);
});
