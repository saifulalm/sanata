import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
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
        <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(201,173,130,0.15),_transparent_28%),radial-gradient(circle_at_80%_18%,_rgba(201,173,130,0.08),_transparent_22%),linear-gradient(180deg,_#12181B_0%,_#0C1012_100%)] px-4 py-24">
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
          {/* Logo resmi SANATA (lockup horizontal, artwork Desert solid) */}
          <Image src="/brand/sanata-logo-main.png" alt="SANATA" width={160} height={34} className="h-9 w-auto" priority />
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
