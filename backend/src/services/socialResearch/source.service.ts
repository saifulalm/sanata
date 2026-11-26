/**
 * Layanan sumber terkonfigurasi untuk riset topik konstruksi.
 *
 * Menyimpan konfigurasi (channel Telegram, feed RSS, channel YouTube, tag
 * Mastodon) dan status percobaan terakhir, sehingga panel admin bisa
 * menampilkan kesehatan tiap sumber tanpa menjalankan riset.
 */

import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { getFetcher } from "@/services/socialResearch/fetchers";
import type {
  FetchInput,
  ResearchSourceKind,
  ResearchSourceOutcome,
} from "@/services/socialResearch/types";

/** Bentuk baris `ResearchSource` yang dikembalikan ke pemanggil. */
export interface ResearchSourceRecord {
  id: string;
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
  isEnabled: boolean;
  lastRunAt: Date | null;
  lastStatus: string | null;
  lastItemCount: number | null;
  lastMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Keyword generik untuk probe sumber tanpa keyword khusus. */
const PROBE_KEYWORD = "bangun rumah";

/** Daftar semua sumber tersimpan, opsional difilter jenisnya. */
export async function listResearchSources(
  options: { kind?: ResearchSourceKind } = {}
): Promise<ResearchSourceRecord[]> {
  const rows = await prisma.researchSource.findMany({
    where: options.kind ? { kind: options.kind } : undefined,
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  });

  return rows as ResearchSourceRecord[];
}

/** Menormalkan identifier: Telegram & YouTube tanpa `@`, Mastodon tanpa `#`. */
function normalizeIdentifier(kind: ResearchSourceKind, identifier: string): string {
  const trimmed = identifier.trim();
  if (kind === "TELEGRAM_CHANNEL" || kind === "YOUTUBE_CHANNEL") {
    return trimmed.replace(/^@/, "");
  }
  if (kind === "MASTODON_TAG") {
    return trimmed.replace(/^#/, "");
  }
  return trimmed;
}

/** Menambah sumber baru. */
export async function createResearchSource(input: {
  kind: ResearchSourceKind;
  name: string;
  identifier: string;
}): Promise<ResearchSourceRecord> {
  const identifier = normalizeIdentifier(input.kind, input.identifier);
  if (!identifier) {
    throw ApiError.badRequest("Identifier sumber tidak boleh kosong.");
  }

  const existing = await prisma.researchSource.findUnique({
    where: { kind_identifier: { kind: input.kind, identifier } },
    select: { id: true },
  });
  if (existing) {
    throw ApiError.badRequest("Sumber dengan jenis dan identifier yang sama sudah ada.");
  }

  const created = await prisma.researchSource.create({
    data: { kind: input.kind, name: input.name.trim(), identifier },
  });

  return created as ResearchSourceRecord;
}

/** Memperbarui sumber. */
export async function updateResearchSource(
  id: string,
  input: { name?: string; identifier?: string; isEnabled?: boolean }
): Promise<ResearchSourceRecord> {
  const current = await prisma.researchSource.findUnique({ where: { id } });
  if (!current) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }

  const identifier =
    input.identifier !== undefined
      ? normalizeIdentifier(current.kind, input.identifier)
      : current.identifier;

  // Identifier + jenis bersifat unik. Periksa eksplisit dulu supaya pesan
  // error berbahasa Indonesia, bukan error unik database generik.
  if (identifier !== current.identifier) {
    const duplicate = await prisma.researchSource.findUnique({
      where: { kind_identifier: { kind: current.kind, identifier } },
      select: { id: true },
    });
    if (duplicate) {
      throw ApiError.badRequest(
        "Identifier tersebut sudah dipakai sumber lain dengan jenis yang sama."
      );
    }
  }

  const updated = await prisma.researchSource.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.identifier !== undefined ? { identifier } : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
    },
  });

  return updated as ResearchSourceRecord;
}

/** Menghapus sumber. */
export async function deleteResearchSource(id: string): Promise<void> {
  const current = await prisma.researchSource.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!current) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }
  await prisma.researchSource.delete({ where: { id } });
}

/**
 * Menguji satu sumber dan menyimpan status hasilnya.
 *
 * Status disimpan agar panel admin bisa menampilkan sumber yang rusak
 * tanpa harus menjalankan riset ulang.
 *
 * Fetcher yang melempar (mis. URL feed tak aman, atau jenis sumber tak
 * dikenal) TIDAK boleh menggagalkan endpoint — hasilnya dicatat sebagai
 * status `ERROR` supaya admin tetap melihat sumber itu bermasalah.
 */
export async function probeResearchSource(
  id: string
): Promise<ResearchSourceOutcome> {
  const source = await prisma.researchSource.findUnique({ where: { id } });
  if (!source) {
    throw ApiError.notFound("Sumber tidak ditemukan.");
  }

  const input: FetchInput = {
    target: source.identifier,
    keyword: PROBE_KEYWORD,
    limit: 10,
  };

  let status: ResearchSourceOutcome["status"];
  let itemCount = 0;
  let message: string | undefined;

  try {
    const fetcher = getFetcher(source.kind as ResearchSourceKind);
    const result = await fetcher(input);
    status = result.status;
    itemCount = result.items.length;
    message = result.message;
  } catch (error) {
    status = "ERROR";
    message =
      error instanceof Error ? error.message : "Gagal menguji sumber ini.";
  }

  await prisma.researchSource.update({
    where: { id },
    data: {
      lastRunAt: new Date(),
      lastStatus: status,
      lastItemCount: itemCount,
      lastMessage: message ?? null,
    },
  });

  return {
    label: source.name,
    kind: source.kind as ResearchSourceKind,
    status,
    itemCount,
    message,
  };
}
