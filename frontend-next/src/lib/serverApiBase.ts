/**
 * Basis URL API untuk pemanggilan DARI SISI SERVER (Node.js).
 *
 * Kenapa perlu terpisah dari `NEXT_PUBLIC_API_URL`:
 *
 * `NEXT_PUBLIC_API_URL` dipakai dua(listener) yang punya kebutuhan berbeda:
 *
 * 1. BROWSER — butuh origin yang bisa dijangkau PC user. Pada preview dev
 *    ini adalah `http://213.163.197.187:8880/api` (dialai lewat nginx),
 *    BUKAN `localhost` — `localhost` di browser berarti PC user sendiri.
 *
 * 2. SERVER — memanggil backend secara langsung lewat `127.0.0.1:5000`.
 *    Dua alasan:
 *    - Tidak bergantung pada nginx: kalau nginx mati, API server tetap jalan.
 *    - Mencegah rekursi tak terbatas. `POST /api/auth/refresh` adalah Route
 *      Handler milik Next.js yang meneruskan refresh ke backend. Bila Route
 *      Handler itu memanggil `NEXT_PUBLIC_API_URL` (origin preview), request
 *      akan kembali ke Route Handler yang sama → gelombang request tak
 *      berujung dan respons tak pernah sampai ke browser (gejalanya: login
 *      sukses di server tapi browser timeout).
 *
 * Karena `NEXT_PUBLIC_*` di-inline ke bundle browser, variabel server tak
 * boleh memakai awalan itu — nilainya akan ikut ter-inline dan tak bisa
 * dibedakan antara server dan browser.
 *
 * Fallback `http://127.0.0.1:5000/api` adalah default pengembangan lokal dan
 * tetap benar untuk server: backend berjalan di host yang sama.
 */

/** Basis URL API untuk server, tanpa garis miring di akhir. */
export const SERVER_API_URL = (
  process.env.API_INTERNAL_URL ?? "http://127.0.0.1:5000/api"
).replace(/\/+$/, "");
