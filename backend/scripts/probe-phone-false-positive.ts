/**
 * Probe: berapa digit minimum agar angka rupiah salah tangkap jadi nomor.
 *
 * Memakai fungsi produksi (`extractContactInfo`) supaya hasilnya
 * mencerminkan perilaku nyata, bukan tebakan.
 */

import { extractContactInfo } from "../src/services/socialRadar/LeadProfileEnricher";

/** Menjalankan skrip. */
async function main(): Promise<void> {
  const kasus = [
    "Budget proyek 80000000 rupiah",
    "Budget proyek 800000000 rupiah",
    "Qty 800000000 unit",
    "Harga 85000000",
    "Butuh estimasi 8.500.000",
    "Total 80.000.000",
    "No. HP 0812-3456-7890",
    "WA +62 812-3456-7890",
    "081234567890",
    "8.500.000",
  ];

  for (const teks of kasus) {
    const hasil = extractContactInfo([teks]);
    console.log(
      JSON.stringify(teks),
      "->",
      JSON.stringify(hasil),
      hasil.whatsapp ? "<<< SALAH TANGKAP" : ""
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
