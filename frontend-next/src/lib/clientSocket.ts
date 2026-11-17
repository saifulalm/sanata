"use client";

/**
 * Resolver origin backend untuk koneksi Socket.IO.
 *
 * `NEXT_PUBLIC_API_URL` bernilai `http://localhost:5000/api`, sedangkan
 * Socket.IO berada di root origin (`http://localhost:5000`). Next.js hanya
 * mem-proxy path `/api/*`; handshake Socket.IO memakai `/socket.io/*` — kalau
 * disambungkan ke host Next.js, permintaannya tidak pernah sampai ke server
 * Socket.IO (hasilnya 308 → 404) dan realtime tidak pernah hidup.
 *
 * Pola ini sama dengan `marketingChatSocket.ts` dan `growthEngineSocket.ts`
 * yang sudah terbukti bekerja di repo ini.
 *
 * Di produksi nginx sudah menyediakan `location /socket.io/` pada kedua
 * server block, sehingga origin hasil resolus ini sama dengan host publik.
 */
export function resolveSocketOrigin(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}
