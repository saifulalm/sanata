/**
 * Periksa apakah teks artikel berita lolos gerbang signal proyek.
 *
 * Jalankan: cd backend && npx tsx scripts/check-article-signals.ts
 */

import { analyzeSignal, isProjectSignal } from "@/services/projectMonitor/signals";

const TEKS_ARTIKEL = [
  "Mau Bangun Rumah Tipe 36? Segini Kisaran Biaya dan Upah Tukang Sebelum membangun rumah, penting untuk menghit",
  "Berapa Porsi Biaya Bayar Tukang saat Membangun Rumah? Sementara itu, biaya pembangunan rumah standar yang sebe",
  "Perkiraan Biaya Bangun Rumah Impian Tipe 70 di Desa Capai Rp1 Miliar, Ini Rinciannya Membangun rumah impian di",
  "Ini Pekerjaan Pembangunan Rumah yang Sering Bikin Biayadream Realty Explained",
  "Berapa Lama Bangun Rumah 1 Lantai? KOMPAS.com - Saat berencana membangun rumah, masyarakat tentu berpikir lama",
  "Butuh jasa konstruksi terpercaya? Driver Muda Indonesia siap eksekusi cepat, rapi, dan legal ber-IUJK! Hasil m",
  "Di Purya Jaya, kami bantu Anda menghindari blunder diatas, Bawa ukuran bangunan Anda, kami bantu hitungkan est",
  "Rumah Modern Budget Renov 1,3 M, Kita Review Progresnya di 80%",
];

for (const teks of TEKS_ARTIKEL) {
  const analisis = analyzeSignal(teks);
  console.log(
    `lolos=${isProjectSignal(teks)} skor=${analisis.intentScore} label=${analisis.intentLabel} peran=${analisis.role}\n  "${teks.slice(0, 70)}"\n  frasa: ${analisis.matchedPhrases.join(", ")}\n`
  );
}
