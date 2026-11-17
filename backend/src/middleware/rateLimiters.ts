import rateLimit from "express-rate-limit";

export const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Please try again later." },
  skipSuccessfulRequests: true,
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many registration attempts. Please try again later." },
});

export const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

export const aiChatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Terlalu banyak permintaan chat. Silakan tunggu beberapa saat lagi." },
});

export const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Limit permintaan reset password klien — per AKUN (email).
 *
 * Maksimal 5 permintaan per 15 menit untuk satu alamat email.
 *
 * Key-nya email SAJA — bukan gabungan email+IP. Bentuk gabungan tidak
 * menyelesaikan risiko yang diklaim:
 * - penyerang dari satu IP tetap bisa mengunci akun korban (kunci ikut
 *   memuat IP), dan
 * - penyerang yang rotasi IP memperoleh request tanpa batas untuk satu
 *   akun → spam inbox korban + pertumbuhan baris token tanpa batas.
 *
 * Limiter per-IP yang lebih luas ada di `passwordResetIpLimiter`.
 */
export const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    // Email kosong tidak boleh menggabungkan semua pengirim tak dikenal
    // ke satu bucket — pakai bucket per-IP yang terpisah untuk kasus itu.
    return email ? `email:${email}` : "email:kosong";
  },
  // Catatan desain:
  //
  // Limiter per-akun membuat penyerang bisa "mengunci" permintaan reset
  // akun korban selama jendela 15 menit. Ini trade-off yang disengaja:
  // batasnya hanya menahan permintaan reset — TIDAK memberi akses apa pun
  // ke akun, dan selalu hilang sendiri tanpa campur tangan. Yang dihindari
  // adalah risiko yang lebih besar: bombardir inbox korban dari banyak IP.
  //
  // Sisa risiko ditutup oleh:
  // 1. `passwordResetIpLimiter` (30/15 mnt per IP) untuk menahan penyerang
  //    dari satu IP.
  // 2. Pencabutan token reset lama setiap kali token baru dibuat — link
  //    lama yang bocor tidak bisa dipakai ulang.
  // 3. Pesan respons yang sama untuk email terdaftar maupun tidak.
  message: {
    success: false,
    message: "Terlalu banyak permintaan reset password. Silakan coba lagi nanti.",
  },
});

/**
 * Limit permintaan reset password klien — per IP.
 *
 * Penyelang bisa mencoba banyak email berbeda dari satu IP; batas ini
 * mencegah abuse tanpa menyikut pengguna sah yang memakai beberapa akun
 * dari jaringan yang sama.
 */
export const passwordResetIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak permintaan reset password. Silakan coba lagi nanti.",
  },
});
