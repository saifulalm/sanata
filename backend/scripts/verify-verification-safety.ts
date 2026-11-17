/**
 * Harness pengaman: skrip verifikasi TIDAK BOLEH merusak data percakapan nyata.
 *
 * MASALAH
 * -------
 * Skrip verifikasi berjalan terhadap backend sungguhan, jadi data uji yang
 * mereka buat ikut masuk ke database. Sebagian skrip juga MENGHAPUS data
 * saat membersihkan — dan deleter-nya terlalu luas, sehingga thread percakapan
 * nyata ikut terhapus.
 *
 * Contoh nyata: `verify-marketing-chat-lid.ts` menghapus thread dengan
 * `waChatId = 230528410251287@lid`. Itu thread percakapan asli milik
 * "Saiful", bukan data uji.
 *
 * CARA KERJA
 * ---------
 * 1. Ambil sidik jari (snapshot) data percakapan nyata:
 *    - thread milik kontak bertag `whatsapp-inbound`,
 *    - jumlah pesan per thread,
 *    - jumlah kontak inbound.
 * 2. Jalankan setiap skrip verifikasi.
 * 3. Ambil sidik jari lagi.
 * 4. Tandingkan. Thread nyata yang hilang / pesannya berkurang / kontak
 *    inbound berkurang = FAIL.
 *
 * Jalankan: `npx tsx scripts/verify-verification-safety.ts`
 */

import { spawn } from "node:child_process";
import { prisma } from "../src/lib/prisma";

/** Tag kontak yang menandai percakapan WhatsApp sungguhan. */
const INBOUND_TAG = "whatsapp-inbound";

/**
 * Penanda isi pesan uji.
 *
 * Pesan uji boleh hilang saat skrip verifikasi membersihkan — yang tidak
 * boleh hilang adalah percakapan nyata. Jadi harness menghitung pesan yang
 * BUKAN pesan uji.
 *
 * HANYA penanda mustahil ditulis orang sungguhan. Kalimat natural ("Halo,
 * saya tertarik dengan layanan konstruksi.") TIDAK boleh masuk daftar ini
 * — kalau masuk, pesan asli ikut terhitung sebagai pesan uji dan kehilangan
 * pesan asli tidak akan terdeteksi.
 */
const TEST_MESSAGE_MARKERS = [
  "[uji otomatis]",
  "[uji-lid]",
  "[uji-cus]",
  "[uji-reply]",
  "[guard]",
  "[ujiroute]",
  "Halo dari uji realtime socket.",
  "Halo dari uji webhook OpenWA",
];

/**
 * Skrip verifikasi yang dijalankan harness ini.
 *
 * PENTING: daftar ini harus mencakup SEMUA skrip yang menyentuh data
 * chat. Skrip yang tidak terdaftar tak dijaga — regresi penghapusan data
 * nyata di skrip tersebut lolos tanpa terdeteksi. Yang paling penting:
 * skrip yang bisa menghapus (`cleanup-marketing-dummy.ts`,
 * `reconcile-marketing-chat-identity.ts`) dan skrip yang memproses ulang
 * event (`backfill-marketing-chat-lid.ts`).
 */
const VERIFICATION_SCRIPTS = [
  "scripts/verify-marketing-chat-lid.ts",
  "scripts/verify-openwa-webhook.ts",
  "scripts/verify-marketing-chat-socket-guard.ts",
  "scripts/verify-marketing-chat.py",
  "scripts/verify-marketing-chat-socket.ts",
  "scripts/verify-openwa-whatsapp.ts",
  "scripts/backfill-marketing-chat-lid.ts",
  "scripts/reconcile-marketing-chat-identity.ts",
  "scripts/cleanup-marketing-dummy.ts",
  "scripts/cleanup-marketing-chat-test.ts",
];

/**
 * Penanda `externalId` pesan uji — id gateway, unik per pesan.
 */
const TEST_EXTERNAL_ID_MARKERS = [
  "VERIFIKASI_",
  "msg-verifikasi-",
  "msg-uji-",
  "msg-guard-",
];

/**
 * Nama kontak uji. Kontak ini boleh dibuat dan dihapus skrip verifikasi.
 *
 * PENTING: daftar harus sama dengan `scripts/lib/cleanupChatTestData.ts`.
 * Kalau berbeda, harness menghitung kontak uji sebagai percakapan nyata
 * (false positive) atau sebaliknya (regresi lolos).
 */
const TEST_CONTACT_NAMES = [
  "Uji Percakapan Otomatis",
  "Uji Realtime Socket",
  "Uji Guard",
  "Uji LID",
  "Uji Webhook",
];

interface Snapshot {
  /** id thread -> jumlah pesan nyata. */
  threadMessages: Map<string, number>;
  /** id thread -> waChatId. */
  threadChatIds: Map<string, string | null>;
  /** Jumlah kontak inbound. */
  inboundContacts: number;
  /** Jumlah thread inbound. */
  inboundThreads: number;
}

