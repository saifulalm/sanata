"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  X,
  ChevronDown,
  Sun,
  Moon,
  Search,
  Phone,
  MessageSquare,
  Mail,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/ui/BrandLogo";
import type { ContactIconName, ContactLink } from "@/lib/contactLinks";

/**
 * Pemetaan nama ikon ke komponen, dipakai di sisi client saja.
 *
 * `SiteHeader` (server) hanya mengirim nama ikon; komponennya tidak boleh
 * melewati batas RSC ke client.
 */
const CONTACT_ICONS: Record<ContactIconName, typeof Phone> = {
  phone: Phone,
  whatsapp: MessageSquare,
  email: Mail,
};

interface NavItem {
  label: string;
  href?: string;
  description?: string;
  dropdownKey?: string;
  children?: NavItem[];
}

/** Kunci localStorage untuk pilihan tema situs publik. */
const PUBLIC_THEME_KEY = "public_theme";

type PublicTheme = "dark" | "light";

/**
 * Terapkan tema publik ke dokumen.
 *
 * Mechanismenya `data-theme` di <html> — sama dengan portal klien
 * (`app/client/(app)/layout.tsx`) — BUKAN kelas `dark`. Kelas `dark` milik
 * Tailwind `darkMode: "class"` dan dipakai portal klien sebagai "mode gelap";
 * menyentuhnya di sini akan membalik seluruh varian `dark:` portal.
 *
 * CSS situs publik berada di `globals.css` pada blok
 * `[data-theme="light"] .public-layout`, jadi atribut ini yang mengaktifkan
 * tema terang.
 */
const applyTheme = (next: PublicTheme) => {
  document.documentElement.setAttribute("data-theme", next);
  window.localStorage.setItem(PUBLIC_THEME_KEY, next);
};

const mainNav: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "About Us", href: "/about" },
  {
    label: "Our Services",
    dropdownKey: "services",
    children: [
      {
        label: "SANATA Services",
        href: "/services/sanata",
        description: "Structural, Civil & Sport Facilities Engineering",
      },
      {
        label: "RUMAMESRA Services",
        href: "/services/rumamesra",
        description: "Interior Fit Out & Finishing",
      },
    ],
  },
  { label: "Contact Us", href: "/contact" },
];

const moreNav: NavItem[] = [
  { label: "Projects", href: "/projects" },
  { label: "Proses", href: "/process" },
  { label: "Karier", href: "/career" },
  { label: "Journal", href: "/journal" },
  { label: "Testimonial", href: "/testimonials" },
  { label: "FAQ", href: "/faq" },
  { label: "Gallery", href: "/gallery" },
];

/**
 * Halaman publik yang bisa dicari lewat tombol cari di header.
 *
 * Hanya route yang benar-benar ada di `app/(public)` — supaya hasil pencarian
 * tak pernah membawa pengunjung ke halaman 404.
 */
const SEARCHABLE_PAGES: { label: string; href: string }[] = [
  { label: "About Us", href: "/about" },
  { label: "Layanan SANATA", href: "/services/sanata" },
  { label: "Layanan RUMAMESRA", href: "/services/rumamesra" },
  { label: "Proyek", href: "/projects" },
  { label: "Proses", href: "/process" },
  { label: "Karier", href: "/career" },
  { label: "Journal", href: "/journal" },
  { label: "Testimonial", href: "/testimonials" },
  { label: "FAQ", href: "/faq" },
  { label: "Galeri", href: "/gallery" },
  { label: "Sektor Klien", href: "/clients" },
  { label: "Kontak", href: "/contact" },
];

