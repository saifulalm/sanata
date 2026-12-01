/**
 * Pembuat outcome sumber.
 *
 * `ProjectSourceOutcome` adalah union diskriminan: `message` WAJIB ada
 * saat status bukan "OK". Tanpa helper ini, tiap pemanggil harus
 * menulis percabangan manual — dan salah satu cabang pasti lupa
 * kondisional, sehingga `tsc` menolak.
 */

import type {
  ProjectSourceOutcome,
  ProjectSourceStatus,
} from "@/services/projectMonitor/types";

/** Dasar outcome — field yang selalu ada. */
export interface OutcomeBase {
  label: string;
  platform: string;
  itemCount: number;
}

/**
 * Membuat outcome dengan `message` yang dijamin ada saat status non-OK.
 *
 * `message` pada status "OK" bersifat opsional — dipakai untuk
 * mencatat warning parsial (mis. sebagian request gagal tapi sumber
 * tetap menghasilkan item).
 */
export function makeOutcome(
  base: OutcomeBase,
  status: ProjectSourceStatus,
  message?: string
): ProjectSourceOutcome {
  if (status === "OK") {
    return message
      ? { ...base, status, message }
      : { ...base, status };
  }

  return {
    ...base,
    status,
    message: message ?? "Status sumber tidak diketahui.",
  };
}