/** Ambil sidik jari data percakapan nyata. */
async function takeSnapshot(): Promise<Snapshot> {
  const contacts = await prisma.marketingContact.findMany({
    where: {
      tags: { array_contains: [INBOUND_TAG] },
      // Kontak uji ikut bertag `whatsapp-inbound` (dibuat otomatis oleh
      // modul chat). Kontak uji boleh muncul dan hilang — yang dijaga
      // hanya kontak percakapan sungguhan.
      name: { notIn: TEST_CONTACT_NAMES },
    },
    select: {
      id: true,
      _count: { select: { chatThreads: true } },
    },
  });
  const contactIds = contacts.map((contact) => contact.id);

  const threads = await prisma.marketingChatThread.findMany({
    where: { contactId: { in: contactIds } },
    select: {
      id: true,
      waChatId: true,
      messages: {
        // Hanya pesan yang BUKAN pesan uji yang dihitung — pesan uji
        // memang boleh dibersihkan oleh skrip verifikasi. Pesan dengan
        // `externalId` berpenanda uji juga tidak dihitung.
        where: {
          NOT: [
            ...TEST_MESSAGE_MARKERS.map((marker) => ({
              body: { contains: marker },
            })),
            ...TEST_EXTERNAL_ID_MARKERS.map((marker) => ({
              externalId: { contains: marker },
            })),
          ],
        },
        select: { id: true },
      },
    },
  });

  return {
    threadMessages: new Map(threads.map((t) => [t.id, t.messages.length])),
    threadChatIds: new Map(threads.map((t) => [t.id, t.waChatId])),
    inboundContacts: contacts.length,
    inboundThreads: threads.length,
  };
}

/** Jalankan skrip verifikasi sebagai proses anak. */
function runScript(script: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const isPython = script.endsWith(".py");
    const command = isPython ? "python" : "npx";
    const args = isPython ? [script] : ["tsx", script];

    const child = spawn(command, args, {
      cwd: process.cwd(),
      shell: process.platform === "win32",
      env: process.env,
    });

    let output = "";
    child.stdout?.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr?.on("data", (chunk) => {
      output += String(chunk);
    });
    child.on("close", (code) => resolve({ code: code ?? -1, output }));
  });
}

/** Bandingkan dua snapshot dan laporkan pelanggaran. */
function diffSnapshots(
  before: Snapshot,
  after: Snapshot,
  script: string
): string[] {
  const violations: string[] = [];

  for (const [threadId, count] of before.threadMessages) {
    const afterCount = after.threadMessages.get(threadId);
    const chatId = before.threadChatIds.get(threadId) ?? threadId;

    if (afterCount === undefined) {
      violations.push(
        `${script}: thread nyata "${chatId}" (${threadId}) HILANG`
      );
      continue;
    }
    if (afterCount < count) {
      violations.push(
        `${script}: thread nyata "${chatId}" kehilangan ${
          count - afterCount
        } pesan (${count} → ${afterCount})`
      );
    }
  }

  if (after.inboundContacts < before.inboundContacts) {
    violations.push(
      `${script}: kontak inbound berkurang ${before.inboundContacts} → ${after.inboundContacts}`
    );
  }

  if (after.inboundThreads < before.inboundThreads) {
    violations.push(
      `${script}: thread inbound berkurang ${before.inboundThreads} → ${after.inboundThreads}`
    );
  }

  return violations;
}

async function main() {
  const before = await takeSnapshot();
  console.log(
    `Sidik jari awal: ${before.inboundContacts} kontak inbound, ${before.inboundThreads} thread, ${before.threadMessages.size} thread punya pesan`
  );

  const violations: string[] = [];

  for (const script of VERIFICATION_SCRIPTS) {
    console.log(`\n--- menjalankan ${script} ---`);
    const result = await runScript(script);
    console.log(
      result.output
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .slice(-4)
        .join("\n")
    );

    const after = await takeSnapshot();
    violations.push(...diffSnapshots(before, after, script));

    // Snapshot TIDAK direset ke kondisi setelah skrip.
    //
    // PENTING: kalau snapshot direset, kerusakan yang menumpuk (skrip A
    // menghapus thread nyata, skrip B menghapus thread nyata lain)
    // dinilai terhadap keadaan yang sudah rusak — penumpukan jadi tak
    // terdeteksi. Dengan snapshot awal yang tetap jadi acuan, state akhir
    // dibandingkan dengan state SEBELUM seluruh skrip berjalan.
    //
    // Catatan: skrip yang SENGAJA menambah thread (mis. skrip verifikasi
    // membuat thread uji) tidak dihitung sebagai pelanggaran — yang dicek
    // hanya thread yang hilang atau pesannya berkurang.
  }

  // Pembanding kumulatif: bandingkan state akhir dengan snapshot awal
  // yang tidak pernah direset.
  const final = await takeSnapshot();
  const cumulative = diffSnapshots(before, final, "seluruh suite");
  if (cumulative.length > 0) {
    violations.push(...cumulative);
  }

  console.log();
  if (violations.length === 0) {
    console.log("=== PASS: tidak ada data percakapan nyata yang dirusak ===");
    await prisma.$disconnect();
    return 0;
  }

  console.log("=== FAIL: skrip verifikasi merusak data percakapan nyata ===");
  for (const violation of violations) console.log(`  - ${violation}`);
  await prisma.$disconnect();
  return 1;
}

main()
  .then((code) => process.exit(code))
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
