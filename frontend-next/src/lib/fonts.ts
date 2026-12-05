import localFont from "next/font/local";

/**
 * Brand Guideline (hal. "Logo Font Avenir") menetapkan Avenir sebagai font
 * brand. Avenir adalah font komersial yang tidak tersedia di Google Fonts, jadi
 * stack CSS di globals.css menaruh "Avenir" PERTAMA (dipakai otomatis pada
 * perangkat yang memilikinya — mis. macOS), lalu fallback ke variabel
 * `--font-avenir` berikut ini: Nunito Sans, substitusi gratis terdekat
 * (geometris-humanist, proporsi bulat ala Avenir).
 *
 * Bobot mengikuti pairing guideline:
 * - Black (900)  = Headline
 * - Heavy (800)  = Sub-headline
 * - Roman (400)  = Body text
 *
 * PENTING — kenapa `next/font/local` dan bukan `next/font/google`:
 *
 * `next/font/google` mengunduh file font dari Google Fonts saat build.
 * Google sesekali (~1 dari 60 respons) membalas dengan URL tanpa ekstensi:
 * `https://fonts.gstatic.com/l/font?kit=...&skey=...&v=v20`. URL itu
 * mengandung beberapa karakter `&`, sehingga Turbopack memecah query
 * string internal loader menjadi lebih dari satu entri dan build GAGAL:
 *
 *   Error while looking up import map: next/font/google queries have exactly one entry
 *   Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'
 *
 * Kegagalan ini acak (terjadi di server, tak terjadi di lokal) dan belum
 * ada rilis Next.js yang memperbaikinya — lihat
 * https://github.com/vercel/next.js/issues/99114
 *
 * Dengan menyertakan file font di repo dan memuatnya lewat
 * `next/font/local`, build tidak lagi menyentuh jaringan sama sekali:
 * hasilnya deterministik, lebih cepat, dan sesuai Privacy Guidelines
 * Google Fonts (tidak ada request ke server Google dari browser).
 */
export const avenir = localFont({
  src: "../assets/fonts/NunitoSans-Variable-latin.woff2",
  variable: "--font-avenir",
  display: "swap",
  // Rentang bobot variabel sesuai file yang diunduh dari Google Fonts
  // (family "Nunito Sans", sumbu wght 200..1000).
  weight: "200 1000",
  style: "normal",
});
