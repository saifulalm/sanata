import { cookies } from "next/headers";
import { ACCESS_COOKIE } from "@/lib/adminAuth";

/**
 * Unduh PDF deklarasi cash advance.
 *
 * PDF tak bisa diambil langsung dari backend lewat tautan biasa: token sesi
 * disimpan pada cookie milik Next (`admin_access`), bukan cookie backend.
 * Route Handler ini membaca cookie itu dan meneruskannya sebagai header
 * `Authorization`, lalu meneruskan body PDF apa adanya ke peramban.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id } = await params;
  const store = await cookies();
  const token = store.get(ACCESS_COOKIE)?.value;

  // Tanpa token tak ada yang bisa diminta ke backend. Jawaban 401 di sini
  // membuat peramban menampilkan pesan unduh yang gagal, bukan PDF kosong.
  if (!token) {
    return new Response("Sesi admin tidak ditemukan. Silakan login ulang.", { status: 401 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/cash-advances/${id}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    return new Response("Backend admin tidak dapat dijangkau.", { status: 503 });
  }

  // Galat dari backend diteruskan apa adanya (mis. 404 "DBM tidak ditemukan")
  // supaya pesan aslinya tetap sampai ke pemakai.
  if (!upstream.ok) {
    const pesan = await upstream.text();
    return new Response(pesan || "Gagal mengunduh PDF DBM.", {
      status: upstream.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const buffer = await upstream.arrayBuffer();
  const namaBerkas = `DBM-${id}.pdf`.replace(/[^a-zA-Z0-9-_]/g, "_");

  return new Response(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(buffer.byteLength),
      "Content-Disposition": `attachment; filename="${namaBerkas}"`,
    },
  });
}