export function EnhancedHeader({
  logoUrl,
  logoIconUrl,
  rumamesraLogoUrl,
  rumamesraLogoIconUrl,
  contactLinks = [],
}: {
  logoUrl?: string;
  logoIconUrl?: string;
  /** Logo lockup RUMAMESRA dari CMS — dipakai saat halaman berada di wilayah RUMAMESRA. */
  rumamesraLogoUrl?: string;
  /** Logo mark RUMAMESRA dari CMS. */
  rumamesraLogoIconUrl?: string;
  /** Tautan kontak (telepon, WhatsApp, email) yang sudah dinormalkan. */
  contactLinks?: ContactLink[];
}) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [theme, setTheme] = useState<PublicTheme>("dark");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const pathname = usePathname();
  /** Tombol pemicu panel cari — dipakai untuk mengembalikan fokus saat panel ditutup. */
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);

  /**
   * Penanda menu aktif.
   *
   * Route di bawah path aktif (mis. `/services/rumamesra`) juga ikut aktif
   * supaya item induk "Our Services" tetap ditandai saat sedang di submenu.
   */
  const isActive = (href: string) => {
    if (!href || !pathname) return false;
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  /** Aktif bila pathname berada di bawah salah satu child (untuk dropdown "Our Services"). */
  const isActiveGroup = (children?: NavItem[]) =>
    (children ?? []).some((child) => isActive(child.href ?? ""));

  /** Hasil pencarian: pencocokan label, mengabaikan huruf besar-kecil. */
  const searchResults = SEARCHABLE_PAGES.filter((page) =>
    page.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  /** Tutup panel cari dan kembalikan fokus ke tombol pemicunya. */
  const closeSearch = () => {
    setSearchOpen(false);
    setQuery("");
    searchTriggerRef.current?.focus();
  };

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Panel cari bersifat modal, jadi harus bisa ditutup dengan keyboard (Escape).
  useEffect(() => {
    if (!searchOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSearch();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [searchOpen]);

  /**
   * Pulihkan tema pilihan pengunjung saat mount.
   *
   * Hanya BACA localStorage di sini — tidak menulis, supaya efek mount tak
   * mengubah state tersimpan. Penulisan terjadi di `toggleTheme`.
   *
   * Sumber tema, berurutan prioritas:
   *  1. `public_theme` di localStorage — pilihan eksplisit pengunjung;
   *  2. atribut `data-theme` yang sudah ada di `<html>`.
   *
   * Poin (2) penting: router App Router hanya mengganti isi `<body>` saat
   * soft-navigate, jadi atribut yang ditulis portal klien (mis.
   * `data-theme="light"`) ikut terbawa ke situs publik. Tanpa sinkronisasi
   * ini, state React tetap "dark" sementara halaman sudah terang — tombol
   * berlabel "Mode Terang" dan klik pertama tak mengubah tampilan sama
   * sekali.
   *
   * `setTheme` dijadwalkan lewat `queueMicrotask` (pola yang sama dipakai
   * portal klien di `app/client/(app)/layout.tsx`) supaya tidak memicu
   * cascading render saat body efek dieksekusi.
   */
  useEffect(() => {
    const stored = window.localStorage.getItem(PUBLIC_THEME_KEY);
    if (stored === "light" || stored === "dark") {
      document.documentElement.setAttribute("data-theme", stored);
      queueMicrotask(() => {
        setTheme(stored);
      });
      return;
    }

    // Belum ada pilihan tersimpan — ikuti atribut yang sudah ada di <html>.
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") {
      queueMicrotask(() => {
        setTheme(attr);
      });
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      applyTheme(next);
      return next;
    });
  };

  return (
    <>
      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        className={cn(
          "fixed top-0 left-0 right-0 z-50 transition-all duration-300",
          isScrolled
            ? "border-b border-white/10 bg-[var(--public-surface-1)]/95 backdrop-blur-2xl"
            : "bg-transparent"
        )}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between lg:h-20">
            {/* Logo — berganti berkas sesuai brand halaman (SANATA / RUMAMESRA) */}
            <BrandLogo
              className="hidden lg:flex"
              logoUrl={logoUrl}
              logoIconUrl={logoIconUrl}
              rumamesraLogoUrl={rumamesraLogoUrl}
              rumamesraLogoIconUrl={rumamesraLogoIconUrl}
            />

            {/* Desktop Navigation */}
            <nav className="hidden items-center gap-1 lg:flex">
              {mainNav.map((item) =>
                item.children && item.dropdownKey ? (
                  /* Dropdown item (Our Services) */
                  <div key={item.label} className="relative">
                    <button
                      onClick={() =>
                        setOpenDropdown(
                          openDropdown === item.dropdownKey ? null : (item.dropdownKey ?? null)
                        )
                      }
                      aria-current={
                        isActiveGroup(item.children) ? "page" : undefined
                      }
                      className={cn(
                        "flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition",
                        openDropdown === item.dropdownKey
                          ? "bg-white/5 text-white"
                          : "text-charcoal-200 hover:bg-white/5 hover:text-white",
                        isActiveGroup(item.children) &&
                          "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                      )}
                    >
                      {item.label}
                      <ChevronDown
                        size={14}
                        className={cn(
                          "transition-transform duration-200",
                          openDropdown === item.dropdownKey && "rotate-180"
                        )}
                      />
                    </button>

                    <AnimatePresence>
                      {openDropdown === item.dropdownKey && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 10 }}
                          className="absolute left-1/2 top-full mt-2 w-80 -translate-x-1/2 rounded-2xl border border-white/10 bg-[var(--public-surface-2)] p-2 shadow-xl backdrop-blur-xl"
                        >
                          {item.children.map((child) => (
                            <Link
                              key={child.label}
                              href={child.href ?? "#"}
                              onClick={() => setOpenDropdown(null)}
                              aria-current={isActive(child.href ?? "") ? "page" : undefined}
                              className={cn(
                                "block rounded-xl px-3 py-2.5 text-sm transition hover:bg-white/5 hover:text-white",
                                isActive(child.href ?? "")
                                  ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                                  : "text-charcoal-200"
                              )}
                            >
                              <span className="font-medium">{child.label}</span>
                              {child.description && (
                                <span className="mt-0.5 block text-xs leading-5 text-charcoal-400">
                                  {child.description}
                                </span>
                              )}
                            </Link>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ) : (
                  <Link
                    key={item.label}
                    href={item.href ?? "#"}
                    aria-current={isActive(item.href ?? "") ? "page" : undefined}
                    className={cn(
                      "rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition hover:bg-white/5 hover:text-white",
                      isActive(item.href ?? "")
                        ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                        : "text-charcoal-200"
                    )}
                  >
                    {item.label}
                  </Link>
                )
              )}

              {/* Lainnya dropdown */}
              <div className="relative">
                <button
                  onClick={() => setOpenDropdown(openDropdown === "more" ? null : "more")}
                  aria-current={isActiveGroup(moreNav) ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition",
                    openDropdown === "more"
                      ? "bg-white/5 text-white"
                      : "text-charcoal-200 hover:bg-white/5 hover:text-white",
                    // Gaya aktif diletakkan SETELAH kondisi dropdown supaya
                    // kelas pembuka dropdown tak menimpa penanda halaman aktif.
                    isActiveGroup(moreNav) &&
                      "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                  )}
                >
                  Lainnya{" "}
                  <ChevronDown
                    size={14}
                    className={cn(
                      "transition-transform duration-200",
                      openDropdown === "more" && "rotate-180"
                    )}
                  />
                </button>

                <AnimatePresence>
                  {openDropdown === "more" && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="absolute left-1/2 top-full mt-2 w-48 -translate-x-1/2 rounded-2xl border border-white/10 bg-[var(--public-surface-2)] p-2 shadow-xl backdrop-blur-xl"
                    >
                      {moreNav.map((item) => (
                        <Link
                          key={item.label}
                          href={item.href ?? "#"}
                          onClick={() => setOpenDropdown(null)}
                          aria-current={isActive(item.href ?? "") ? "page" : undefined}
                          className={cn(
                            "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition hover:bg-white/5 hover:text-white",
                            isActive(item.href ?? "")
                              ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                              : "text-charcoal-200"
                          )}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </nav>

            {/* Right actions */}
            <div className="flex items-center gap-2">
              {/* Search */}
              <button
                ref={searchTriggerRef}
                onClick={() => setSearchOpen(true)}
                aria-label="Cari halaman"
                aria-haspopup="dialog"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-charcoal-200 transition hover:bg-white/10 hover:text-white"
              >
                <Search size={18} />
              </button>

              {/* Theme toggle */}
              <button
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
                title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
                className="hidden h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-charcoal-200 transition hover:bg-white/10 hover:text-white lg:flex"
              >
                {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              </button>

              {/* CTA Button - SANATA Brand: Desert accent */}
              <Link
                href="/contact"
                className="hidden items-center gap-2 rounded-full border border-desert-400/40 bg-desert-400/15 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-desert-200 transition hover:bg-desert-400/25 lg:flex"
              >
                Konsultasi Gratis
              </Link>

              {/* Mobile menu button */}
              <button
                onClick={() => setMobileOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white lg:hidden"
              >
                <Menu size={20} />
              </button>
            </div>
          </div>
        </div>
      </motion.header>

      {/* Panel pencarian halaman publik */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 px-4 pt-24 backdrop-blur-sm"
            onClick={closeSearch}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Cari halaman"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="w-full max-w-lg rounded-2xl border border-white/10 bg-[var(--public-surface-2)] p-4 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari halaman…"
                aria-label="Kata kunci pencarian"
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none"
              />
              <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto">
                {searchResults.map((page) => (
                  <li key={page.href}>
                    <Link
                      href={page.href}
                      onClick={closeSearch}
                      className="block rounded-xl px-3 py-2.5 text-sm text-charcoal-200 transition hover:bg-white/5 hover:text-white"
                    >
                      {page.label}
                    </Link>
                  </li>
                ))}
                {searchResults.length === 0 && (
                  <li className="px-3 py-2.5 text-sm text-charcoal-400">
                    Halaman tidak ditemukan.
                  </li>
                )}
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile menu */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm lg:hidden"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="fixed bottom-0 right-0 top-0 z-50 w-80 overflow-y-auto border-l border-white/10 bg-[var(--public-surface-1)] p-6 lg:hidden"
            >
              <div className="mb-6 flex items-center justify-between">
                <BrandLogo
                  variant="icon"
                  logoUrl={logoUrl}
                  logoIconUrl={logoIconUrl}
                  rumamesraLogoUrl={rumamesraLogoUrl}
                  rumamesraLogoIconUrl={rumamesraLogoIconUrl}
                />
                <button
                  onClick={() => setMobileOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white"
                >
                  <X size={20} />
                </button>
              </div>

              <nav className="space-y-1">
                {mainNav
                  .filter((item) => !item.children)
                  .map((item) => (
                    <Link
                      key={item.label}
                      href={item.href ?? "#"}
                      onClick={() => setMobileOpen(false)}
                      aria-current={isActive(item.href ?? "") ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.12em] transition hover:bg-white/5 hover:text-white",
                        isActive(item.href ?? "")
                          ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                          : "text-charcoal-200"
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}

                {/* Our Services (expanded) */}
                <div className="border-t border-white/10 pt-4">
                  <p className="mb-2 px-4 text-[10px] uppercase tracking-[0.2em] text-charcoal-500">
                    Our Services
                  </p>
                  {(mainNav.find((item) => item.dropdownKey === "services")?.children ?? []).map(
                    (item) => (
                      <Link
                        key={item.label}
                        href={item.href ?? "#"}
                        onClick={() => setMobileOpen(false)}
                        aria-current={isActive(item.href ?? "") ? "page" : undefined}
                        className={cn(
                          "block rounded-xl px-4 py-3 text-sm font-medium transition hover:bg-white/5 hover:text-white",
                          isActive(item.href ?? "")
                            ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                            : "text-charcoal-200"
                        )}
                      >
                        {item.label}
                        {item.description && (
                          <span className="mt-0.5 block text-xs leading-5 text-charcoal-400">
                            {item.description}
                          </span>
                        )}
                      </Link>
                    )
                  )}
                </div>

                <div className="border-t border-white/10 pt-4">
                  <p className="mb-2 px-4 text-[10px] uppercase tracking-[0.2em] text-charcoal-500">
                    Lainnya
                  </p>
                  {moreNav.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href ?? "#"}
                      onClick={() => setMobileOpen(false)}
                      aria-current={isActive(item.href ?? "") ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.12em] transition hover:bg-white/5 hover:text-white",
                        isActive(item.href ?? "")
                          ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
                          : "text-charcoal-200"
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </nav>

              <div className="mt-8 space-y-3">
                {/* SANATA Brand: Desert CTA */}
                <Link
                  href="/contact"
                  onClick={() => setMobileOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-desert-400/40 bg-desert-400/15 px-5 py-3 text-sm font-semibold uppercase tracking-[0.16em] text-desert-200"
                >
                  Konsultasi Gratis
                </Link>
                <button
                  onClick={toggleTheme}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-3 text-sm font-medium uppercase tracking-[0.12em] text-charcoal-200"
                >
                  {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                  {theme === "dark" ? "Mode Terang" : "Mode Gelap"}
                </button>
              </div>

              {/* Contact info — dibaca dari CMS agar nomor dan email selalu
                                sesuai dengan data terbaru yang diisi admin. */}
                            <div className="mt-8 border-t border-white/10 pt-6">
                              <p className="mb-3 px-4 text-[10px] uppercase tracking-[0.2em] text-charcoal-500">
                                Hubungi Kami
                              </p>
                              <div className="space-y-3 px-4">
                                {contactLinks.map((link) => (
                                  <a
                                    key={link.label}
                                    href={link.href}
                                    target={link.external ? "_blank" : undefined}
                                    rel={link.external ? "noopener noreferrer" : undefined}
                                    className="flex items-center gap-3 text-sm text-charcoal-200 transition hover:text-desert-300"
                                  >
                                    {link.icon && (() => {
                                      const Icon = CONTACT_ICONS[link.icon];
                                      return Icon ? <Icon size={16} className="text-desert-400" /> : null;
                                    })()}
                                    {link.value}
                                  </a>
                                ))}
                              </div>
                            </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
