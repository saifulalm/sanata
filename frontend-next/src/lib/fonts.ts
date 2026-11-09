import { Nunito_Sans } from "next/font/google";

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
 */
export const avenir = Nunito_Sans({
  subsets: ["latin"],
  variable: "--font-avenir",
  display: "swap",
  weight: ["400", "600", "700", "800", "900"],
});
