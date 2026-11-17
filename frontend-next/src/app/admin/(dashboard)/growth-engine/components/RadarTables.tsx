"use client";

/**
 * Tabel tren viral + prospek (Social Radar).
 *
 * Dua tabel dalam satu komponen:
 * - Tren — post yang ditemukan, diurutkan berdasarkan skor kecepatan.
 * - Lead — profil prospek hasil enrichment, dengan filter intensi &
 *   ketersediaan nomor WhatsApp.
 */

import { useMemo, useState } from "react";
import { ExternalLink, Flame, Phone, Search } from "lucide-react";
import {
  Badge,
  EmptyState,
  TableWrap,
  Td,
  Th,
  Tr,
  inputClass,
  selectClass,
} from "@/components/admin/ui";
import {
  FOLLOWUP_STATUS_LABELS,
  INTENT_LABELS,
  PLATFORM_LABELS,
  type ScrapedLead,
  type ScrapedTrend,
} from "@/lib/growthEngineResources";
import { updateLeadFollowup } from "@/lib/growthEngineClient";

/** Props tabel tren. */
interface TrendsTableProps {
  trends: ScrapedTrend[];
}

/** Tabel tren. */
export function TrendsTable({ trends }: TrendsTableProps) {
  if (trends.length === 0) {
    return (
      <EmptyState
        title="Belum ada tren"
        description="Jalankan Social Radar dengan kata kunci untuk menemukan post yang sedang viral."
      />
    );
  }

  return (
    <TableWrap>
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr>
            <Th>Platform</Th>
            <Th>Post</Th>
            <Th>Engagement</Th>
            <Th>Kecepatan</Th>
            <Th>Umur</Th>
          </tr>
        </thead>
        <tbody>
          {trends.map((trend) => (
            <Tr key={trend.id}>
              <Td>
                <Badge tone="neutral">{PLATFORM_LABELS[trend.platform] ?? trend.platform}</Badge>
              </Td>
              <Td>
                <div className="max-w-md">
                  <a
                    href={trend.postUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-start gap-1.5 font-medium text-charcoal-100 hover:text-desert-300"
                  >
                    <span className="line-clamp-2">
                      {trend.contentText?.trim() || trend.postExternalId}
                    </span>
                    <ExternalLink size={12} className="mt-0.5 shrink-0" />
                  </a>
                  {trend.authorUsername && (
                    <p className="mt-0.5 text-xs text-charcoal-500">
                      @{trend.authorUsername}
                    </p>
                  )}
                </div>
              </Td>
              <Td>
                <span className="text-xs text-charcoal-300">
                  {trend.likesCount} like · {trend.commentsCount} komentar ·{" "}
                  {trend.sharesCount} share
                </span>
              </Td>
              <Td>
                <span className="inline-flex items-center gap-1 font-semibold text-desert-300">
                  <Flame size={12} />
                  {trend.trendVelocityScore.toFixed(1)}
                </span>
              </Td>
              <Td>
                <span className="text-xs text-charcoal-400">
                  {trend.postAgeHours !== null
                    ? `${trend.postAgeHours.toFixed(1)} jam`
                    : "—"}
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

/** Props tabel lead. */
interface LeadsTableProps {
  leads: ScrapedLead[];
}

/** Tabel prospek. */
export function LeadsTable({ leads }: LeadsTableProps) {
  const [intent, setIntent] = useState("");
  const [hasWa, setHasWa] = useState("");
  const [search, setSearch] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [followupError, setFollowupError] = useState<string | null>(null);
  // Status hasil update disimpan lokal — props dari server tidak berubah
  // sampai halaman dimuat ulang, jadi tanpa ini select akan "melompat" balik.
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});

  /** Mengubah status tindak lanjut satu prospek. */
  const handleFollowup = async (lead: ScrapedLead, followupStatus: string) => {
    setPendingId(lead.id);
    setFollowupError(null);
    try {
      await updateLeadFollowup(lead.id, followupStatus);
      setStatusOverrides((prev) => ({ ...prev, [lead.id]: followupStatus }));
    } catch (err) {
      setFollowupError(
        err instanceof Error ? err.message : "Gagal memperbarui status prospek."
      );
    } finally {
      setPendingId(null);
    }
  };

  const filtered = useMemo(() => {
    return leads.filter((lead) => {
      if (intent && lead.intentLabel !== intent) return false;
      if (hasWa === "with" && !lead.extractedWhatsapp) return false;
      if (hasWa === "without" && lead.extractedWhatsapp) return false;
      if (search.trim()) {
        const needle = search.trim().toLowerCase();
        const haystack = [
          lead.username,
          lead.fullName ?? "",
          lead.contextSnippet ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [leads, intent, hasWa, search]);

  if (leads.length === 0) {
    return (
      <EmptyState
        title="Belum ada prospek"
        description="Prospek muncul otomatis setelah Social Radar menemukan post trending beserta komentatornya."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
          />
          <input
            className={`${inputClass} pl-9`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari username, nama, atau isi komentar"
          />
        </div>
        <select
          className={selectClass}
          value={intent}
          onChange={(event) => setIntent(event.target.value)}
        >
          <option value="">Semua intensi</option>
          {Object.entries(INTENT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          value={hasWa}
          onChange={(event) => setHasWa(event.target.value)}
        >
          <option value="">Semua kontak</option>
          <option value="with">Punya WhatsApp</option>
          <option value="without">Tanpa WhatsApp</option>
        </select>
      </div>

      {followupError && (
        <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {followupError}
        </p>
      )}

      <TableWrap>
        <table className="w-full min-w-[1100px] text-sm">
          <thead>
            <tr>
              <Th>Prospek</Th>
              <Th>Platform</Th>
              <Th>Intensi</Th>
              <Th>WhatsApp</Th>
              <Th>Tindak Lanjut</Th>
              <Th>Konteks</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((lead) => (
              <Tr key={lead.id}>
                <Td>
                  {lead.profileUrl ? (
                    <a
                      href={lead.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-charcoal-100 hover:text-desert-300"
                    >
                      @{lead.username}
                      <ExternalLink size={11} />
                    </a>
                  ) : (
                    <span className="font-medium text-charcoal-100">
                      @{lead.username}
                    </span>
                  )}
                  <p className="mt-0.5 text-xs text-charcoal-500">
                    {lead.sourceType === "COMMENTER" ? "Komentator" : "Penulis post"}
                  </p>
                </Td>
                <Td>
                  <Badge tone="neutral">
                    {PLATFORM_LABELS[lead.platform] ?? lead.platform}
                  </Badge>
                </Td>
                <Td>
                  <Badge
                    tone={
                      lead.intentLabel === "HOT_LEAD"
                        ? "danger"
                        : lead.intentLabel === "ASKING_INFO"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {INTENT_LABELS[lead.intentLabel] ?? lead.intentLabel}
                  </Badge>
                </Td>
                <Td>
                  {lead.extractedWhatsapp ? (
                    <a
                      href={`https://wa.me/${lead.extractedWhatsapp}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:text-emerald-200"
                    >
                      <Phone size={12} />
                      {lead.extractedWhatsapp}
                    </a>
                  ) : (
                    <span className="text-xs text-charcoal-500">—</span>
                  )}
                </Td>
                <Td>
                  <select
                    className={`${selectClass} min-w-[150px] py-1.5 text-xs`}
                    value={statusOverrides[lead.id] ?? lead.followupStatus}
                    disabled={pendingId === lead.id}
                    onChange={(event) => {
                      void handleFollowup(lead, event.target.value);
                    }}
                  >
                    {Object.entries(FOLLOWUP_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Td>
                <Td>
                  <p className="line-clamp-2 max-w-sm text-xs text-charcoal-400">
                    {lead.contextSnippet || "—"}
                  </p>
                </Td>
              </Tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      {filtered.length === 0 && (
        <p className="px-1 text-xs text-charcoal-500">
          Tidak ada prospek yang cocok dengan filter.
        </p>
      )}
    </div>
  );
}
