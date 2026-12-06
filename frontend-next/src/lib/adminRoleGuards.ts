/**
 * Role yang diizinkan untuk setiap bagian panel admin.
 *
 * Ini satu-satunya sumber kebenaran gating role di sisi frontend. Backend
 * tetap menjadi penjaga sesungguhnya (lihat `requireRole` di
 * `backend/src/middleware/auth.ts`) — daftar ini hanya mencegah admin
 * melihat halaman yang pasti akan menolak aksinya dengan 403.
 *
 * Nilai "ADMIN" berarti hanya admin; "EDITOR" berarti admin DAN editor
 * boleh masuk (admin selalu boleh, apa pun daftar itsinya).
 *
 * File ini SENGAJA tidak memakai `import "server-only"` supaya bisa diuji
 * oleh Vitest dan dipakai bersama oleh halaman server maupun client.
 */
export const ADMIN_ROLE_GUARDS: Record<string, readonly ("ADMIN" | "EDITOR")[]> = {
  "/admin/users": ["ADMIN"],
  "/admin/roles": ["ADMIN"],
  "/admin/audit-log": ["ADMIN"],
  "/admin/workforce": ["ADMIN", "EDITOR"],
  "/admin/signatories": ["ADMIN", "EDITOR"],
  "/admin/referensi-harga": ["ADMIN", "EDITOR"],
  "/admin/security": ["ADMIN", "EDITOR"],
  "/admin/contents": ["ADMIN", "EDITOR"],
  "/admin/categories": ["ADMIN", "EDITOR"],
  "/admin/products": ["ADMIN", "EDITOR"],
  "/admin/media": ["ADMIN", "EDITOR"],
  "/admin/site-content": ["ADMIN", "EDITOR"],
  "/admin/price-items": ["ADMIN", "EDITOR"],
  "/admin/ahsp": ["ADMIN", "EDITOR"],
  "/admin/rab": ["ADMIN", "EDITOR"],
  "/admin/quotations": ["ADMIN", "EDITOR"],
  "/admin/submissions": ["ADMIN", "EDITOR"],
  "/admin/cash-advances": ["ADMIN", "EDITOR"],
  // Penyesuaian DBM adalah kotak masuk atasan untuk koreksi uang muka.
  // Dicatat eksplisit karena prefix `/admin/cash-advances` juga akan
  // mencocokkannya — daftar eksplisit menjaga aksesnya tak diam-diam
  // bergantung pada perilaku prefix itu.
  "/admin/cash-advances/adjustments": ["ADMIN", "EDITOR"],
  "/admin/inquiries": ["ADMIN", "EDITOR"],
  "/admin/broadcasts": ["ADMIN", "EDITOR"],
  "/admin/marketing": ["ADMIN", "EDITOR"],
  "/admin/growth-engine": ["ADMIN", "EDITOR"],
  "/admin/social-media": ["ADMIN", "EDITOR"],
  "/admin/social-topics": ["ADMIN", "EDITOR"],
  "/admin/conversations": ["ADMIN", "EDITOR"],
  "/admin/admin-notifications": ["ADMIN", "EDITOR"],
  "/admin/devices": ["ADMIN", "EDITOR"],
  "/admin/scraper": ["ADMIN", "EDITOR"],
  "/admin/seo": ["ADMIN", "EDITOR"],
  "/admin/daily-reports": ["ADMIN", "EDITOR"],
};

/**
 * Ambil daftar role yang diizinkan untuk sebuah path panel admin.
 *
 * Path yang tak terdaftar dianggap milik ADMIN — cukup untuk modul yang
 * hanya boleh dikelola admin (mis. pengguna, audit log, jabatan). Dengan
 * begitu halaman baru default-nya aman, bukan terbuka.
 */
export function allowedRolesForPath(pathname: string): readonly ("ADMIN" | "EDITOR")[] {
  const match = Object.keys(ADMIN_ROLE_GUARDS)
    .filter((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return match ? ADMIN_ROLE_GUARDS[match] : ["ADMIN"];
}
