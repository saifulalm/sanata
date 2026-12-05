/**
 * Fetcher tag Mastodon lewat API timeline publik.
 *
 * `mastodon.social/api/v1/timelines/tag/<tag>` adalah endpoint publik yang
 * diizinkan robots.txt dan tidak butuh token.
 */

import { fetchJson } from "@/services/socialResearch/http";
import { isRobotsAllowed } from "@/services/socialResearch/robots";
import { scoreResearchRelevance } from "@/services/socialResearch/keywords";
import { bersihkanDanPotong } from "@/services/socialResearch/text";
import type { FetchInput, ResearchFetcherResult, ResearchItem } from "@/services/socialResearch/types";

/** Bentuk data status Mastodon yang dipakai modul ini. */
interface MastodonStatus {
  url?: string;
  content?: string;
  created_at?: string;
  account?: {
    acct?: string;
    display_name?: string;
    avatar?: string;
    /** Bio profil (HTML) — sumber kontak yang dipublikasikan penulis. */
    note?: string;
    /** Field kontak profil, mis. [{ name: "WhatsApp", value: "0812…" }]. */
    fields?: Array<{ name?: string; value?: string }>;
  };
}

/** Satu status mentah hasil parse JSON Mastodon. */
interface MastodonItem {
  url: string;
  text: string;
  publishedAt: Date | null;
  author: string | null;
  imageUrl: string | null;
  /** Bio profil penulis. */
  bioText: string | null;
  /** Kontak profil yang dipublikasikan penulis. */
  contactText: string | null;
}

/** Mengubah HTML (yang dipakai `content` Mastodon) menjadi teks polos. */
function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Memilih field kontak profil Mastodon.
 *
 * Mastodon menyimpan kontak publik profil sebagai pasangan
 * `{ name, value }` — mis. `{ name: "WhatsApp", value: "0812…" }`.
 * Yang diambil hanya field yang namanya jelas menyatakan kontak, supaya
 * field lain (mis. "Website") tak ikut dipindai sebagai sumber kontak.
 */
const CONTACT_FIELD_PATTERN = /kontak|contact|wa|whatsapp|email|e-mail|hp/i;

/** Mengambil teks kontak dari field-field profil Mastodon. */
export function extractProfileContact(
  fields: Array<{ name?: string; value?: string }> | undefined
): string | null {
  if (!Array.isArray(fields) || fields.length === 0) return null;

  const bagian: string[] = [];
  for (const field of fields) {
    const nama = (field.name ?? "").trim();
    const nilai = stripHtml(field.value ?? "").trim();
    if (!nilai) continue;
    if (!CONTACT_FIELD_PATTERN.test(nama)) continue;
    bagian.push(`${nama}: ${nilai}`);
  }

  return bagian.length > 0 ? bagian.join(" | ") : null;
}

/** Parse array status Mastodon menjadi item mentah. */
export function parseMastodonJson(payload: MastodonStatus[]): MastodonItem[] {
  if (!Array.isArray(payload)) return [];

  return payload
    .map((status) => {
      const url = typeof status.url === "string" ? status.url : null;
      const text = stripHtml(status.content ?? "");
      if (!url || !text) return null;

      const created = status.created_at ? new Date(status.created_at) : null;
      const note = stripHtml(status.account?.note ?? "").trim();

      return {
        url,
        text,
        publishedAt: created && !Number.isNaN(created.getTime()) ? created : null,
        author: status.account?.acct ?? null,
        imageUrl: status.account?.avatar ?? null,
        bioText: note || null,
        contactText: extractProfileContact(status.account?.fields),
      } satisfies MastodonItem;
    })
    .filter((item): item is MastodonItem => item !== null);
}

/** Mengambil status dari tag Mastodon. */
export async function fetchMastodonTag(
  input: FetchInput
): Promise<ResearchFetcherResult> {
  const tag = input.target.replace(/^#/, "").trim();
  const url = `https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(
    tag
  )}?limit=${Math.min(Math.max(input.limit, 1), 40)}`;

  if (!(await isRobotsAllowed(url))) {
    return {
      items: [],
      status: "DIBLOKIR_ROBOTS",
      message: "Mastodon tidak mengizinkan pengambilan otomatis lewat robots.txt.",
    };
  }

  try {
    const payload = await fetchJson<MastodonStatus[]>(url);
    const rawItems = parseMastodonJson(payload);

    if (rawItems.length === 0) {
      return {
        items: [],
        status: "GAGAL_SUNYI",
        message: `Tag #${tag} tidak memiliki status.`,
      };
    }

    const items: ResearchItem[] = rawItems.slice(0, input.limit).map((raw) => ({
      url: raw.url,
      // `bersihkanDanPotong` — bukan `slice()`. Teks Mastodon penuh emoji,
      // dan `slice` per code unit bisa memotong pasangan surrogate →
      // PostgreSQL menolak dengan "unexpected end of hex escape".
      title: bersihkanDanPotong(raw.text, 200) ?? "",
      description: bersihkanDanPotong(raw.text, 500),
      author: bersihkanDanPotong(raw.author, 120),
      imageUrl: raw.imageUrl,
      publishedAt: raw.publishedAt,
      relevance: scoreResearchRelevance(raw.text, [input.keyword]),
      source: `#${tag}`,
      sourceKind: "MASTODON_TAG",
      bioText: raw.bioText,
      contactText: raw.contactText,
    }));

    return { items, status: "OK" };
  } catch (error) {
    return {
      items: [],
      status: "ERROR",
      message: error instanceof Error ? error.message : "Gagal mengambil tag Mastodon",
    };
  }
}
