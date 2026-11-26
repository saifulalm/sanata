/**
 * Aturan penggabungan data untuk bridging riset → prospek.
 *
 * Semua fungsi di berkas ini **murni** (tanpa I/O): ia hanya menghitung
 * nilai akhir dari data lama + data baru. Dengan begitu aturan "tulis
 * non-destruktif" bisa diuji tanpa database.
 *
 * Prinsipnya satu: data yang sudah ada milik manusia (catatan admin, tag
 * segmentasi, penilaian skor) **tak boleh hilang** karena hasil scraping
 * datang menimpa. Data baru hanya boleh menambah.
 */

/**
 * Membangun nama kontak untuk prospek hasil riset.
 *
 * Awalan "Riset:" dipakai supaya jelas baris ini bukan nama orang sungguhan
 * — `author` bisa berupa label publisher. Tanda "@"/"#" dibuang.
 */
export function buildContactName(author: string): string {
  const bersih = author.trim().replace(/^[@#]+/, "").trim();
  return `Riset: ${bersih}`;
}

/**
 * Menggabungkan tag lama dan tag baru.
 *
 * Tag lama (segmentasi yang sudah(admin) tentukan) tak boleh hilang, dan
 * tag yang sama tak boleh terduplikasi.
 */
export function mergeContactTags(
  existing: string[] | null | undefined,
  incoming: string[]
): string[] {
  const gabungan = new Set<string>();
  for (const tag of existing ?? []) {
    if (tag) gabungan.add(tag);
  }
  for (const tag of incoming) {
    if (tag) gabungan.add(tag);
  }
  return [...gabungan];
}

/**
 * Memilih skor lead yang lebih tinggi.
 *
 * Skor yang lebih rendah tak pernah menggantikan skor lebih tinggi —
 * penilaian admin tak boleh turun karena scraping.
 */
export function mergeLeadScore(existing: number, incoming: number): number {
  return Math.max(existing, incoming);
}

/**
 * Menambahkan catatan baru di bawah catatan lama.
 *
 * Baris baru ditaruh di BAWAH supaya catatan lama (yang diurutkan admin
 * dari atas) tetap jadi bacaan utama.
 *
 * Baris yang isinya **sudah ada** tak diulang. Promotion bisa dijalankan
 * berulang (admin menekan tombol dua kali, atau kata kunci yang sama
 * diriset lagi) — tanpa dedup, catatan kontak menumpuk baris identik
 * sampai admin tak tahu mana yang relevan.
 *
 * Catatan lama milik admin tetap utuh: hanya baris yang persis sama
 * yang dilewati, bukan baris yang berbedabunyi.
 */
export function mergeContactNotes(
  existing: string | null | undefined,
  incoming: string
): string {
  const tambahan = incoming.trim();
  if (!tambahan) return existing ?? "";
  if (!existing || !existing.trim()) return tambahan;

  const barisLama = existing.split("\n");
  if (barisLama.some((baris) => baris.trim() === tambahan)) return existing;

  return `${existing}\n${tambahan}`;
}

/** Menambahkan catatan baru di bawah catatan lama pada lead. */
export function mergeLeadNotes(
  existing: string | null | undefined,
  incoming: string
): string {
  return mergeContactNotes(existing, incoming);
}

/**
 * Mengecek apakah dua nomor telepon menunjuk orang yang sama.
 *
 * Pencocokan memakai **10 digit terakhir**, bukan kecocokan persis.
 * Alasannya: nomor yang sama bisa tersimpan dalam format berbeda —
 * `"0812…"` (dipakai `cleanPhone` → `"628…"`), `"62812…"` (dipakai
 * `normalizeIndonesianPhone`), atau `"812…"` (tanpa prefiks). Pencocokan
 * persis akan gagal dan membuat kontak kembar untuk orang yang sama.
 *
 * Pola ini mengikuti `findContactByPhone` di `marketingChat.service.ts`.
 */
export function phoneSuffixMatches(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const digitA = (a ?? "").replace(/\D/g, "");
  const digitB = (b ?? "").replace(/\D/g, "");
  if (digitA.length < 8 || digitB.length < 8) return false;

  const suffixA = digitA.slice(-10);
  const suffixB = digitB.slice(-10);
  return suffixA === suffixB;
}
