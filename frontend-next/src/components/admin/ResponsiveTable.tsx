"use client";

import type { ReactNode } from "react";
import clsx from "clsx";

/**
 * Definisi kolom untuk tabel responsif.
 *
 * `primary` menandai kolom yang jadi judul kartu di layar sempit — biasanya
 * kolom identitas (nama proyek, nama material, nama akun). Tanpa penanda
 * itu, kartu di ponsel hanya jadi tumpukan nilai tanpa konteks.
 */
export interface ResponsiveColumn<T> {
  key: string;
  header: ReactNode;
  /** Render isi sel di tabel (md ke atas). */
  render: (row: T) => ReactNode;
  /** Render label+ nilai di kartu (di bawah md). Kalau kosong, kolom disembunyikan. */
  mobileLabel?: ReactNode;
  /** Judul kartu = nilai kolom ini. */
  primary?: boolean;
  /** Perataan kolom di tabel. */
  align?: "left" | "right" | "center";
  className?: string;
  /**
   * Kolom ini memakai lebar penuh di layout kartu.
   *
   * Dipakai untuk baris tombol aksi: di tabel, tombol aksi ditumpuk
   * horizontal di kolom paling kanan; di kartu, area aksinya dibuat selebar
   * kartu agar tombol tetap mudah diklik tanpa scroll horizontal.
   */
  mobileFullWidth?: boolean;
}

/**
 * Tabel yang berubah menjadi daftar kartu di layar sempit.
 *
 * Masalah yang diselesaikan: tabel admin punya 7–9 kolom. Di ponsel
 * (375px) tabel memaksa scroll horizontal buta — kolom kanan terpotong dan
 * admin tak bisa membaca status/aksi tanpa sangat menggulir.
 *
 * Solusi: di bawah breakpoint `md`, tabel dirender sebagai kartu — setiap
 * baris jadi satu kartu, kolom `primary` jadi judul, kolom lain jadi baris
 * "label: nilai". Di `md` ke atas, tampilan tabel biasa yang dipakai.
 */
export function ResponsiveTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyState,
  className,
  ariaLabel,
}: {
  columns: ResponsiveColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyState?: ReactNode;
  className?: string;
  /** Label aksesibilitas tabel (dibaca screen reader). */
  ariaLabel?: string;
}) {
  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  const primaryColumn = columns.find((column) => column.primary) ?? columns[0];

  return (
    <div className={className}>
      {/* Tabel penuh — layar md ke atas. */}
      <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
        <table className="w-full border-collapse text-sm" aria-label={ariaLabel}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  className={clsx(
                    "whitespace-nowrap border-b border-line-soft bg-surface-sunken px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted",
                    column.align === "right" && "text-right",
                    column.align === "center" && "text-center",
                    !column.align && "text-left",
                    column.className
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={clsx(
                  "transition hover:bg-surface-raised/50",
                  onRowClick && "cursor-pointer"
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={clsx(
                      "border-b border-line-soft px-4 py-3 align-middle text-ink",
                      column.align === "right" && "text-right",
                      column.align === "center" && "text-center",
                      column.className
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Kartu — layar di bawah md. */}
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <div
            key={rowKey(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={clsx(
              "rounded-2xl border border-line bg-surface-base/80 p-4",
              onRowClick && "cursor-pointer"
            )}
          >
            <div className="text-sm font-medium text-ink-strong">
              {primaryColumn.render(row)}
            </div>
            <dl className="mt-3 space-y-2">
              {columns
                .filter((column) => column.key !== primaryColumn.key && column.mobileLabel)
                .map((column) => (
                  <div
                    key={column.key}
                    className={clsx(
                      "flex items-start justify-between gap-3 text-sm",
                      column.mobileFullWidth && "flex-col items-stretch gap-1.5"
                    )}
                  >
                    <dt className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                      {column.mobileLabel}
                    </dt>
                    <dd
                      className={clsx(
                        "min-w-0 text-right text-ink",
                        column.mobileFullWidth && "w-full text-left"
                      )}
                    >
                      {column.render(row)}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
