import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Admin Login",
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;

  return (
        <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(201,173,130,0.15),_transparent_28%),radial-gradient(circle_at_80%_18%,_rgba(239,135,69,0.15),_transparent_22%),linear-gradient(180deg,_#12181B_0%,_#081421_100%)] px-4 py-24">
      <div
            className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
                "linear-gradient(rgba(201,173,130,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(201,173,130,0.3) 1px, transparent 1px)",
              backgroundSize: "72px 72px",
        }}
      />
          <div className="relative w-full max-w-sm rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 shadow-[0_35px_100px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
        <div className="mb-6 flex justify-center">
              <div className="relative h-12 w-12 overflow-hidden rounded-2xl border border-desert-400/30 bg-white/10">
                <div className="absolute inset-0 flex items-center justify-center">
                  <svg width="32" height="32" viewBox="0 0 40 40" className="opacity-80">
                    <rect x="6" y="8" width="14" height="24" rx="1" fill="#C9AD82" opacity="0.3" />
                    <rect x="5" y="8" width="14" height="24" rx="1" fill="none" stroke="#C9AD82" strokeWidth="2" />
                    <rect x="20" y="14" width="14" height="18" rx="1" fill="#C9AD82" opacity="0.3" />
                    <rect x="19" y="14" width="14" height="18" rx="1" fill="none" stroke="#C9AD82" strokeWidth="2" />
                    <circle cx="15" cy="11" r="2" fill="#f59e0b" />
                  </svg>
                </div>
              </div>
        </div>
            <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-[0.28em] text-desert-400">Futuristic Control Access</p>
            <p className="mb-6 text-center text-sm text-charcoal-400">Masuk ke panel admin Sanata Construction</p>

        <LoginForm next={params.next ?? "/admin"} />

            <Link href="/" className="mt-6 block text-center text-xs uppercase tracking-[0.18em] text-charcoal-500 hover:text-desert-400">
          &larr; Kembali ke situs
        </Link>
      </div>
    </div>
  );
}
