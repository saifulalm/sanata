"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronDown, Search, X } from "lucide-react";
import { searchNav, type NavGroup, type NavItem } from "./navRegistry";

/**
 * Drawer navigasi untuk layar sempit (di bawah breakpoint `md`).
 *
 * Berbeda dari sidebar desktop, drawer ini menambahkan dua hal yang
 * dibutuhkan di layar kecil:
 *
 * 1. **Pencarian** — memakai `searchNav()` dari `navRegistry`, jadi daftar
 *    yang bisa dicari selalu identik dengan menu sidebar. Tanpa ini, admin
 *    di ponsel harus menggulir 45 entri untuk menemukan satu halaman.
 * 2. **Accordion per grup** — grup bisa dilipat agar layar tidak penuh
 *    teks. Grup pertama yang memuat hasil pencarian otomatis terbuka.
 */
export function MobileNavDrawer({
  groups,
  pathname,
  onClose,
  badges = {},
}: {
  groups: NavGroup[];
  pathname: string;
  onClose: () => void;
  /** Angka kecil di kanan menu, mis. jumlah pesan masuk yang belum ditangani. */
  badges?: Record<string, number>;
}) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // Groupe yang cocok dengan pencarian. Query kosong = semua grup.
  const filteredGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return groups;
    const matched = new Set(searchNav(needle).map((item) => item.href));
    return groups
      .map((group) => ({ ...group, items: group.items.filter((item) => matched.has(item.href)) }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  const searching = query.trim().length > 0;

  return (
    <div className="fixed inset-0 z-50 flex md:hidden">
      <div className="flex w-[min(20rem,88vw)] flex-col border-r border-line bg-surface-base/95 backdrop-blur-2xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="font-accent text-[10px] font-semibold uppercase tracking-[0.24em] text-ink-faint">
            Navigasi
          </p>
          <button
            onClick={onClose}
            className="rounded-xl border border-line bg-white/[0.04] p-1.5 text-ink-muted"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-3 pt-3">
          <label className="relative block">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari menu…"
              aria-label="Cari menu"
              className="w-full rounded-xl border border-line bg-surface-sunken py-2 pl-9 pr-3 text-sm text-ink-strong placeholder:text-ink-faint focus:border-desert-400/40 focus:outline-none"
            />
          </label>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {filteredGroups.map((group, groupIndex) => {
            const groupKey = group.label ?? `group-${groupIndex}`;
            // Saat ada pencarian, grup otomatis terbuka supaya hasil terlihat.
            const isOpen = searching ? true : !collapsed[groupKey];
            return (
              <div key={groupKey}>
                {group.label && (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }))
                    }
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left font-accent text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-faint hover:text-ink-muted"
                  >
                    {group.label}
                    <ChevronDown
                      size={14}
                      className={clsx("transition-transform", !isOpen && "-rotate-90")}
                    />
                  </button>
                )}
                {isOpen && (
                  <div className="space-y-1 pb-2">
                    {group.items.map((item) => (
                      <MobileNavLink
                        key={item.href}
                        item={item}
                        pathname={pathname}
                        badge={badges[item.href] ?? 0}
                        onClose={onClose}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {filteredGroups.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-ink-faint">
              Tidak ada menu yang cocok dengan &ldquo;{query}&rdquo;.
            </p>
          )}
        </nav>
      </div>
      <div className="flex-1 bg-black/40" onClick={onClose} />
    </div>
  );
}

/** Satu baris menu di dalam drawer. */
function MobileNavLink({
  item,
  pathname,
  badge,
  onClose,
}: {
  item: NavItem;
  pathname: string;
  badge: number;
  onClose: () => void;
}) {
  const isActive = item.end ? pathname === item.href : pathname.startsWith(item.href);
  return (
    <Link
      href={item.href}
      onClick={onClose}
      aria-current={isActive ? "page" : undefined}
      className={clsx(
        "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-all",
        isActive
          ? "border border-desert-400/20 bg-desert-400/10 text-desert-200"
          : "border border-transparent text-ink-muted hover:border-line hover:bg-white/[0.03] hover:text-ink-strong"
      )}
    >
      <item.icon size={16} />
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
}
