/**
 * Utilitas pengelolaan daftar pesan pada panel percakapan marketing.
 *
 * Pemisahan ini penting: panel menulis ke state `messages` dari tiga
 * sumber berbeda (fetch riwayat, event realtime Socket.IO, dan respons
 * REST kirim pesan). Kalau salah satu tidak dijaga, satu pesan bisa
 * muncul dua kali — dan karena React memakai `message.id` sebagai `key`,
 * dua entri dengan id sama memicu error "Encountered two children with
 * the same key".
 */

import type { MarketingChatMessage } from "@/lib/marketingChatResources";

/**
 * Penghitung id pesan optimistis.
 *
 * `Date.now()` hanya punya presisi milidetik, jadi dua pesan yang dikirim
 * pada milidetik yang sama bisa memakai id lokal yang sama. Penanda
 * monotonik memastikan id lokal selalu unik.
 */
let optimisticMessageCounter = 0;

/**
 * Buat id unik untuk pesan optimistis (pesan yang ditampilkan sebelum
 * server mengonfirmasi).
 */
export function createOptimisticMessageId(): string {
  optimisticMessageCounter += 1;
  return `local-${Date.now()}-${optimisticMessageCounter}`;
}

/**
 * Buang entri duplikat dari daftar pesan.
 *
 * Pengaman terakhir sebelum daftar dirender: apa pun sumbernya, daftar
 * yang dirender harus punya `id` unik supaya `key` React valid.
 *
 * Entri pertama yang muncul dipertahankan — urutan pesan sudah benar
 * dari server, jadi tidak perlu diurutkan ulang di sini.
 */
export function dedupeMessages(
  messages: MarketingChatMessage[]
): MarketingChatMessage[] {
  const seen = new Set<string>();
  const result: MarketingChatMessage[] = [];

  for (const message of messages) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    result.push(message);
  }

  return result;
}

/**
 * Ganti pesan optimistis dengan pesan asli dari server.
 *
 * Memperhatikan BALAPAN dua jalur yang sama-sama menulis pesan yang sama:
 * respons REST (`sendMessage`) dan event realtime Socket.IO.
 *
 * Dua kemungkinan urutan:
 *
 * 1. **Respons REST tiba lebih dulu.** Pesan optimistis (`local-*`) diganti
 *    menjadi `id` database. Event realtime yang menyusul melihat `id` yang
 *    sudah ada dan dilewati oleh guard duplikat.
 *
 * 2. **Event realtime tiba lebih dulu.** Pesan dengan `id` database sudah
 *    ada di daftar. guard duplikat saat itu tidak menahan (id pesan
 *    optimistis masih `local-*`). Setelah respons REST tiba, id pesan
 *    optimistis diganti menjadi `id` database yang **sama persis** —
 *    tanpa penanganan di sini, daftar berisi dua entri dengan `key` sama
 *    dan React melaporkannya sebagai error.
 *
 * Karena itu entri yang sudah membawa `id` server dihapus DULU, baru
 * pesan optimistis diganti. Hasilnya selalu satu entri per pesan, dengan
 * urutan posisi pesan optimistis (yaitu posisi kronologis yang benar).
 *
 * @param prev Daftar pesan sebelum respons REST diterima.
 * @param optimisticId Id lokal pesan optimistis yang dikirim.
 * @param serverId Id pesan asli di database.
 */
export function replaceOptimisticMessage(
  prev: MarketingChatMessage[],
  optimisticId: string,
  serverId: string,
  patch: Partial<MarketingChatMessage> = {}
): MarketingChatMessage[] {
  const hasOptimistic = prev.some((message) => message.id === optimisticId);

  // Entri optimistis sudah tidak ada — misalnya daftar sempat di-refresh
  // setelah pesan optimistis dikirim. Jangan hapus apa pun; cukup buang
  // salinan kembar supaya `key` tetap unik.
  if (!hasOptimistic) {
    return dedupeMessages(prev);
  }

  // Buang salinan yang sudah membawa id server (kasus event realtime
  // mendahului respons REST).
  const withoutServerCopy = prev.filter((message) => message.id !== serverId);

  return dedupeMessages(
    withoutServerCopy.map((message) =>
      message.id === optimisticId
        ? {
            ...message,
            ...patch,
            id: serverId,
          }
        : message
    )
  );
}

/**
 * Periksa apakah sebuah pesan sudah ada di daftar.
 *
 * Pencocokan memakai dua kunci:
 * - `id` — untuk pesan yang sudah punya id database (hasil fetch / event).
 * - `(createdAt, direction, body)` — untuk pesan tanpa id (event realtime
 *   yang belum membawa `messageId`, atau pesan optimistis).
 */
export function hasMessage(
  messages: MarketingChatMessage[],
  candidate: {
    id?: string;
    createdAt: string;
    direction: string;
    body: string;
  }
): boolean {
  return messages.some(
    (message) =>
      (candidate.id !== undefined && message.id === candidate.id) ||
      (message.createdAt === candidate.createdAt &&
        message.direction === candidate.direction &&
        message.body === candidate.body)
  );
}
