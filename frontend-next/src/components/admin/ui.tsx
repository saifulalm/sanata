import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Primitif tampilan panel admin - Dark Theme (charcoal-*)
 * Menggunakan charcoal-800/900 sebagai base dengan desert-400 sebagai accent
 *
 * Warna permukaan, garis, dan teks memakai TOKEN SEMANTIK dari blok
 * `@theme` di `src/app/globals.css` (`surface-*`, `line*`, `ink*`).
 * JANGAN menulis hex literal warna charcoal di sini — supaya ada satu
 * sumber token dan redesign cukup menyentuh satu file.
 */

export const PANEL_SURFACE =
  "rounded-2xl border border-line bg-surface-base/80 backdrop-blur-xl shadow-[0_18px_50px_rgba(2,6,23,0.28)]";

export const inputClass =
  "w-full rounded-xl border border-line bg-surface-sunken/80 px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-ink-faint transition focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10";

export const selectClass =
  "w-full rounded-xl border border-line bg-surface-sunken px-3.5 py-2.5 text-sm text-ink-strong transition focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10";

export const textareaClass = `${inputClass} min-h-[96px] leading-relaxed`;

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "border-desert-400/30 bg-desert-400/15 text-desert-200 hover:bg-desert-400/25 hover:border-desert-400/50",
  secondary: "border-white/10 bg-charcoal-700/60 text-charcoal-100 hover:bg-charcoal-700",
  ghost: "border-transparent bg-transparent text-charcoal-400 hover:bg-charcoal-700/50 hover:text-charcoal-100",
  danger: "border-red-400/25 bg-red-500/10 text-red-200 hover:bg-red-500/20",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "gap-1.5 px-3 py-1.5 text-xs",
  md: "gap-2 px-4 py-2.5 text-sm",
};

/** Kelas tombol dipakai lewat `className` agar bisa dipasang di `button`, `a`, maupun `Link`. */
export function btn(variant: ButtonVariant = "secondary", size: ButtonSize = "md") {
  return `inline-flex items-center justify-center rounded-full border font-semibold uppercase tracking-[0.14em] transition disabled:cursor-not-allowed disabled:opacity-55 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]}`;
}

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "border-line bg-surface-raised/60 text-ink-muted",
  success: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200",
  warning: "border-amber-400/25 bg-amber-500/12 text-amber-200",
  danger: "border-red-400/25 bg-red-500/12 text-red-200",
  info: "border-desert-400/25 bg-desert-400/12 text-desert-200",
};

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${BADGE_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.24em] text-desert-200/70">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display-heading text-2xl tracking-tight text-charcoal-50">{title}</h1>
        {description && <p className="mt-1 text-sm text-charcoal-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className = "",
  bodyClassName = "",
  padded = true,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Dimatikan bila isinya tabel yang menempel ke tepi panel. */
  padded?: boolean;
}) {
  const hasHeader = Boolean(title || actions || description);

  return (
    /*
     * `min-w-0` WAJIB di elemen terluar panel. Tanpa itu, panel yang
     * dipakai sebagai item grid punya `min-width: auto` dan tak boleh
     * menyusut lebih kecil dari lebar minimum isinya — sehingga satu
     * baris lebar di dalamnya (mis. daftar dengan nilai rupiah yang
     * panjang) memaksa seluruh panel melebar, dan di layar sempit
     * memunculkan scroll horizontal di halaman.
     *
     * `min-w-0` hanya mengizinkan menyusut; pada lebar normal panel
     * tetap mengikuti lebar kolomnya, jadi tata letak desktop tidak
     * berubah sama sekali.
     */
    <section className={`${PANEL_SURFACE} min-w-0 ${className}`}>
      {hasHeader && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-charcoal-50">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-charcoal-400">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`${padded ? "p-5" : ""} ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-charcoal-800/50 p-2.5">
      {children}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-charcoal-800/40 px-6 py-14 text-center">
      {icon && (
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-charcoal-700/50 text-charcoal-400">
          {icon}
        </span>
      )}
      <div>
        <p className="text-sm font-medium text-charcoal-100">{title}</p>
        {description && <p className="mt-1 max-w-sm text-sm text-charcoal-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Wrapper for tables that provides horizontal scroll.
 * Uses a div wrapper to allow horizontal scrolling on small screens.
 * Children should include the full table element.
 */
export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="group relative overflow-x-auto rounded-xl border border-white/10">
      {children}
      <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-charcoal-900/70 to-transparent opacity-0 transition-opacity group-hover:opacity-100 sm:hidden" />
    </div>
  );
}

export function Th({
  children,
  className = "",
  colSpan,
}: {
  children?: ReactNode;
  className?: string;
  colSpan?: number;
}) {
  return (
    <th
      colSpan={colSpan}
      className={`whitespace-nowrap border-b border-white/[0.07] bg-charcoal-800/60 px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-400 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className = "",
  colSpan,
}: {
  children?: ReactNode;
  className?: string;
  colSpan?: number;
}) {
  return (
    <td colSpan={colSpan} className={`border-b border-white/[0.05] px-4 py-3 align-middle text-charcoal-200 ${className}`}>
      {children}
    </td>
  );
}

export function Tr({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <tr className={`transition hover:bg-charcoal-700/30 ${className}`}>{children}</tr>;
}

/** Baris ringkas "label → nilai" untuk daftar di dashboard. */
export function ListRow({
  href,
  primary,
  secondary,
  trailing,
}: {
  href?: string;
  primary: ReactNode;
  secondary?: ReactNode;
  trailing?: ReactNode;
}) {
  const body = (
    <div className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition hover:bg-charcoal-700/40">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-charcoal-100">{primary}</p>
        {secondary && <p className="mt-0.5 truncate text-xs text-charcoal-500">{secondary}</p>}
      </div>
      {trailing && <div className="shrink-0 text-xs text-charcoal-400">{trailing}</div>}
    </div>
  );

  return href ? (
    <Link href={href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}
