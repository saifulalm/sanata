/**
 * Eksekutor bridging: hasil riset → prospek CRM.
 *
 * Berkas ini melakukan dua hal:
 * 1. menyimpan lead ke `ScrapedLeadProfile` dengan upsert **non-destruktif**;
 * 2. menyerahkan lead itu ke `MarketingContact` tanpa merusak data yang
 *    sudah ada.
 *
 * Kenapa tak memakai `persistLead` (`socialRadar/radar.service.ts`)? Upsert
 * di sana menimpa `contextSnippet` dan `notes` pada update — untuk hasil
 * scraping yang wajar, tapi untuk jalur riset itu merusak: cuplikan yang
 * jadi bahan sapaan personalisasi akan tertimpa artikel terakhir, dan
 * catatan lama hilang.
 *
 * Semua aturan penggabungan (tag, skor, catatan, pencocokan nomor) berada
 * di `leadBridge/merge.ts` dan diuji tanpa database.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { planPromotion, type PlannedLead } from "@/services/socialResearch/leadBridge/plan";
import {
  buildContactName,
  mergeContactNotes,
  mergeContactTags,
  mergeLeadNotes,
  mergeLeadScore,
  phoneSuffixMatches,
} from "@/services/socialResearch/leadBridge/merge";
import type { ResearchItem } from "@/services/socialResearch/types";

/** Sumber yang ditulis pada kontak hasil riset. */
const CONTACT_SOURCE = "RISET_KONSTRUKSI";

/** Tag yang menandai kontak dari jalur riset. */
const TAG_RISET = "riset-konstruksi";

/** Hasil promotion yang dikembalikan ke pemanggil. */
export interface PromoteLeadsResult {
  /** Jumlah lead yang berhasil disimpan/diperbarui. */
  promoted: number;
  /** Jumlah kontak marketing yang tersentuh (baru atau diperbarui). */
  contactsLinked: number;
  /** Jumlah kontak marketing yang dibuat baru. */
  contactsCreated: number;
  /** Jumlah item yang dilewati per alasan. */
  skipped: {
    NOT_PROMOTABLE: number;
    NO_AUTHOR: number;
  };
  /** Jumlah item yang dilewati, per alasan & sumber. */
  skippedDetail: Array<{
    url: string;
    reason: string;
    sourceKind: string;
  }>;
}

/**
 * Mencari kontak marketing yang mewakili orang dengan nomor/surel tertentu.
 *
 * Nomor dicocokkan lewat **10 digit terakhir** (`phoneSuffixMatches`),
 * bukan kecocokan persis — nomor yang sama bisa tersimpan dalam format
 * berbeda (`0812…` vs `62812…` vs `812…`). Pencocokan persis akan membuat
 * kontak kembar untuk orang yang sama.
 *
 * Surel dicocokkan `lowercase` + `trim`.
 */
async function findExistingContact(input: {
  whatsapp: string | null;
  email: string | null;
}): Promise<{ id: string; name: string; phone: string | null; email: string | null; tags: unknown; notes: string | null; leadScore: number; source: string | null } | null> {
  const email = input.email?.trim().toLowerCase();

  if (email) {
    const byEmail = await prisma.marketingContact.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        tags: true,
        notes: true,
        leadScore: true,
        source: true,
      },
    });
    if (byEmail) return byEmail;
  }

  if (input.whatsapp) {
    const digits = input.whatsapp.replace(/\D/g, "");
    if (digits.length >= 8) {
      const suffix = digits.slice(-10);
      const kandidat = await prisma.marketingContact.findMany({
        where: { phone: { contains: suffix } },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          tags: true,
          notes: true,
          leadScore: true,
          source: true,
        },
        take: 50,
      });

      for (const contact of kandidat) {
        if (phoneSuffixMatches(contact.phone, input.whatsapp)) return contact;
      }
    }
  }

  return null;
}

/**
 * Mengambil kontak yang sudah tertaut ke lead ini.
 *
 * **Kunci identitas yang paling kuat.** Lead `(platform, username)` unik
 * per sumber, jadi `marketingContactId` pada lead menunjuk SATU orang
 * tertentu. Tanpa ini, sumber yang tak menyertakan kontak (Mastodon &
 * RSS umumnya tak memuat nomor di bio) akan membuat kontak BARU tiap
 * kali promotion dijalankan — satu orang jadi beberapa kontak marketing.
 *
 * Sumber-sumber yang tak memuat kontak adalah kasus paling sering, bukan
 * kasus langka, jadi ini bukan pelengkap opsional.
 */
