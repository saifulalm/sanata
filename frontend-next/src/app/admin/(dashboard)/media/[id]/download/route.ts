import { cookies } from "next/headers";
import { ACCESS_COOKIE } from "@/lib/adminAuth";
import { SERVER_API_URL } from "@/lib/serverApiBase";

/**
 * Unduh berkas media dari Pustaka Media — dengan watermark brand.
 *
 * PDF DBM punya pola serupa (`admin/cash-advances/[id]/pdf/route.ts`): token
 * sesi disimpan pada cookie milik Next (`admin_access`), bukan cookie
 * backend, jadi tautan biasa tak bisa dipakai. Route Handler ini membaca
 * cookie itu, meneruskannya sebagai header `Authorization` ke backend, lalu
 * meneruskan body gambar apa adanya ke peramban.
 *
 * Yang membedakan: backend sudah mencap watermark ke piksel sebelum
 * mengirim, jadi berkas yang mendarat di disk pengguna sudah bertanda.
 * Berkas yang DITAMPILKAN di website tetap bersih — cap hanya dibuat pada
 * jalur unduhan ini.
 */

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params;
  const store = await cookies();
  const token = store.get(ACCESS_COOKIE)?.value;

  if (!token) {
    return new Response("Sesi admin tidak ditemukan. Silakan login ulang.", { status: 401 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${SERVER_API_URL}/media/${encodeURIComponent(id)}/download`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    return new Response("Backend admin tidak dapat dijangkau.", { status: 503 });
  }

  // Galat dari backend diteruskan apa adanya (mis. 404 "Media not found")
  // supaya pesan aslinya tetap sampai ke pemakai.
  if (!upstream.ok) {
    const pesan = await upstream.text();
    return new Response(pesan || "Gagal mengunduh berkas.", {
      status: upstream.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const buffer = await upstream.arrayBuffer();

  // `Content-Disposition` dari backend diteruskan utuh — di situ nama
  // berkas unduhan sudah dinormalkan dan ekstensinya sesuai tipe MIME.
  const headers = new Headers();
  const contentType = upstream.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  const disposition = upstream.headers.get("Content-Disposition");
  if (disposition) headers.set("Content-Disposition", disposition);
  headers.set("Cache-Control", "private, no-store");

  return new Response(buffer, { status: 200, headers });
}
