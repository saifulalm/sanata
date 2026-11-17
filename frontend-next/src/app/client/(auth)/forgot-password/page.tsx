"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { requestPasswordReset } from "@/lib/clientPortal";
import { Mail, AlertCircle, CheckCircle2, Loader2, ArrowLeft } from "lucide-react";

/**
 * Halaman lupa kata sandi portal klien.
 *
 * Tema mengikuti halaman login (Charcoal + Desert).
 *
 * Catatan keamanan: pesan SUKSES selalu sama apakah email terdaftar atau
 * tidak — supaya halaman ini tidak bisa dipakai untuk menebak email yang
 * punya akun (email enumeration).
 */
export default function ClientForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isSent, setIsSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError("");
      setLoading(true);

      try {
        const result = await requestPasswordReset(email.trim());
        if (!result.success) {
          setError(result.message || "Gagal mengirim permintaan reset password.");
          return;
        }

        // Selalu tampilkan pesan generik — bukan berbeda untuk email
        // terdaftar vs tidak terdaftar.
        setIsSent(true);
      } catch {
        setError("Terjadi gangguan koneksi. Silakan coba lagi.");
      } finally {
        setLoading(false);
      }
    },
    [email]
  );

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(201,173,130,0.15),_transparent_28%),radial-gradient(circle_at_80%_18%,_rgba(201,173,130,0.08),_transparent_22%),linear-gradient(180deg,_#12181B_0%,_#0C1012_100%)] px-4 py-16">
      <div className="relative w-full max-w-sm">
        <div className="absolute -inset-1 rounded-[2rem] bg-desert-400/5 blur-xl" />

        <div className="relative rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_35px_80px_rgba(0,0,0,0.4)] backdrop-blur-2xl">
          <div className="mb-6 flex justify-center">
            <Image
              src="/brand/sanata-logo-main.png"
              alt="SANATA"
              width={160}
              height={34}
              className="h-9 w-auto"
              priority
            />
          </div>

          <p className="mb-2 text-center font-accent text-[11px] font-semibold uppercase tracking-[0.28em] text-desert-400">
            Portal Klien
          </p>
          <p className="mb-6 text-center text-sm text-charcoal-300">
            Atur ulang kata sandi akun Anda
          </p>

          {isSent ? (
            <>
              <div className="mb-5 flex items-start gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <p className="text-sm text-emerald-200">
                  Jika email terdaftar, kami telah mengirimkan link reset ke
                  email Anda. Silakan periksa kotak masuk (dan spam).
                </p>
              </div>

              <Link
                href="/client/login"
                className="w-full rounded-full border border-desert-400/35 bg-desert-400/10 px-6 py-3 text-center text-sm font-semibold uppercase tracking-[0.2em] text-desert-300 transition-all hover:bg-desert-400/20"
              >
                Kembali ke halaman masuk
              </Link>
            </>
          ) : (
            <>
              {error && (
                <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-400/20 bg-red-500/10 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <p className="text-sm text-red-300">{error}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.15em] text-charcoal-400">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@perusahaan.com"
                      required
                      autoComplete="email"
                      disabled={loading}
                      className="w-full rounded-2xl border border-desert-400/15 bg-white/[0.04] pl-12 pr-4 py-3.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400 focus:outline-none focus:ring-2 focus:ring-desert-400/20 disabled:opacity-60"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-full border border-desert-400/35 bg-desert-400/10 px-6 py-3 text-sm font-semibold uppercase tracking-[0.2em] text-desert-300 transition-all hover:bg-desert-400/20 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Memproses...
                    </span>
                  ) : (
                    "Kirim link reset"
                  )}
                </button>
              </form>

              <Link
                href="/client/login"
                className="mt-6 flex items-center justify-center gap-2 text-xs uppercase tracking-[0.18em] text-charcoal-400 transition-colors hover:text-desert-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali ke halaman masuk
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