async function findLinkedContact(
  marketingContactId: string | null
): Promise<{ id: string; name: string; phone: string | null; email: string | null; tags: unknown; notes: string | null; leadScore: number; source: string | null } | null> {
  if (!marketingContactId) return null;

  return prisma.marketingContact.findUnique({
    where: { id: marketingContactId },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      tags: true,
      notes: true,
      leadScore: true,
      source: true,
    },
  });
}

/** Membaca daftar tag dari kolom JSON. */
function readTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/**
 * Menyimpan satu lead dengan upsert non-destruktif.
 *
 * Aturan: field isi (nama, cuplikan, bio, kontak) hanya diisi bila masih
 * kosong; `intentLabel` diperbarui karena nilai terbaru lebih baik; `notes`
 * di-append; `followupStatus` tak pernah diubah (sudah `WA_SENT` tak boleh
 * balik ke `PENDING`).
 */
async function upsertLead(
  lead: PlannedLead,
  marketingContactId: string | null
): Promise<void> {
  const key = {
    platform_username: {
      platform: lead.platform,
      username: lead.username,
    },
  };

  const existing = await prisma.scrapedLeadProfile.findUnique({
    where: key,
    select: {
      id: true,
      fullName: true,
      bioText: true,
      externalUrl: true,
      contextSnippet: true,
      extractedWhatsapp: true,
      extractedEmail: true,
      notes: true,
      marketingContactId: true,
    },
  });

  const barisNotes = `Skor intensi: ${lead.intentScore}`;

  const data = {
    fullName: existing?.fullName ?? lead.fullName,
    bioText: existing?.bioText ?? lead.bioText,
    externalUrl: existing?.externalUrl ?? lead.externalUrl,
    contextSnippet: existing?.contextSnippet ?? lead.contextSnippet,
    extractedWhatsapp: existing?.extractedWhatsapp ?? lead.whatsapp,
    extractedEmail: existing?.extractedEmail ?? lead.email,
    intentLabel: lead.intentLabel,
    notes: mergeLeadNotes(existing?.notes, barisNotes),
    marketingContactId: existing?.marketingContactId ?? marketingContactId,
  };

  await prisma.scrapedLeadProfile.upsert({
    where: key,
    create: {
      platform: lead.platform,
      username: lead.username,
      fullName: data.fullName,
      profileUrl: lead.profileUrl,
      bioText: data.bioText,
      externalUrl: data.externalUrl,
      extractedWhatsapp: data.extractedWhatsapp,
      extractedEmail: data.extractedEmail,
      sourceType: "POST_AUTHOR",
      contextSnippet: data.contextSnippet,
      intentLabel: data.intentLabel,
      notes: data.notes,
      marketingContactId: data.marketingContactId,
      scrapedAt: new Date(),
    },
    update: {
      fullName: data.fullName,
      bioText: data.bioText,
      externalUrl: data.externalUrl,
      extractedWhatsapp: data.extractedWhatsapp,
      extractedEmail: data.extractedEmail,
      contextSnippet: data.contextSnippet,
      intentLabel: data.intentLabel,
      notes: data.notes,
      marketingContactId: data.marketingContactId,
      scrapedAt: new Date(),
    },
  });
}

/**
 * Menyerahkan satu lead ke kontak marketing.
 *
 * Tulisnya **non-destruktif**: `name` tak diubah bila kontak sudah ada,
 * `tags` digabung, `notes` di-append, `leadScore` = max, `source` diisi
 * hanya bila null, dan `consentMarketing`/`status` tak pernah diubah.
 *
 * Kontak baru selalu `consentMarketing = false` — orang yang nomor-nya
 * diambil dari internet belum pernah menyetujui pemasaran, jadi tak boleh
 * masuk kampanye sampai admin menyetujui.
 *
 * Urutan pencarian kontak existing:
 * 1. Kontak yang sudah tertaut ke lead ini (`marketingContactId`) —
 *    identitas terkuat, dan satu-satunya yang berlaku untuk lead tanpa
 *    nomor/surel.
 * 2. Cocokkan nomor (10 digit terakhir).
 * 3. Cocokkan surel (`lowercase` + `trim`).
 */
