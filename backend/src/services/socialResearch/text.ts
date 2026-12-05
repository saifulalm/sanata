/**
 * Helper teks untuk modul riset.
 *
 * Fokus utama: aman disimpan di PostgreSQL.
 *
 * LATAR BELAKANG — bug nyata (2026-12-01):
 * Teks dari media sosial penuh emoji. Emoji seperti \u{1F600} memakai dua
 * code unit UTF-16 (high surrogate + low surrogate). `String.prototype.slice`
 * memotong PER CODE UNIT, jadi `text.slice(0, 200)` bisa memotong tepat di
 * tengah pasangan emoji — tersisa satu surrogate menggantung.
 *
 * PostgreSQL menolak nilai seperti itu saat INSERT dengan:
 *
 * ```
 * unexpected end of hex escape at line 1 column 943
 * ```
 *
 * Akibatnya satu topik bermasalah menggagalkan seluruh permintaan
 * ("Internal server error") dan puluhan topik lain ikut hilang.
 *
 * Solusinya dua lapis:
 * 1. `potongTeks` memotong per CODE POINT (pakai `Array.from`), sehingga
 *    pasangan emoji selalu utuh.
 * 2. `sanitizeTeks` membersihkan lone surrogate yang mungkin sudah ada di
 *    data sumber SEBELUM dipotong.
 */

/**
 * Memotong teks per code point dengan elipsis.
 *
 * Berbeda dari `slice`, pasangan surrogate (emoji) tidak pernah terpotong.
 */
export function potongTeks(value: string, max: number): string {
  if (!value) return "";
  const chars = Array.from(value);
  if (chars.length <= max) return value;
  return `${chars.slice(0, max - 1).join("")}…`;
}

/**
 * Mendeteksi apakah string memuat lone surrogate (surrogate menggantung).
 */
export function punyaLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
      continue;
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
      const prev = value.charCodeAt(i - 1);
      if (!(prev >= 0xd800 && prev <= 0xdbff)) return true;
    }
  }

  return false;
}

/**
 * Membersihkan string agar aman disimpan di PostgreSQL.
 *
 * Lone surrogate diganti U+FFFD (tanda pengganti). Data asli tetap utuh;
 * hanya byte yang tidak valid yang dibuang.
 */
export function sanitizeTeks(value: string): string {
  if (!value || !punyaLoneSurrogate(value)) return value;

  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);

    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i] + value[i + 1];
        i += 1;
        continue;
      }
      result += "\uFFFD";
      continue;
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
      const prev = value.charCodeAt(i - 1);
      if (prev >= 0xd800 && prev <= 0xdbff) continue;
      result += "\uFFFD";
      continue;
    }

    result += value[i];
  }

  return result;
}

/**
 * Membersihkan DAN memotong teks dalam satu langkah.
 *
 * Ini yang dipakai fetcher — tidak boleh ada jalur yang hanya `slice()`.
 */
export function bersihkanDanPotong(value: string | null, max: number): string | null {
  if (value === null || value === undefined) return null;
  return potongTeks(sanitizeTeks(value), max);
}
