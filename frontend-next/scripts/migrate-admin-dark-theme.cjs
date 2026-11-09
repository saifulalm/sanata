/**
 * Migrasi permukaan terang → token tema gelap admin (charcoal/desert).
 *
 * Admin panel memakai tema gelap (charcoal-800/900 + aksen desert). Sebagian
 * modul lama masih memakai palet terang Tailwind (bg-white, bg-gray-50,
 * text-gray-900) sehingga terlihat seperti halaman full-screen terang di
 * tengah panel gelap.
 *
 * Script ini hanya mengubah kelas yang berdiri sendiri (tidak diikuti "/" atau
 * "-"), sehingga `bg-white/5` (sudah benar) tidak tersentuh.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "src", "app", "admin");

/** Petakan kelas terang → token tema gelap admin. */
const MAP = {
  // Permukaan
  "bg-white": "bg-charcoal-800/80",
  "bg-gray-50": "bg-charcoal-900/60",
  "bg-gray-100": "bg-charcoal-900/70",
  "bg-gray-200": "bg-charcoal-700/70",
  "bg-neutral-50": "bg-charcoal-900/60",
  "bg-neutral-100": "bg-charcoal-900/70",
  "bg-blue-50": "bg-desert-400/10",
  "bg-red-50": "bg-red-500/10",
  "bg-emerald-50": "bg-emerald-500/10",
  "bg-amber-50": "bg-amber-500/10",
  "bg-purple-50": "bg-violet-500/10",
  "bg-pink-50": "bg-pink-500/10",
  "bg-indigo-50": "bg-indigo-500/10",
  "bg-cyan-50": "bg-cyan-500/10",
  "bg-green-50": "bg-emerald-500/10",
  "bg-orange-50": "bg-orange-500/10",
  "bg-violet-50": "bg-violet-500/10",
  "bg-lime-50": "bg-lime-500/10",
  "bg-blue-100": "bg-desert-400/15",
  "bg-red-100": "bg-red-500/15",
  "bg-emerald-100": "bg-emerald-500/15",
  "bg-amber-100": "bg-amber-500/15",

  // Teks
  "text-gray-900": "text-charcoal-50",
  "text-gray-800": "text-charcoal-50",
  "text-gray-700": "text-charcoal-200",
  "text-gray-600": "text-charcoal-300",
  "text-gray-500": "text-charcoal-400",
  "text-gray-400": "text-charcoal-400",
  "text-neutral-900": "text-charcoal-50",
  "text-neutral-800": "text-charcoal-50",
  "text-neutral-700": "text-charcoal-200",
  "text-neutral-600": "text-charcoal-300",
  "text-neutral-500": "text-charcoal-400",
  "text-blue-600": "text-desert-300",
  "text-blue-700": "text-desert-200",
  "text-blue-500": "text-desert-300",
  "text-red-600": "text-red-300",
  "text-red-700": "text-red-200",
  "text-red-500": "text-red-300",
  "text-emerald-600": "text-emerald-300",
  "text-emerald-700": "text-emerald-200",
  "text-green-600": "text-emerald-300",
  "text-amber-700": "text-amber-200",
  "text-purple-600": "text-violet-300",
  "text-orange-700": "text-orange-200",
  "text-lime-700": "text-lime-200",
  "text-cyan-700": "text-cyan-200",
  "text-indigo-700": "text-indigo-200",
  "text-pink-700": "text-pink-200",
  "text-violet-700": "text-violet-200",

  // Garis
  "border-gray-100": "border-white/[0.07]",
  "border-gray-200": "border-white/10",
  "border-gray-300": "border-white/15",
  "border-neutral-200": "border-white/10",
  "border-neutral-300": "border-white/15",
  "border-blue-100": "border-desert-400/20",
  "border-blue-200": "border-desert-400/25",
  "border-red-100": "border-red-400/25",
  "border-red-200": "border-red-400/30",
  "border-emerald-200": "border-emerald-400/25",
  "border-amber-200": "border-amber-400/25",
  "divide-gray-50": "divide-white/[0.05]",
  "divide-gray-100": "divide-white/[0.07]",
  "divide-neutral-100": "divide-white/[0.07]",
  "ring-gray-200": "ring-white/10",
  "ring-gray-300": "ring-white/15",
};

/** Susunan kunci terpanjang dulu agar `bg-blue-50` tidak tertimpa `bg-blue-5`. */
const KEYS = Object.keys(MAP).sort((a, b) => b.length - a.length);

/** Kunci hanya boleh berdiri sendiri: boleh diikuti spasi/kutip/tanda baca. */
const KEY_RE = new RegExp(`(?<![\\w-])(${KEYS.map(escapeRe).join("|")})(?![\\w/-])`, "g");

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Halaman cetak sengaja tetap terang (kertas A4).
      if (entry.name === "print") continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(ROOT);
let changedFiles = 0;
let changedClasses = 0;

for (const file of files) {
  const src = fs.readFileSync(file, "utf8");
  let count = 0;
  const next = src.replace(KEY_RE, (match) => {
    count += 1;
    return MAP[match];
  });
  if (count > 0) {
    fs.writeFileSync(file, next, "utf8");
    changedFiles += 1;
    changedClasses += count;
    console.log(`${count}\t${path.relative(process.cwd(), file)}`);
  }
}

console.log(
  `\nSelesai: ${changedClasses} kelas pada ${changedFiles} file dari ${files.length} file diperiksa.`
);
