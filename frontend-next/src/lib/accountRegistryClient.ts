/**
 * Client-side API client registry akun terpadu.
 *
 * Dipakai komponen client (panel admin) yang butuh interaksi langsung:
 * buat akun, ubah label, pasang tautan, hapus baris registry.
 * Autentikasi memakai cookie access token admin yang dibaca `adminFetch`
 * di `@/lib/adminApi.client`.
 */

import { adminFetch } from "@/lib/adminApi.client";
import type {
  ChannelAccount,
  ChannelPlatform,
} from "@/lib/accountRegistryResources";

/**
 * Daftar registry akun (versi browser).
 *
 * Dipakai panel untuk memuat ulang daftarnya sendiri — panel tak bisa
 * memakai `accountRegistryApi` karena berkas itu `server-only`.
 */
export async function getChannelAccounts(): Promise<ChannelAccount[]> {
  const res = await adminFetch<{ data: ChannelAccount[] }>("/accounts");
  return res.data;
}

/** Membuat akun registry manual. */
export async function createChannelAccount(input: {
  platform: ChannelPlatform;
  username: string;
  displayName?: string | null;
  label?: string | null;
  notes?: string | null;
}): Promise<ChannelAccount> {
  const res = await adminFetch<{ data: ChannelAccount }>("/accounts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Mengubah akun registry — termasuk memasang atau melepas tautan. */
export async function updateChannelAccount(
  id: string,
  input: {
    displayName?: string | null;
    label?: string | null;
    notes?: string | null;
    socialAccountId?: string | null;
    automationAccountId?: string | null;
  }
): Promise<ChannelAccount> {
  const res = await adminFetch<{ data: ChannelAccount }>(`/accounts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return res.data;
}

/** Menghapus baris registry. Tabel legacy tetap utuh. */
export async function deleteChannelAccount(id: string): Promise<void> {
  await adminFetch<{ data: { id: string } }>(`/accounts/${id}`, {
    method: "DELETE",
  });
}
