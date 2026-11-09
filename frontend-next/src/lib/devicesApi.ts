/**
 * Server-side API client untuk halaman "Perangkat Tertaut".
 *
 * Tiga kelompok data yang disatukan di satu halaman:
 *
 * 1. **Kredensial API** — rahasia layanan pihak ketiga (asisten virtual AI,
 *    gateway WhatsApp, email). Disimpan terenkripsi di server; nilai penuh
 *    tidak pernah sampai ke klien.
 * 2. **Perangkat WhatsApp** — koneksi Baileys yang dibuat lewat
 *    `quick-connect` lalu ditautkan dengan memindai QR.
 * 3. **Akun media sosial** — Instagram / Threads / Facebook.
 */

import "server-only";
import { adminFetch } from "@/lib/adminApi";

export type ApiCredentialProvider = "AI" | "WHATSAPP_GATEWAY" | "EMAIL" | "OTHER";

export interface ApiCredential {
  id: string;
  provider: ApiCredentialProvider;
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
  label: string;
  secret: string;
  baseUrl?: string | null;
  model?: string | null;
  notes?: string | null;
  isEnabled?: boolean;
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
