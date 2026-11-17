/**
 * Generator Spintax + Parameter UTM untuk Growth Engine.
 *
 * Dua tanggung jawab:
 *
 * 1. **Spintax** — mengubah template `{Halo|Hai|Selamat pagi} {Kak|Gan}` menjadi
 *    satu teks. Spintax wajib mendukung nesting (`{a|{b|c}}`) supaya admin
 *    bisa menulis template yang cukup kaya tanpa perlu logika tambahan.
 *
 * 2. **UTM + ref unik** — setiap broadcast ke grup/akun berbeda harus punya
 *    URL yang berbeda. Kalau URL-nya identik, filter duplikat Meta (SimHash)
 *    akan menandai pesan sebagai spam. Karena itu setiap URL diberi:
 *    - `utm_source` per kanal (`threads_seo`, `wa_promo`, ...),
 *    - `utm_campaign` per kampanye,
 *    - `ref` token acak pendek yang unik per tujuan.
 *
 * Modul ini murni (tanpa I/O) sehingga mudah diuji.
 */

/** Pemisah spintax tingkat atas — `|` di dalam kurung kurawal. */
const SPINTAX_DELIMITER = "|";

/** Kedalaman maksimum nesting spintax (guard terhadap template korup). */
const MAX_SPINTAX_DEPTH = 6;

/** Panjang token acak pada parameter `ref`. */
const REF_TOKEN_LENGTH = 10;

/** Alfabet token acak (tanpa karakter ambigu: 0/O, 1/I/l). */
const REF_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789";

/**
 * Daftar nilai spintax yang sudah diacak.
 *
 * Cache dipakai supaya dua pemanggilan dengan template sama tetapi nilai
 * acak berbeda tetap menghasilkan variasi — jadi pesannya tidak pernah
 * 100% identik antar penerima.
 */
const spintaxHistory = new Map<string, Set<string>>();

/**
 * Mengambil token acak sepanjang `length` karakter.
 * Memakai `crypto.randomInt` supaya tidak bias seperti `Math.random`.
 */
function randomToken(length: number): string {
  // Lazy import supaya modul ini tetap bisa dipakai di lingkungan non-Node
  // (mis. skrip frontend) tanpa error saat diimpor.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const crypto = require("crypto") as typeof import("crypto");
  let result = "";
  for (let i = 0; i < length; i += 1) {
    result += REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)];
  }
  return result;
}

/**
 * Memecah sebuah segmen spintax menjadi pilihan-pilihan.
 *
 * Body yang diterima adalah ISI di dalam kurung kurawal (tanpa `{`/`}` luar),
 * jadi kedalaman dihitung relatif terhadap body itu sendiri: `|` pada
 * kedalaman 0 memisahkan pilihan, sedangkan `|` di dalam `{...}` yang bersarang
 * menyatu dengan pilihan terluar.
 *
 * Contoh: `{a|{b|c}}` → body `"a|{b|c}"` → `["a", "{b|c}"]` — sisanya
 * diselesaikan oleh pemanggilan rekursif.
 *
 * Placeholder variabel `{{nama}}` diperlakukan sebagai teks biasa (bukan
 * nesting) supaya tidak ikut dipecah menjadi pilihan spintax.
 */
function splitChoices(body: string): string[] {
  const choices: string[] = [];
  let depth = 0;
  let current = "";

  for (let i = 0; i < body.length; i += 1) {
    const char = body[i];

    // Placeholder variabel `{{nama}}` — salin apa adanya.
    if (char === "{" && body[i + 1] === "{") {
      const close = body.indexOf("}}", i + 2);
      if (close !== -1) {
        current += body.slice(i, close + 2);
        i = close + 1;
        continue;
      }
    }

    if (char === "{") {
      depth += 1;
      current += char;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      current += char;
      continue;
    }
    if (depth === 0 && char === SPINTAX_DELIMITER) {
      choices.push(current);
      current = "";
      continue;
    }
    current += char;
  }

  // Segmen tanpa kurung kurawal tetap dianggap satu pilihan.
  if (current.trim().length > 0) choices.push(current);

  return choices.length > 0 ? choices : [body];
}

/**
 * Menyelesaikan spintax di dalam satu string.
 *
 * @param template Teks sumber yang mungkin mengandung `{a|b}`.
 * @param depth    Kedalaman rekursi saat ini (internal).
 */
