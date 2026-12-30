"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { LogOut, Menu, Sparkles } from "lucide-react";
import { logoutAction } from "@/app/admin/actions";
import { CommandPalette, type CommandItem } from "@/components/admin/CommandPalette";
import { navGroups, type NavGroup } from "@/components/admin/navRegistry";
import { MobileNavDrawer } from "@/components/admin/MobileNavDrawer";
import type { AdminSession } from "@/lib/adminApi";

function NavLinks({
  groups,
  pathname,
  onLinkClick,
  badges = {},
}: {
  groups: NavGroup[];
  pathname: string;
  onLinkClick: () => void;
  /** Angka kecil di kanan menu, mis. jumlah pesan masuk yang belum ditangani. */
  badges?: Record<string, number>;
}) {
  return (
    <>
      {groups.map((group, groupIndex) => (
        <div key={group.label ?? `group-${groupIndex}`} className={groupIndex > 0 ? "pt-4" : undefined}>
          {group.label && (
                  <p className="px-3 pb-1.5 font-accent text-[10px] font-semibold uppercase tracking-[0.22em] text-charcoal-500">
              {group.label}
            </p>
          )}
          <div className="space-y-1">
            {group.items.map((item) => {
              const isActive = item.end ? pathname === item.href : pathname.startsWith(item.href);
              const badge = badges[item.href] ?? 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onLinkClick}
                  aria-current={isActive ? "page" : undefined}
                  className={clsx(
                        "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium uppercase tracking-[0.12em] transition-all",
                        isActive
                          ? "border border-desert-400/20 bg-desert-400/10 text-desert-200 shadow-[0_0_30px_rgba(201,173,130,0.08)]"
                          : "border border-transparent text-charcoal-400 hover:border-white/10 hover:bg-white/[0.03] hover:text-white"
                  )}
                >
                  <item.icon size={17} />
                  <span className="flex-1">{item.label}</span>
                  {badge > 0 && (
                    <span
                      aria-label={`${badge} item baru`}
                      className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-amber-100"
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

export function AdminShell({
  session,
  children,
  badges,
}: {
  session: AdminSession;
  children: ReactNode;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Grup yang seluruh isinya khusus admin ikut disembunyikan agar tak ada judul kosong.
  const visibleGroups: NavGroup[] = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.adminOnly || session.role === "ADMIN"),
    }))
    .filter((group) => group.items.length > 0);
  const closeMobile = () => setMobileOpen(false);

  // Command palette memakai daftar menu yang sama, jadi entri khusus ADMIN
  // otomatis ikut tersaring untuk peran lain.
  // `keywords` ikut diteruskan supaya admin bisa mencari menu lewat istilah
  // lain (mis. "pinjam" untuk "Peminjaman Alat"), sama seperti drawer mobile.
  const commandItems: CommandItem[] = visibleGroups.flatMap((group) =>
    group.items.map((item) => ({
      label: item.label,
      href: item.href,
      group: group.label ?? "Umum",
      keywords: item.keywords,
    }))
  );

  return (
        <div className="admin-theme flex min-h-screen">
          <aside className="hidden w-72 flex-col border-r border-white/10 bg-[#12181B]/90 backdrop-blur-2xl md:flex">
            <div className="flex flex-col gap-2.5 border-b border-white/10 px-6 py-5">
              {/* Logo resmi SANATA — sama persis dengan halaman login
                  (sumber: /brand/sanata-logo-main.png). Bukan SVG buatan,
                  supaya identitas visual di panel dan di form login konsisten.
                  Lockup logo ini rasionya lebar (~4.7:1), jadi diletakkan di
                  baris sendiri — kalau berdampingan dengan teks, exceed lebar
                  sidebar w-72. */}
              <Image
                src="/brand/sanata-logo-main.png"
                alt="SANATA"
                width={200}
                height={43}
                className="h-8 w-auto"
                priority
              />
              <span className="leading-none">
                <span className="block font-display text-xs font-semibold uppercase tracking-[0.24em] text-white">Sanata Admin</span>
                <span className="mt-1 block text-[10px] uppercase tracking-[0.26em] text-charcoal-500">Futuristic Control Hub</span>
              </span>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          <NavLinks groups={visibleGroups} pathname={pathname} onLinkClick={closeMobile} badges={badges} />
        </nav>
            <div className="border-t border-white/10 p-3">
          <form action={logoutAction}>
                <button className="flex w-full items-center gap-3 rounded-2xl border border-transparent px-3 py-2.5 text-sm font-medium uppercase tracking-[0.12em] text-charcoal-400 hover:border-red-400/20 hover:bg-red-500/10 hover:text-red-300">
              <LogOut size={17} />
              Logout
            </button>
          </form>
        </div>
      </aside>

      {/*
       * `min-w-0` WAJIB di kolom ini. Tanpa itu, `min-width: auto` pada
       * flex item membuatnya tak bisa menyusut lebih kecil dari lebar
       * minimum isinya, sehingga tabel/grid lebar di dalam `<main>`
       * (\`min-content\` sebuah `<textarea>` bawaan bisa 400px) malah
       * memaksa seluruh kolom melebar dan memunculkan scroll horizontal
       * di halaman admin versi mobile.
       *
       * `min-w-0` hanya mengizinkan menyusut; pada lebar normal kolom
       * tetap `flex-1` dan mengisi ruang sisa, jadi tata letak desktop
       * tidak berubah sama sekali.
       */}
      <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-center justify-between border-b border-white/10 bg-[#081421]/70 px-6 py-4 backdrop-blur-2xl">
              <button onClick={() => setMobileOpen(true)} className="rounded-2xl border border-white/10 bg-white/[0.04] p-2 text-white md:hidden" aria-label="Buka menu">
            <Menu size={22} />
          </button>
              <div className="flex items-center gap-3">
                <div className="hidden rounded-full border border-desert-400/20 bg-desert-400/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-desert-200 md:block">
                  <Sparkles size={12} className="mr-1 inline-block" />
                  Sanata Ops
            </div>
                <CommandPalette items={commandItems} />
              </div>
              <div className="ml-auto flex items-center gap-3">
                <div className="text-right">
                  <p className="text-sm font-medium text-white">{session.name}</p>
                  <p className="text-xs uppercase tracking-[0.18em] text-charcoal-500">{session.role}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-desert-400/30 bg-desert-400/10 text-sm font-semibold text-desert-200">
              {session.name.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>
            {/*
             * `pb-24` (bukan `p-6 lg:p-8` polos) memberi ruang kosong di
             * bawah konten. Tanpa itu, elemen terakhir halaman — misalnya
             * kartu "Legal" di `/admin/site-content` — berakhir tepat di
             * tepi bawah viewport, dan baris taskbar Windows menutupinya
             * saat halaman digulir sampai habis. Ruang bawah ini memastikan
             * konten terakhir selalu bisa dilihat penuh.
             */}
            <main className="min-w-0 flex-1 px-6 pb-24 pt-6 lg:px-8 lg:pb-28">{children}</main>
      </div>

      {mobileOpen && (
        <MobileNavDrawer
          groups={visibleGroups}
          pathname={pathname}
          onClose={closeMobile}
          badges={badges}
        />
      )}
    </div>
  );
}
