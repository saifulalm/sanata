#!/usr/bin/env node
/**
 * Menyamakan bobot tipografi dengan brand guideline.
 *
 * Guideline kedua brand (SANATA "PAIRING OPTIONS", RUMAMESRA "Styles"):
 *   Headline     = Avenir Black  (900)
 *   Sub-headline = Avenir Heavy  (800)
 *   Body         = Avenir Roman  (400)
 *
 * Sebelum script ini, judul memakai `font-display ... font-semibold` — yaitu
 * 600, yang TIDAK ada dalam guideline. Setelahnya:
 *   - elemen heading (h1..h4)  → `font-display-heading`    (900)
 *   - elemen non-heading       → `font-display-subheading` (800)
 *
 * `font-display-heading` / `font-display-subheading` membaca bobot dari
 * CMS lewat variable CSS `--brand-weight-headline` /
 * `--brand-weight-subheadline`, jadi bobot ini bisa diubah admin tanpa
 * deploy.
 *
 * Catatan: `font-bold` / `font-semibold` yang berdiri sendiri (tanpa
 * `font-display`) TIDAK disentuh — itu tipografi body, bukan brand display.
 *
 * SCRIPT INI IDEMPOTEN: dijalankan dua kali menghasilkan hasil yang sama.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "frontend-next", "src");

/** Token bobot utility yang digantikan. */
const WEIGHT_TOKENS = new Set([
  "font-thin",
  "font-extralight",
  "font-light",
  "font-normal",
  "font-medium",
  "font-semibold",
  "font-bold",
  "font-extrabold",
  "font-black",
]);

/** Prefix varian modifier yang boleh mendahului token (hover:, group-hover:, md:). */
const VARIANT_RE = /^(?:[\w-]+:)*$/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Ubah satu string className.
 *
 * Dipisah di level TOKEN (bukan regex substring), supaya `font-display-heading`
 * yang sudah benar tak ikut tertimpa dan modifier seperti `hover:font-semibold`
 * tak tersentuh — hanya token bobot yang menempel pada token `font-display`
 * yang sama.
 */
function rewriteTokens(classValue, isHeading) {
  const tokens = classValue.split(/\s+/).filter(Boolean);
  let out = [];
  let changed = false;

  // Pass 1 — buang utility bobot yang menempel pada `font-display` dan
  // ganti dengan kelas brand.
  //
  // Pass 2 — kalau kelas brand sudah ada (mis. `font-display-heading`) tapi
  // utility bobot masih tertinggal di class list, utility bobot itu harus
  // dibuang: bobot brand (#brand-weight-headline) yang harus menentukan,
  // bukan utility Tailwind.
  const hasBrandClass = tokens.some(
    (t) => t === "font-display-heading" || t === "font-display-subheading",
  );

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    // Token display yang sudah benar → biarkan apa adanya.
    if (token === "font-display-heading" || token === "font-display-subheading") {
      out.push(token);
      continue;
    }

    // Hanya token display yang persis (tanpa modifier) yang ditinjau.
    if (token !== "font-display") {
      // Utility bobot biasa (tanpa modifier) yang tersisa di list kelas
      // brand → buang, karena bobot brand yang berlaku.
      if (hasBrandClass && WEIGHT_TOKENS.has(token)) {
        changed = true;
        continue;
      }
      out.push(token);
      continue;
    }

    // Cari token bobot tepat setelahnya (modifier apa pun diabaikan).
    let weightIndex = -1;
    for (let j = i + 1; j < tokens.length; j += 1) {
      const candidate = tokens[j];
      const bare = candidate.includes(":") ? candidate.slice(candidate.lastIndexOf(":") + 1) : candidate;
      if (!VARIANT_RE.test(bare)) break;
      if (WEIGHT_TOKENS.has(bare)) {
        weightIndex = j;
        break;
      }
      // Modifier tanpa bobot (mis. `md:`) → lewati, bobotnya mungkin ada
      // setelah modifier lain.
    }

    if (weightIndex === -1) {
      // Tanpa utility bobot eksplisit.
      //   - heading    → harus 900 (headline)
      //   - non-heading → biarkan `font-display` (bodi 400)
      if (isHeading) {
        out.push("font-display-heading");
        changed = true;
      } else {
        out.push(token);
      }
      continue;
    }

    // Buang utility bobot, ganti dengan kelas brand.
    tokens.splice(weightIndex, 1);
    out.push(isHeading ? "font-display-heading" : "font-display-subheading");
    changed = true;
  }

  if (!changed) return null;
  return out.join(" ");
}

let changedFiles = 0;
let changedSites = 0;

for (const file of walk(ROOT)) {
  const src = fs.readFileSync(file, "utf8");
  if (!src.includes("font-display")) continue;

  let out = "";
  let last = 0;
  let dirty = false;

  // Cocokkan tiap tag pembuka yang memuat `font-display`.
  const tagRe = /<(h1|h2|h3|h4|p|span|div|li|a|button)\b([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(src)) !== null) {
    const tag = m[1];
    const attrs = m[2];
    const classMatch =
      /className=(?:"([^"]*)"|\{`([^`]*)`\}|\{"([^"]*)"\})/.exec(attrs);
    if (!classMatch) continue;
    const value = classMatch[1] ?? classMatch[2] ?? classMatch[3] ?? "";
    if (!value.includes("font-display")) continue;

    const isHeading = /^h[1-4]$/.test(tag);
    const rewritten = rewriteTokens(value, isHeading);
    if (!rewritten) continue;

    const start = m.index + m[0].indexOf(classMatch[0]);
    out += src.slice(last, start) + classMatch[0].replace(value, rewritten);
    last = start + classMatch[0].length;
    dirty = true;
    changedSites += 1;
  }

  if (dirty) {
    out += src.slice(last);
    fs.writeFileSync(file, out);
    changedFiles += 1;
  }
}

console.log(`[brand-weights] ${changedSites} class diubah di ${changedFiles} file.`);
