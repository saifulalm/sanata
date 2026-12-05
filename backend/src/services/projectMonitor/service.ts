/**
 * Persistensi hasil pantauan proyek.
 *
 * Dua lapis:
 *   1. `ProjectSignal` — bukti per orang. Semua signal tersimpan,
 *      termasuk yang `GENERAL_DISCUSSION` (supaya admin bisa melihat
 *      aktivitas konstruksi yang tak panas).
 *   2. `ScrapedLeadProfile` — prospek siap kontak. HANYA signal
 *      `HOT_LEAD` & `ASKING_INFO` yang jadi prospek, supaya daftar
 *      prospek tak penuh noise.
 *
 * `ScrapedLeadProfile` dipilih (bukan tabel baru) karena sudah
 * terhubung ke modul Broadcast — signal yang jadi prospek langsung
 * bisa ditindaklanjuti tanpa jembatan tambahan.
 */

import { createHash } from "node:crypto";
import type { LeadIntentLabel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { analyzeSignal, deriveTags, isProjectSignal, normalizeHandle } from "@/services/projectMonitor/signals";
import { extractProjectContact } from "@/services/projectMonitor/contact";
import { enrichLeadProfile } from "@/services/socialRadar/LeadProfileEnricher";
import type { RawDiscoveryItem } from "@/services/projectMonitor/types";

/** Hasil persistensi satu siklus. */
export interface PersistResult {
  signalCreated: number;
  signalUpdated: number;
  leadCreated: number;
  leadUpdated: number;
  skipped: number;
}

/** Label yang boleh jadi prospek. */
const LABEL_PROMOSI = new Set(["HOT_LEAD", "ASKING_INFO"]);

/**
 * Menghitung kunci dedup deterministik untuk sebuah bukti.
 *
 * Sumber kunci: platform + username + evidenceChannel + evidenceText
 * yang sudah dinormalisasi (lowercase, trim, spasi excess dirapatkan).
 *
 * WAJIB HASH, bukan teks mentah: `evidenceText` bertipe `@db.Text`
 * (unbounded) dan disimpan sebagai unique index btree — teks mentah
 * yang panjang bisa melewati batas ukuran baris index PostgreSQL.
 */
export function buildEvidenceKey(item: {
  platform: string;
  username: string;
  evidenceChannel: string;
  evidenceText: string;
}): string {
  const normalisasi = (value: string): string =>
    (value ?? "").toLowerCase().trim().replace(/\s+/g, " ");

  const bahan = [
    normalisasi(item.platform),
    normalisasi(item.username),
    normalisasi(item.evidenceChannel),
    normalisasi(item.evidenceText),
  ].join("|");

  return createHash("sha256").update(bahan).digest("hex");
}

/**
 * Menyimpan hasil discovery ke database.
 *
 * Idempoten: menjalankan berkali-kali untuk watch yang sama tidak
 * menambah duplikat.
 */
export async function persistDiscoveredItems(input: {
  watchId: string | null;
  items: RawDiscoveryItem[];
}): Promise<PersistResult> {
  const result: PersistResult = {
    signalCreated: 0,
    signalUpdated: 0,
    leadCreated: 0,
    leadUpdated: 0,
    skipped: 0,
  };

  for (const item of input.items) {
    // GERBANG: teks yang bukan signal tak disimpan sama sekali.
    // Tanpa pagar ini, artikel "10 tips bangun rumah murah dengan
    // budget 5 juta" (skor 65) akan jadi prospek & memicu WA ke
    // orang yang salah.
    if (!isProjectSignal(item.evidenceText)) {
      result.skipped += 1;
      continue;
    }

    const analysis = analyzeSignal(item.evidenceText);
    const contact = extractProjectContact({
      bioText: item.bioText ?? null,
      externalUrl: item.externalUrl ?? null,
    });

    const notes = [
      `Peran: ${analysis.role}`,
      `Skor: ${analysis.intentScore}`,
      analysis.matchedPhrases.length > 0
        ? `Frasa: ${analysis.matchedPhrases.join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const evidenceKey = buildEvidenceKey(item);

    const signalData = {
      watchId: input.watchId,
      platform: item.platform,
      username: item.username,
      displayName: item.displayName,
      profileUrl: item.profileUrl,
      evidenceText: item.evidenceText,
      evidenceChannel: item.evidenceChannel,
      evidenceUrl: item.evidenceUrl,
      publishedAt: item.publishedAt,
      role: analysis.role,
      intentScore: analysis.intentScore,
      intentLabel: analysis.intentLabel as LeadIntentLabel,
      locationText: analysis.locationText,
      whatsapp: contact.whatsapp,
      email: contact.email,
      notes,
      evidenceKey,
      lastSeenAt: new Date(),
    };

    // Dedup lewat `evidenceKey` (single-field unique, non-null).
    const existingSignal = await prisma.projectSignal.findUnique({
      where: { evidenceKey },
      select: { id: true },
    });

    const signal = existingSignal
      ? await prisma.projectSignal.update({
          where: { id: existingSignal.id },
          data: signalData,
        })
      : await prisma.projectSignal.create({ data: signalData });

    if (existingSignal) result.signalUpdated += 1;
    else result.signalCreated += 1;

    // ARTIKEL BERITA tak pernah jadi prospek.
    //
    // Sumber open menghasilkan artikel, BUKAN orang. Probe nyata
    // (2026-12-01) membuktikan: "Perkiraan Biaya Bangun Rumah Impian
    // Tipe 70 di Desa Capai Rp1 Miliar" (kompas.com) lolos gerbang
    // `isProjectSignal` dengan skor 65 = HOT_LEAD — kalau tak dihentikan
    // di sini, medianya akan jadi prospek CRM palsu. Identitasnya pun
    // bukan orang: `username` fallback-nya cuma host URL.
    //
    // Signalnya tetap disimpan (spec §6.3 — admin bisa melihat aktivitas
    // konstruksi), tapi TIDAK pernah dipromosikan jadi prospek.
    if (item.evidenceChannel === "ARTICLE") continue;

    // Hanya label panas yang jadi prospek.
    if (!LABEL_PROMOSI.has(analysis.intentLabel)) continue;

    const enriched = enrichLeadProfile(
      {
        platform: item.platform,
        username: item.username,
        fullName: item.displayName,
        profileUrl: item.profileUrl,
        bioText: item.bioText ?? null,
        externalUrl: item.externalUrl ?? null,
        contextSnippet: item.evidenceText,
        sourceType: item.evidenceChannel === "COMMENT" ? "COMMENTER" : "POST_AUTHOR",
      },
      // `snippet` sengaja TIDAK ikut — kontak hanya dari bio & externalUrl.
      ["bio", "externalUrl"]
    );

    const leadData = {
      fullName: item.displayName,
      profileUrl: item.profileUrl,
      bioText: item.bioText ?? null,
      externalUrl: item.externalUrl ?? null,
      extractedWhatsapp: enriched.extractedWhatsapp,
      extractedEmail: enriched.extractedEmail,
      // Label intensi mengikuti KLASIFIKASI PROYEK (analysis.intentLabel),
      // bukan `enriched.intentLabel` dari Social Radar. Keduanya menghitung
      // hal berbeda: Social Radar menilai kemiripan dengan pola lead
      // umum, sedangkan skor projectMonitor menilai "orang yang sedang
      // membangun". Untuk lead yang DITEMUKAN oleh pantauan proyek,
      // yang latter yang relevan — kalau tidak, lead "Renovasi rumah saya,
      // budget 350 juta, sudah pondasi" (skor proyek 80 = HOT_LEAD) akan
      // tampil sebagai GENERAL_DISCUSSION di daftar prospek.
      intentLabel: analysis.intentLabel as LeadIntentLabel,
      contextSnippet: item.evidenceText,
      notes: enriched.notes,
      roleLabel: analysis.role,
      projectSignalId: signal.id,
      watchId: input.watchId,
      locationText: analysis.locationText,
      lastSignalSeenAt: new Date(),
    };

    const existingLead = await prisma.scrapedLeadProfile.findUnique({
      where: { platform_username: { platform: item.platform, username: item.username } },
      select: { id: true },
    });

    const lead = existingLead
      ? await prisma.scrapedLeadProfile.update({
          where: { id: existingLead.id },
          data: leadData,
        })
      : await prisma.scrapedLeadProfile.create({
          data: { platform: item.platform, username: item.username, ...leadData },
        });

    if (existingLead) result.leadUpdated += 1;
    else result.leadCreated += 1;

    await prisma.projectSignal.update({
      where: { id: signal.id },
      data: { leadProfileId: lead.id },
    });
  }

  return result;
}

/**
 * Memiciallykan signal menjadi prospek secara manual.
 *
 * Dipakai admin saat menemukan signal `GENERAL_DISCUSSION` yang
 * sebenarnya layak jadi prospek.
 */
export async function promoteSignal(signalId: string): Promise<{ leadId: string }> {
  const signal = await prisma.projectSignal.findUnique({ where: { id: signalId } });
  if (!signal) {
    throw new Error("Signal tidak ditemukan.");
  }

  if (signal.leadProfileId) {
    return { leadId: signal.leadProfileId };
  }

  const enriched = enrichLeadProfile(
    {
      platform: signal.platform,
      username: signal.username,
      fullName: signal.displayName,
      profileUrl: signal.profileUrl,
      contextSnippet: signal.evidenceText,
    },
    ["bio", "externalUrl"]
  );

  const existingLead = await prisma.scrapedLeadProfile.findUnique({
    where: { platform_username: { platform: signal.platform, username: signal.username } },
    select: { id: true },
  });

  const lead = existingLead
    ? await prisma.scrapedLeadProfile.update({
        where: { id: existingLead.id },
        data: {
          // Label mengikuti klasifikasi signal asal (bukan `enriched`),
          // konsisten dengan `persistDiscoveredItems`.
          intentLabel: signal.intentLabel as LeadIntentLabel,
          contextSnippet: signal.evidenceText,
          roleLabel: signal.role,
          projectSignalId: signal.id,
          watchId: signal.watchId,
          locationText: signal.locationText,
          extractedWhatsapp: signal.whatsapp ?? enriched.extractedWhatsapp,
          extractedEmail: signal.email ?? enriched.extractedEmail,
          lastSignalSeenAt: new Date(),
        },
      })
    : await prisma.scrapedLeadProfile.create({
        data: {
          platform: signal.platform,
          username: signal.username,
          fullName: signal.displayName,
          profileUrl: signal.profileUrl,
          extractedWhatsapp: signal.whatsapp ?? enriched.extractedWhatsapp,
          extractedEmail: signal.email ?? enriched.extractedEmail,
          // Label mengikuti klasifikasi signal asal, konsisten dengan
          // `persistDiscoveredItems`.
          intentLabel: signal.intentLabel as LeadIntentLabel,
          contextSnippet: signal.evidenceText,
          notes: signal.notes ?? enriched.notes,
          roleLabel: signal.role,
          projectSignalId: signal.id,
          watchId: signal.watchId,
          locationText: signal.locationText,
          lastSignalSeenAt: new Date(),
        },
      });

  await prisma.projectSignal.update({
    where: { id: signal.id },
    data: { leadProfileId: lead.id },
  });

  return { leadId: lead.id };
}

/**
 * Daftar konfigurasi pantauan.
 *
 * Dipakai panel admin untuk menampilkan watch yang tersedia.
 */
export async function listWatches(): Promise<unknown[]> {
  return prisma.projectWatch.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

/**
 * Membuat konfigurasi pantauan baru.
 *
 * Tag turunan dihitung otomatis dari kata kunci supaya admin tak perlu
 * mengetik tag Threads/IG secara manual. Handle Instagram disimpan
 * sebagai handle kanonik (tanpa "@", lowercase).
 */
export async function createWatch(input: {
  name: string;
  keyword: string;
  instagramHandles: string[];
  cronExpression?: string;
  timezone?: string;
}): Promise<unknown> {
  const tags = deriveTags(input.keyword);
  const handles = Array.from(
    new Set(
      input.instagramHandles
        .map((handle) => normalizeHandle(handle))
        .filter((handle): handle is string => Boolean(handle))
    )
  );

  return prisma.projectWatch.create({
    data: {
      name: input.name,
      keyword: input.keyword,
      tags,
      instagramHandles: handles,
      ...(input.cronExpression ? { cronExpression: input.cronExpression } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
    },
  });
}

/** Daftar signal dengan filter. */
export async function listSignals(query: {
  platform?: string;
  role?: string;
  intentLabel?: string;
  watchId?: string;
  limit: number;
  offset: number;
}): Promise<{ data: unknown[]; total: number }> {
  const where = {
    ...(query.platform ? { platform: query.platform } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.intentLabel ? { intentLabel: query.intentLabel } : {}),
    ...(query.watchId ? { watchId: query.watchId } : {}),
  };

  const [data, total] = await Promise.all([
    prisma.projectSignal.findMany({
      where,
      orderBy: [{ intentScore: "desc" }, { lastSeenAt: "desc" }],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.projectSignal.count({ where }),
  ]);

  return { data, total };
}