function expandSpintax(template: string, depth = 0): string {
  if (depth > MAX_SPINTAX_DEPTH) return template;

  let result = "";
  let index = 0;

  while (index < template.length) {
    const char = template[index];

    if (char !== "{") {
      result += char;
      index += 1;
      continue;
    }

    // Placeholder variabel `{{nama}}` — bukan spintax. Salin apa adanya
    // supaya placeholder tak terpotong dan tak jadi pilihan acak.
    if (template[index + 1] === "{") {
      const close = template.indexOf("}}", index + 2);
      if (close !== -1) {
        result += template.slice(index, close + 2);
        index = close + 2;
        continue;
      }
    }

    // Cari kurung kurawal penutup yang cocok.
    let depthLocal = 0;
    let end = -1;
    for (let i = index; i < template.length; i += 1) {
      if (template[i] === "{") depthLocal += 1;
      else if (template[i] === "}") {
        depthLocal -= 1;
        if (depthLocal === 0) {
          end = i;
          break;
        }
      }
    }

    // Kurung kurawal tidak berpasangan → tulis apa adanya.
    if (end === -1) {
      result += template.slice(index);
      break;
    }

    const body = template.slice(index + 1, end);
    const choices = splitChoices(body);

    // Pilihan acak, dengan penyesuaian agar tidak menghasilkan pesan identik
    // dengan pemakaian sebelumnya pada template yang sama.
    const picked = pickWithVariation(choices, template, depth);
    result += expandSpintax(picked, depth + 1);
    index = end + 1;
  }

  return result;
}

/**
 * Memilih satu dari beberapa pilihan, dengan menghindari pengulangan
 * berturut-turut.
 *
 * Histori disimpan per (template + kedalaman) supaya template yang sama
 * menghasilkan variasi. Bila semua pilihan sudah pernah dipakai, histori
 * direset supaya pesan tetap varied.
 */
function pickWithVariation(
  choices: string[],
  template: string,
  depth: number
): string {
  if (choices.length === 1) return choices[0];

  const key = `${depth}::${template}`;
  const used = spintaxHistory.get(key) ?? new Set<string>();

  const fresh = choices.filter((choice) => !used.has(choice));
  const pool = fresh.length > 0 ? fresh : choices;

  const picked = pool[Math.floor(Math.random() * pool.length)];
  used.add(picked);

  // Reset histori bila semua pilihan sudah terpakai — agar template tidak
  // "macet" pada satu kombinasi untuk penerima berikutnya.
  if (used.size >= choices.length) used.clear();

  spintaxHistory.set(key, used);
  return picked;
}

/**
 * Mengganti variabel `{{nama}}` dengan nilainya.
 *
 * Variabel yang tidak ada nilainya dibiarkan apa adanya — lebih baik admin
 * melihat `{{full_name}}` daripada pesan berisi string kosong.
 */
export function injectVariables(
  template: string,
  variables: Record<string, string | number | null | undefined>
): string {
  let result = template;

  for (const [key, value] of Object.entries(variables)) {
    const replacement =
      value === null || value === undefined ? `{{${key}}}` : String(value);
    result = result.split(`{{${key}}}`).join(replacement);
  }

  return result;
}

/**
 * Menerapkan spintax + injeksi variabel sekaligus.
 *
 * Urutannya penting: spintax dulu (supaya pilihan acak tidak mengandung
 * placeholder yang belum terisi), lalu variabel.
 */
export function renderTemplate(
  template: string,
  variables: Record<string, string | number | null | undefined> = {}
): string {
  const expanded = expandSpintax(template);
  return injectVariables(expanded, variables);
}

/**
 * Membangun URL dengan parameter UTM + token `ref` unik.
 *
 * - Param URL yang sudah ada tetap dipertahankan.
 * - `utm_source` default `sanata_growth` bila tidak diberikan.
 * - `ref` dibuat unik per panggilan sehingga broadcast ke banyak grup
 *   menghasilkan URL berbeda-beda.
 */
export function buildTrackedUrl(
  targetUrl: string,
  options: {
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    ref?: string;
  } = {}
): string {
  let url: URL;
  try {
    url = new URL(targetUrl);
  } catch {
    // URL tidak valid → dikembalikan apa adanya supaya pemanggil tetap
    // punya something to send (validator upstream sudah menolak URL rusak).
    return targetUrl;
  }

  url.searchParams.set("utm_source", options.utmSource ?? "sanata_growth");
  url.searchParams.set("utm_medium", options.utmMedium ?? "social");
  if (options.utmCampaign) {
    url.searchParams.set("utm_campaign", options.utmCampaign);
  }
  url.searchParams.set("ref", options.ref ?? randomToken(REF_TOKEN_LENGTH));

  return url.toString();
}

/**
 * Membuat token referensi unik untuk satu target tertentu.
 *
 * Dipakai supaya URL di dalam pesan ke target A berbeda dari target B,
 * walaupun keduanya berasal dari kampanye yang sama.
 */
export function createRefToken(prefix = ""): string {
  const token = randomToken(REF_TOKEN_LENGTH);
  return prefix ? `${prefix}_${token}` : token;
}

/**
 * Membersihkan histori spintax.
 *
 * Dipanggil saat backend restart supaya variasi pesan tidak "kaku" pada
 * kombinasi yang sama setelah proses hidup ulang.
 */
export function resetSpintaxHistory(): void {
  spintaxHistory.clear();
}
