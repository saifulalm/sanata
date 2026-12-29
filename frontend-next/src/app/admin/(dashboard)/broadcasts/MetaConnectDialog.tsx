"use client";

/**
 * Dialog "Hubungkan dengan Meta" (Facebook Login).
 *
 * Mengganti cara lama meng-copy `pageId` + `accessToken` dari Graph API
 * Explorer secara manual. Alur baru:
 *
 *   1. Admin menekan "Hubungkan dengan Meta" → browser membuka halaman login
 *      resmi Meta (login + 2FA stay di Meta, password tak pernah menyentuh
 *      server kita).
 *   2. Meta mengarahkan balik ke callback backend. Backend menukar kode
 *      jadi Page Access Token dan menyimpannya di server.
 *   3. Kalau akun Meta punya satu Halaman, token langsung menempel ke
 *      koneksi pengirim — selesai, tanpa langkah tambahan.
 *   4. Kalau punya beberapa Halaman, admin memilih salah satu di sini.
 *
 * TOKEN TIDAK PERNAH sampai ke browser — dialog ini hanya menampilkan id dan
 * nama halaman.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, Loader2, LogIn, ShieldCheck } from "lucide-react";
import {
  attachMetaOAuthAction,
  readMetaOAuthResultAction,
} from "./actions";
import type { MetaPage } from "@/lib/adminResources";

/**
 * Tahap dialog.
 *
 * - `idle`     → tombol "Masuk dengan Facebook" (atau pesan sukses/gagal)
 * - `starting` → sedang membangun URL login Meta
 * - `choosing` → hasil login sudah masuk, admin memilih Halaman
 */
type Phase = "idle" | "starting" | "choosing";

export function MetaConnectDialog({
  connectionId,
  onClose,
}: {
  connectionId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [phase, setPhase] = useState<Phase>("idle");
  const [isAttaching, setIsAttaching] = useState(false);
  const [pages, setPages] = useState<MetaPage[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resultId = searchParams.get("metaResult");
  const errorParam = searchParams.get("metaError");
  const connectedParam = searchParams.get("metaConnected");

  // Callback Meta mengarahkan browser ke halaman ini dengan `?metaResult=`.
  // Effeknya: baca daftar halaman, tampilkan pilihan.
  useEffect(() => {
    if (!resultId) return;
    let cancelled = false;

    (async () => {
      const result = await readMetaOAuthResultAction(resultId);
      if (cancelled) return;
      if (!result.ok || !result.pages?.length) {
        setError(result.message ?? "Tidak ada halaman yang bisa dihubungkan.");
        return;
      }
      setPages(result.pages);
      setSelectedPageId(result.pages[0]?.id ?? "");
      setPhase("choosing");
    })();

    return () => {
      cancelled = true;
    };
  }, [resultId]);

  // Notifikasi sukses dari alur satu-klik.
  useEffect(() => {
    if (connectedParam === "1") {
      setMessage("Akun Meta terhubung. Uji koneksi untuk memastikan.");
      setPhase("idle");
      router.replace("/admin/devices");
      router.refresh();
    }
  }, [connectedParam, router]);

  // Pesan error dari callback Meta.
  //
  // Dialog TIDAK ditutup di sini — admin harus tetap melihat alasannya
  // (mis. App Secret salah) dan bisa langsung mencoba lagi.
  useEffect(() => {
    if (!errorParam) return;
    setError(errorParam);
    setPhase("idle");
  }, [errorParam]);

  const handleStart = useCallback(async () => {
    setPhase("starting");
    setError(null);
    try {
      // Server action → backend → URL Meta. Browser yang membuka URL Meta,
      // jadi admin bisa login di halaman resmi Meta.
      const { startMetaOAuthAction } = await import("./actions");
      const result = await startMetaOAuthAction(connectionId);
      if (!result.ok || !result.url) {
        setError(result.message ?? "Gagal membuka login Meta.");
        setPhase("idle");
        return;
      }
      window.location.href = result.url;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Gagal membuka login Meta."
      );
      setPhase("idle");
    }
  }, [connectionId]);

  const handleAttach = useCallback(async () => {
    if (!resultId || !selectedPageId) return;
    setIsAttaching(true);
    setError(null);
    const result = await attachMetaOAuthAction(
      connectionId,
      resultId,
      selectedPageId
    );
    setIsAttaching(false);
    if (!result.ok) {
      setError(result.message ?? "Gagal menyimpan token Meta.");
      return;
    }
    setMessage(result.message ?? "Token Meta tersimpan.");
    setPhase("idle");
    onClose();
    router.refresh();
  }, [connectionId, resultId, selectedPageId, router, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-charcoal-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-charcoal-50">
              Hubungkan dengan Meta
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-charcoal-400">
              Masuk ke akun Meta di halaman resmi Meta. Password dan 2FA
              ditangani Meta — tidak pernah menyentuh server kami.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs text-charcoal-400 transition hover:bg-white/5 hover:text-white"
          >
            Tutup
          </button>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-charcoal-400">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-300" />
          <span>
            Ini memberi izin untuk mengirim pesan atas nama Halaman dan
            Instagram Professional milik akun Meta yang Anda masuk. Token
            disimpan di server dan tidak pernah ditampilkan di browser.
          </span>
        </div>

        {message && (
          <p className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </p>
        )}

        {phase === "choosing" && pages.length > 0 ? (
          <div className="mt-5 space-y-3">
            <p className="text-xs text-charcoal-400">
              Pilih Halaman yang dipakai untuk akun pengirim ini:
            </p>
            <div className="space-y-2">
              {pages.map((page) => (
                <label
                  key={page.id}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-charcoal-900/60 px-3.5 py-3 transition hover:border-desert-400/30"
                >
                  <input
                    type="radio"
                    name="metaPage"
                    value={page.id}
                    checked={selectedPageId === page.id}
                    onChange={() => setSelectedPageId(page.id)}
                    className="mt-0.5 h-4 w-4 accent-desert-400"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-charcoal-100">
                      {page.name}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-charcoal-500">
                      Page ID {page.id}
                      {page.instagramUsername
                        ? ` · IG @${page.instagramUsername}`
                        : ""}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={handleAttach}
              disabled={isAttaching}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
            >
              {isAttaching && <Loader2 size={13} className="animate-spin" />}
              Simpan & Hubungkan
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleStart}
            disabled={phase === "starting"}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
          >
            {phase === "starting" ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <LogIn size={13} />
            )}
            Masuk dengan Facebook
          </button>
        )}

        <p className="mt-4 flex items-center gap-1.5 text-[11px] text-charcoal-500">
          <ExternalLink size={11} />
          Anda akan diarahkan ke facebook.com untuk masuk.
        </p>
      </div>
    </div>
  );
}
