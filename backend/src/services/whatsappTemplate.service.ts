/**
 * WhatsApp Template Service
 *
 * Template teks WhatsApp yang dipakai bersama oleh seluruh perangkat yang
 * tertaut. Dipisah dari modul marketing karena kanal WhatsApp punya
 * kebutuhan sendiri: pesan singkat, variabel personalisasi, dan tanpa
 * field `subject` seperti email.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";

export interface WhatsappTemplateInput {
  name: string;
  category?: string | null;
  content: string;
  variables?: string[];
  isActive?: boolean;
}

export interface WhatsappTemplateUpdateInput {
  name?: string;
  category?: string | null;
  content?: string;
  variables?: string[];
  isActive?: boolean;
}

function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeVariables(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

/**
 * Placeholder yang diekstrak otomatis dari isi template.
 * Mengambil pola {{nama}} dan ${nama} supaya admin tidak perlu mengisi daftar
 * variabel secara manual.
 */
export function extractVariables(content: string): string[] {
  const matches = content.match(/\{\{\s*[\w.-]+\s*\}\}|\$\{\s*[\w.-]+\s*\}/g) ?? [];
  return Array.from(new Set(matches.map((item) => item.trim())));
}

/**
 * Mengganti placeholder template dengan data kontak.
 * Placeholder yang tidak punya data dibiarkan apa adanya supaya admin melihat
 * kesalahan dengan jelas, bukan pesan yang diam-diam kehilangan bagian penting.
 */
export function renderTemplate(
  content: string,
  variables: Record<string, string>
): string {
  let result = content;
  for (const [key, value] of Object.entries(variables)) {
    const pattern = new RegExp(
      `\\{\\{\\s*${key}\\s*\\}\\}|\\$\\{\\s*${key}\\s*\\}`,
      "g"
    );
    result = result.replace(pattern, value);
  }
  return result;
}

export async function listTemplates(params?: {
  search?: string;
  category?: string;
  isActive?: boolean;
}) {
  const where: Prisma.WhatsAppTemplateWhereInput = {
    ...(params?.isActive !== undefined ? { isActive: params.isActive } : {}),
    ...(params?.category ? { category: params.category } : {}),
    ...(params?.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" } },
            { content: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const rows = await prisma.whatsAppTemplate.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
  });

  return rows.map((row) => ({
    ...row,
    variables: normalizeVariables(row.variables),
  }));
}

export async function getTemplate(id: string) {
  const row = await prisma.whatsAppTemplate.findUnique({ where: { id } });
  if (!row) throw ApiError.notFound("Template WhatsApp tidak ditemukan");
  return {
    ...row,
    variables: normalizeVariables(row.variables),
  };
}

export async function createTemplate(input: WhatsappTemplateInput) {
  const content = input.content.trim();
  if (content.length < 5) {
    throw ApiError.badRequest("Isi template minimal 5 karakter.");
  }

  // Variabel diisi manual bila ada; kalau kosong, placeholder dideteksi otomatis.
  const variables = input.variables?.length
    ? normalizeVariables(input.variables)
    : extractVariables(content);

  return prisma.whatsAppTemplate.create({
    data: {
      name: input.name.trim(),
      category: cleanString(input.category),
      content,
      variables: variables as Prisma.InputJsonValue,
      isActive: input.isActive ?? true,
    },
  });
}

export async function updateTemplate(id: string, input: WhatsappTemplateUpdateInput) {
  const existing = await prisma.whatsAppTemplate.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Template WhatsApp tidak ditemukan");

  const content =
    input.content !== undefined ? input.content.trim() : existing.content;

  const variables =
    input.variables !== undefined
      ? normalizeVariables(input.variables)
      : input.content !== undefined
        ? extractVariables(content)
        : normalizeVariables(existing.variables);

  return prisma.whatsAppTemplate.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.category !== undefined ? { category: cleanString(input.category) } : {}),
      ...(input.content !== undefined ? { content } : {}),
      ...(input.variables !== undefined || input.content !== undefined
        ? { variables: variables as Prisma.InputJsonValue }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export async function deleteTemplate(id: string) {
  const existing = await prisma.whatsAppTemplate.findUnique({ where: { id } });
  if (!existing) throw ApiError.notFound("Template WhatsApp tidak ditemukan");

  // Kampanye yang memakai template tidak ikut terhapus — relasi onDelete SetNull.
  await prisma.whatsAppTemplate.delete({ where: { id } });
  return { id };
}

/** Menaikkan penghitung pemakaian saat template dipakai kampanye. */
export async function incrementUsage(id: string) {
  await prisma.whatsAppTemplate.update({
    where: { id },
    data: { usageCount: { increment: 1 } },
  });
}
