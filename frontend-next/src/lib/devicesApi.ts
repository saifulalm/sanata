/**
 * Server-side API client untuk halaman "Perangkat Tertaut".
 *
 * Tiga kelompok data yang disatukan di satu halaman:
 *
 * 1. **Kredensial API** — rahasia layanan pihak ketiga (asisten virtual AI,
 *    gateway WhatsApp, email). Disimpan terenkripsi di server; nilai penuh
 *    tidak pernah sampai ke klien.
 * 2. **Perangkat WhatsApp** — koneksi OpenWA yang dibuat lewat
 *    `quick-connect` lalu ditautkan dengan memindai QR.
 * 3. **Akun media sosial** — Instagram / Threads / Facebook.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";

export type ApiCredentialProvider =
  | "AI"
  | "WHATSAPP_GATEWAY"
  | "EMAIL"
  | "META_WEBHOOK"
  | "TELEGRAM_WEBHOOK"
  | "OTHER";

/**
 * Slot kredensial yang dikenali server.
 *
 * Slot mengikat sebuah kredensial ke lokasi fungsional spesifik, mis.
 * `ai.primary`. Server membacanya lewat resolver terpusat dan selalu
 * mengutamakan kredensial panel di atas environment.
 */
export type ApiCredentialKey =
  | "ai.primary"
  | "openwa.api_key"
  | "openwa.webhook_secret"
  | "smtp.password"
  | "meta.app_secret"
  | "meta.verify_token"
  | "telegram.webhook_secret";

export interface ApiCredential {
  id: string;
  provider: ApiCredentialProvider;
  /** Slot yang dipegang kredensial ini. Null bila tidak terikat. */
  key: string | null;
  label: string;
  /** Bentuk tersamar, mis. `sk-****xy`. Nilai penuh tidak pernah dikirim. */
  maskedSecret: string | null;
  baseUrl: string | null;
  model: string | null;
  notes: string | null;
  isEnabled: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiCredentialInput {
  provider: ApiCredentialProvider;
  /** Slot yang dipegang kredensial ini. Null berarti tidak terikat. */
  key?: ApiCredentialKey | null;
  label: string;
  secret: string;
  baseUrl?: string | null;
  model?: string | null;
  notes?: string | null;
  isEnabled?: boolean;
}

/**
 * Status konfigurasi sebuah slot kredensial.
 *
 * Menjelaskan ke admin apakah slot itu terisi dan dari mana asalnya —
 * "panel" (kredensial yang disimpan di sini) atau "environment" (nilai
 * cadangan di `backend/.env`). Nilai rahasia sendiri tidak pernah dikirim.
 */
export interface CredentialSlotStatus {
  slot: ApiCredentialKey;
  label: string;
  hint: string;
  provider: ApiCredentialProvider;
  /** Nama variabel environment yang jadi cadangan untuk slot ini. */
  envVars: string[];
  configured: boolean;
  source: "panel" | "environment" | "none";
}

export async function getApiCredentials(params?: {
  provider?: ApiCredentialProvider;
  search?: string;
  isEnabled?: boolean;
}): Promise<ApiCredential[]> {
  const qs = new URLSearchParams();
  if (params?.provider) qs.set("provider", params.provider);
  if (params?.search) qs.set("search", params.search);
  if (params?.isEnabled !== undefined) qs.set("isEnabled", String(params.isEnabled));

  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await adminFetch<{ data: ApiCredential[] }>(`/api-credentials${suffix}`);
  return res.data;
}

export async function createApiCredential(input: ApiCredentialInput): Promise<ApiCredential> {
  const res = await adminFetch<{ data: ApiCredential }>("/api-credentials", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateApiCredential(
  id: string,
  input: Partial<ApiCredentialInput>
): Promise<ApiCredential> {
  const res = await adminFetch<{ data: ApiCredential }>(`/api-credentials/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function deleteApiCredential(id: string): Promise<{ id: string }> {
  const res = await adminFetch<{ data: { id: string } }>(`/api-credentials/${id}`, {
    method: "DELETE",
  });
  return res.data;
}

/**
 * Status konfigurasi seluruh slot kredensial.
 *
 * Dipakai panel untuk menjelaskan ke admin dari mana nilai kredensial aktif
 * berasal — panel admin atau environment server.
 */
export async function getCredentialSlotStatus(): Promise<CredentialSlotStatus[]> {
  const res = await adminFetch<{ data: CredentialSlotStatus[] }>(
    "/api-credentials/status"
  );
  return res.data;
}
