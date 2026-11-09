"use client";

import React from "react";
import type { ReactNode } from "react";
import clsx from "clsx";
import Link from "next/link";

/**
 * Primitif UI dasar.
 *
 * Seluruh situs (publik, admin, portal klien) memakai tema gelap brand
 * SANATA — charcoal sebagai dasar dan desert sebagai aksen. Karena itu
 * primitif di sini tidak memakai palet terang bawaan Tailwind (bg-white,
 * text-gray-900); semua warna diselaraskan ke token charcoal/desert agar
 * tidak ada permukaan putih yang menusuk di tengah panel gelap.
 */

type ButtonVariant = "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
type ButtonSize = "default" | "sm" | "lg" | "icon";

const buttonVariants: Record<ButtonVariant, string> = {
  default:
    "border border-desert-400/30 bg-desert-400/15 text-desert-100 hover:border-desert-400/50 hover:bg-desert-400/25",
  secondary:
    "border border-white/10 bg-charcoal-700/60 text-charcoal-100 hover:bg-charcoal-700",
  outline:
    "border border-white/15 bg-transparent text-charcoal-200 hover:border-desert-400/40 hover:bg-white/[0.04] hover:text-white",
  ghost:
    "border border-transparent bg-transparent text-charcoal-400 hover:bg-white/[0.05] hover:text-charcoal-100",
  destructive:
    "border border-red-400/25 bg-red-500/10 text-red-200 hover:bg-red-500/20",
  link: "text-desert-300 underline-offset-4 hover:text-desert-200 hover:underline",
};

const buttonSizes: Record<ButtonSize, string> = {
  default: "px-4 py-2 text-sm",
  sm: "px-3 py-1.5 text-xs",
  lg: "px-6 py-3 text-base",
  icon: "p-2",
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  href?: string;
  children: ReactNode;
}

export function Button({ variant = "default", size = "default", className = "", href, children, ...props }: ButtonProps) {
  const cls = clsx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-desert-400/30 focus:ring-offset-2 focus:ring-offset-charcoal-900 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
    buttonVariants[variant],
    buttonSizes[size],
    className
  );
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button className={cls} {...props}>{children}</button>;
}

export function Input({ className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={clsx(
        "flex h-10 w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2 text-sm text-charcoal-100 placeholder:text-charcoal-500 transition focus:border-desert-400/40 focus:outline-none focus:ring-1 focus:ring-desert-400/20 disabled:cursor-not-allowed disabled:bg-charcoal-900",
        className
      )}
      {...props}
    />
  );
}

export function Label({ className = "", ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={clsx("text-sm font-medium text-charcoal-200", className)} {...props} />;
}

export function Textarea({ className = "", ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={clsx(
        "w-full min-h-[80px] rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2 text-sm text-charcoal-100 placeholder:text-charcoal-500 transition focus:border-desert-400/40 focus:outline-none focus:ring-1 focus:ring-desert-400/20 disabled:cursor-not-allowed disabled:bg-charcoal-900",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={clsx(
        "w-full rounded-xl border border-white/10 bg-charcoal-900 px-3 py-2 text-sm text-charcoal-100 transition focus:border-desert-400/40 focus:outline-none focus:ring-1 focus:ring-desert-400/20 disabled:cursor-not-allowed disabled:bg-charcoal-900",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/**
 * Badge dengan dua mode nada:
 * - Dark (default): untuk latar gelap (konten admin, panel situs publik)
 * - Light: untuk bidang yang benar-benar berlatar putih (mis. dokumen cetak)
 */
type BadgeTone = "neutral" | "success" | "warning" | "destructive" | "info" | "gold" | "default";

/** Nada untuk latar gelap — dasar admin dan situs publik. */
const badgeTonesDark: Record<BadgeTone, string> = {
  neutral: "bg-white/10 text-charcoal-200 border-white/15",
  success: "bg-emerald-400/15 text-emerald-100 border-emerald-300/35",
  warning: "bg-amber-400/15 text-amber-100 border-amber-300/35",
  destructive: "bg-red-400/15 text-red-100 border-red-300/35",
  info: "bg-desert-400/15 text-desert-100 border-desert-300/35",
  gold: "bg-desert-400/15 text-desert-100 border-desert-300/35",
  default: "bg-white/10 text-charcoal-200 border-white/15",
};

/** Nada untuk bidang berlatar putih (halaman cetak). */
const badgeTonesLight: Record<BadgeTone, string> = {
  neutral: "bg-gray-100 text-gray-700 border-gray-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  destructive: "bg-red-50 text-red-700 border-red-200",
  info: "bg-blue-50 text-blue-700 border-blue-200",
  gold: "bg-amber-50 text-amber-700 border-amber-200",
  default: "bg-gray-100 text-gray-800 border-gray-200",
};

interface BadgeProps {
  tone?: BadgeTone;
  /**>true untuk bidang berlatar putih; default false (latar gelap). */
  light?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({ tone = "default", light = false, className = "", children }: BadgeProps) {
  const tones = light ? badgeTonesLight : badgeTonesDark;
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={clsx(
        "rounded-2xl border border-white/10 bg-charcoal-800/80 shadow-[0_18px_50px_rgba(2,6,23,0.28)]",
        className
      )}
    >
      {children}
    </div>
  );
}
export function CardHeader({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={clsx("px-6 py-4 border-b border-white/[0.07]", className)}>{children}</div>;
}
export function CardTitle({ className = "", children }: { className?: string; children: ReactNode }) {
  return <h3 className={clsx("text-lg font-semibold text-charcoal-50", className)}>{children}</h3>;
}
export function CardDescription({ className = "", children }: { className?: string; children?: ReactNode }) {
  return <p className={clsx("mt-1 text-sm text-charcoal-400", className)}>{children}</p>;
}
export function CardContent({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={clsx("px-6 py-4", className)}>{children}</div>;
}

export function Table({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={clsx("w-full overflow-auto", className)}>
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}
export function TableHeader({ className = "", children }: { className?: string; children: ReactNode }) {
  return <thead className={clsx("bg-charcoal-800/60", className)}>{children}</thead>;
}
export function TableBody({ className = "", children }: { className?: string; children: ReactNode }) {
  return <tbody className={clsx("divide-y divide-white/[0.05]", className)}>{children}</tbody>;
}
export function TableRow({ className = "", children }: { className?: string; children: ReactNode }) {
  return <tr className={clsx("transition hover:bg-charcoal-700/30", className)}>{children}</tr>;
}
export function TableHead({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <th
      className={clsx(
        "px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-400",
        className
      )}
    >
      {children}
    </th>
  );
}
export function TableCell({ className = "", children }: { className?: string; children: ReactNode }) {
  return <td className={clsx("px-4 py-2 text-charcoal-200", className)}>{children}</td>;
}
