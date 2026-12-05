"use client";

import { CashAdvanceBoard } from "../../../cash-advances/CashAdvanceBoard";
import type { CashAdvance } from "@/lib/cashAdvance";

/**
 * Pembungkus papan DBM untuk halaman per-proyek.
 *
 * Papan global dan papan per-proyek memakai komponen yang sama, tapi
 * perbedaannya bukan pada daftar DBM-nya melainkan pada konteksnya. Di
 * halaman per-proyek ada RAB induk yang sudah diketahui, jadi papan
 * selalu menerima `rabId` dan `contractValue` — dua hal yang dibutuhkan
 * untuk membuat DBM baru dan menghitung pratinjau nominalnya.
 */
export function CashAdvanceProjectBoard({
  rabId,
  contractValue,
  advances,
  canDecide,
  currentUserId,
}: {
  rabId: string;
  /** Nilai kontrak (sebelum PPN) sebagai dasar persentase DBM. */
  contractValue: string;
  advances: CashAdvance[];
  canDecide: boolean;
  /** Id user pemakai yang sedang melihat papan ini. */
  currentUserId?: string;
}) {
  return (
    <CashAdvanceBoard
      advances={advances}
      rabId={rabId}
      contractValue={contractValue}
      canDecide={canDecide}
      currentUserId={currentUserId}
    />
  );
}
