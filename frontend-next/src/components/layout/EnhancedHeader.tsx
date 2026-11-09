"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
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
import { Logo } from "@/components/ui/Logo";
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

export function EnhancedHeader({
  logoUrl,
  logoIconUrl,
  contactLinks = [],
}: {
  logoUrl?: string;
  logoIconUrl?: string;
  /** Tautan kontak (telepon, WhatsApp, email) yang sudah dinormalkan. */
  contactLinks?: ContactLink[];
}) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
    // In a real app, this would also update document.documentElement
  };

  return (
    <>
      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        className={cn(
          "fixed top-0 left-0 right-0 z-50 transition-all duration-300",
          isScrolled
            ? "border-b border-white/10 bg-[#1A1F22]/95 backdrop-blur-2xl"
            : "bg-transparent"
        )}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between lg:h-20">
            {/* Logo */}
            <Logo className="hidden lg:flex" src={logoUrl} />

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
                      className={cn(
                        "flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition",
                        openDropdown === item.dropdownKey
                          ? "bg-white/5 text-white"
                          : "text-charcoal-200 hover:bg-white/5 hover:text-white"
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
                          className="absolute left-1/2 top-full mt-2 w-80 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#12181B] p-2 shadow-xl backdrop-blur-xl"
                        >
                          {item.children.map((child) => (
                            <Link
                              key={child.label}
                              href={child.href ?? "#"}
                              onClick={() => setOpenDropdown(null)}
                              className="block rounded-xl px-3 py-2.5 text-sm text-charcoal-200 transition hover:bg-white/5 hover:text-white"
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
                    className="rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] text-charcoal-200 transition hover:bg-white/5 hover:text-white"
                  >
                    {item.label}
                  </Link>
                )
              )}

              {/* Lainnya dropdown */}
              <div className="relative">
                <button
                  onClick={() => setOpenDropdown(openDropdown === "more" ? null : "more")}
                  className={cn(
                    "flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-medium uppercase tracking-[0.12em] transition",
                    openDropdown === "more"
                      ? "bg-white/5 text-white"
                      : "text-charcoal-200 hover:bg-white/5 hover:text-white"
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
                      className="absolute left-1/2 top-full mt-2 w-48 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#12181B] p-2 shadow-xl backdrop-blur-xl"
                    >
                      {moreNav.map((item) => (
                        <Link
                          key={item.label}
                          href={item.href ?? "#"}
                          onClick={() => setOpenDropdown(null)}
                          className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-charcoal-200 transition hover:bg-white/5 hover:text-white"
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
              <button className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-charcoal-200 transition hover:bg-white/10 hover:text-white">
                <Search size={18} />
              </button>

              {/* Theme toggle */}
              <button
                onClick={toggleTheme}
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
              className="fixed bottom-0 right-0 top-0 z-50 w-80 overflow-y-auto border-l border-white/10 bg-[#1A1F22] p-6 lg:hidden"
            >
              <div className="mb-6 flex items-center justify-between">
                <Logo variant="icon" src={logoIconUrl} />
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
                      className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.12em] text-charcoal-200 transition hover:bg-white/5 hover:text-white"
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
                        className="block rounded-xl px-4 py-3 text-sm font-medium text-charcoal-200 transition hover:bg-white/5 hover:text-white"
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
                      className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium uppercase tracking-[0.12em] text-charcoal-200 transition hover:bg-white/5 hover:text-white"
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
