/**
 * Layanan kredensial API.
 *
 * Rahasia disimpan terenkripsi AES-256-GCM (lihat `lib/secretCrypto.ts`).
 * Yang keluar ke klien hanya bentuk tersamar — nilai penuh hanya dipakai
 * server saat memanggil layanan pihak ketiga.
 *
 * Modul ini juga menjadi satu-satunya sumber kebenaran untuk kredensial
 * "asisten virtual": `services/ai.service.ts` membaca kredensial aktif
 * provider AI dari sini, dengan Environmental Variable sebagai cadangan
 * supaya server tetap jalan walau admin belum pernah mengisi panel.
 */

import { ApiCredentialProvider, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/secretCrypto";
import type {
  ApiCredentialCreateInput,
  ApiCredentialListInput,
  ApiCredentialUpdateInput,
} from "@/validators/apiCredential.validator";

/** Bentuk kredensial yang aman dikirim ke antarmuka admin. */
export interface ApiCredentialView {
  id: string;
  provider: ApiCredentialProvider;
  label: string;
  /** Bentuk tersamar, mis. `sk-****xy`. */
  maskedSecret: string | null;
  baseUrl: string | null;
  model: string | null;
  notes: string | null;
  isEnabled: boolean;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Ubah baris database menjadi bentuk aman untuk UI.
 * Rahasia didekripsi hanya untuk masking, lalu dibuang.
 */
function mapCredential(row: {
  id: string;
  provider: ApiCredentialProvider;
  label: string;
  secret: string;
  baseUrl: string | null;
  model: string | null;
  notes: string | null;
  isEnabled: boolean;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ApiCredentialView {
  let masked: string | null = null;
  try {
    masked = maskSecret(decryptSecret(row.secret));
  } catch {
    // Secret server berubah sejak kredensial disimpan — jangan sampai satu baris
    // rusak membuat seluruh daftar gagal dibuka.
    masked = "****";
  }

  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    maskedSecret: masked,
    baseUrl: row.baseUrl,
    model: row.model,
    notes: row.notes,
    isEnabled: row.isEnabled,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listCredentials(query: ApiCredentialListInput) {
  const where: Prisma.ApiCredentialWhereInput = {
    ...(query.provider ? { provider: query.provider } : {}),
    ...(query.isEnabled !== undefined ? { isEnabled: query.isEnabled } : {}),
    ...(query.search
      ? {
          OR: [
            { label: { contains: query.search, mode: "insensitive" } },
            { notes: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const rows = await prisma.apiCredential.findMany({
    where,
    orderBy: [{ provider: "asc" }, { updatedAt: "desc" }],
  });

  return rows.map(mapCredential);
}

export async function getCredential(id: string): Promise<ApiCredentialView> {
  const row = await prisma.apiCredential.findUnique({ where: { id } });
  if (!row) throw ApiError.notFound("Kredensial tidak ditemukan.");
  return mapCredential(row);
}

export async function createCredential(input: ApiCredentialCreateInput) {
  const secret = encryptSecret(input.secret);
  if (!secret) throw ApiError.badRequest("API key tidak boleh kosong.");

  const row = await prisma.apiCredential.create({
    data: {
      provider: input.provider,
      label: input.label.trim(),
      secret,
      baseUrl: cleanString(input.baseUrl),
      model: cleanString(input.model),
      notes: cleanString(input.notes),
      isEnabled: input.isEnabled ?? true,
    },
  });

  return mapCredential(row);
}

export async function updateCredential(id: string, input: ApiCredentialUpdateInput) {
  const existing = await prisma.apiCredential.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Kredensial tidak ditemukan.");

  const row = await prisma.apiCredential.update({
    where: { id },
    data: {
      ...(input.provider !== undefined ? { provider: input.provider } : {}),
      ...(input.label !== undefined ? { label: input.label.trim() } : {}),
      ...(input.secret !== undefined
        ? { secret: encryptSecret(input.secret) ?? existing.secret }
        : {}),
      ...(input.baseUrl !== undefined ? { baseUrl: cleanString(input.baseUrl) } : {}),
      ...(input.model !== undefined ? { model: cleanString(input.model) } : {}),
      ...(input.notes !== undefined ? { notes: cleanString(input.notes) } : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
    },
  });

  return mapCredential(row);
}

export async function deleteCredential(id: string) {
  const existing = await prisma.apiCredential.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Kredensial tidak ditemukan.");
  await prisma.apiCredential.delete({ where: { id } });
  return { id };
}

/**
 * Baca kredensial aktif untuk satu provider.
 * Dipakai `ai.service.ts` supaya API key yang diisi admin di panel benar-benar
 * dipakai, bukan sekadar disimpan.
 */
export async function getActiveSecret(provider: ApiCredentialProvider) {
  const row = await prisma.apiCredential.findFirst({
    where: { provider, isEnabled: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!row) return null;

  try {
    const plain = decryptSecret(row.secret);
    if (!plain) return null;
    return {
      secret: plain,
      baseUrl: row.baseUrl,
      model: row.model,
      id: row.id,
    };
  } catch {
    return null;
  }
}

/** Tandai kredensial sebagai baru dipakai — dipanggil setelah request sukses. */
export async function markUsed(id: string) {
  await prisma.apiCredential.update({
    where: { id },
    data: { lastUsedAt: new Date() },
  });
}