async function handoffToContact(
  lead: PlannedLead,
  keyword: string,
  kontakTertaut: string | null
): Promise<{ id: string; created: boolean }> {
  const existing =
    (await findLinkedContact(kontakTertaut)) ??
    (await findExistingContact({
      whatsapp: lead.whatsapp,
      email: lead.email,
    }));

  const tagBaru = [TAG_RISET, `lead-${lead.intentLabel}`];
  const notesBaru = `Riset: ${keyword} — ${lead.sourceUrl}`;

  if (existing) {
    const tags = mergeContactTags(readTags(existing.tags), tagBaru);
    await prisma.marketingContact.update({
      where: { id: existing.id },
      data: {
        email: existing.email ?? lead.email,
        phone: existing.phone ?? lead.whatsapp,
        // `source` hanya diisi bila kontak belum punya sumber — sumber
        // lama (mis. "INBOUND_WA") lebih informatif daripada label riset.
        ...(existing.source ? {} : { source: CONTACT_SOURCE }),
        leadScore: mergeLeadScore(existing.leadScore, lead.intentScore),
        tags: tags as never,
        notes: mergeContactNotes(existing.notes, notesBaru),
      },
    });
    return { id: existing.id, created: false };
  }

  const dibuat = await prisma.marketingContact.create({
    data: {
      name: buildContactName(lead.username),
      email: lead.email,
      phone: lead.whatsapp,
      source: CONTACT_SOURCE,
      leadScore: lead.intentScore,
      tags: tagBaru as never,
      notes: notesBaru,
      // Nomor dari scraping belum pernah disetujui → tak boleh masuk
      // kampanye sampai admin menyetujui.
      consentMarketing: false,
      status: "ACTIVE",
    },
    select: { id: true },
  });

  return { id: dibuat.id, created: true };
}

/**
 * Mengubah hasil riset menjadi prospek CRM.
 *
 * Item yang tak dipromokan **tidak hilang diam-diam** — jumlahnya
 * dikembalikan per alasan supaya admin bisa melihatnya.
 *
 * Urutan per lead: baca lead yang sudah ada dulu (supaya tahu kontak
 * mana yang sudah mewakili orang ini), lalu handoff ke kontak, baru
 * simpan lead. Pembacaan lead di awal inilah yang mencegah kontak kembar
 * saat promotion dijalankan berulang.
 */
export async function promoteResearchLeads(input: {
  items: ResearchItem[];
  keyword: string;
}): Promise<PromoteLeadsResult> {
  const plan = planPromotion({ items: input.items, keyword: input.keyword });

  let promoted = 0;
  let contactsLinked = 0;
  let contactsCreated = 0;

  for (const lead of plan.leads) {
    try {
      // Kontak yang sudah mewakili orang ini — lead `(platform, username)`
      // unik, jadi satu lead = satu orang.
      const leadLama = await prisma.scrapedLeadProfile.findUnique({
        where: {
          platform_username: {
            platform: lead.platform,
            username: lead.username,
          },
        },
        select: { marketingContactId: true },
      });

      const kontak = await handoffToContact(
        lead,
        plan.keyword,
        leadLama?.marketingContactId ?? null
      );
      await upsertLead(lead, kontak.id);
      promoted += 1;
      contactsLinked += 1;
      if (kontak.created) contactsCreated += 1;
    } catch (error) {
      // Satu lead yang gagal tak boleh membatalkan seluruh promotion —
      // lead lain masih layak dipromosikan.
      logger.warn(
        `[leadBridge] Gagal promoting lead ${lead.platform}/${lead.username}:`,
        error
      );
    }
  }

  return {
    promoted,
    contactsLinked,
    contactsCreated,
    skipped: {
      NOT_PROMOTABLE: plan.skipCounts.NOT_PROMOTABLE,
      NO_AUTHOR: plan.skipCounts.NO_AUTHOR,
    },
    skippedDetail: plan.skipped,
  };
}
