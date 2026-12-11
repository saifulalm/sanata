"use client";

/**
 * Wrapper tab untuk halaman SEO admin.
 *
 * `page.tsx` tetap Server Component async — semua data ringkasan tetap
 * diambil di server. Yang dipindah ke sini HANYA state tab, supaya
 * `adminFetch` (yang membaca cookie browser) tidak pernah terpakai di
 * Server Component.
 *
 * Isi tiap tab dikirim sebagai `ReactNode` prop, jadi server tetap
 * memegang kendali render konten ringkasan.
 */

import { useState, type ReactNode } from "react";

/** Key tab yang tersedia. */
type TabKey = "ringkasan" | "media-sosial";

/** Definisi tab — label Bahasa Indonesia untuk UI. */
const TABS: Array<{ key: TabKey; label: string; id: string }> = [
  { key: "ringkasan", label: "Ringkasan", id: "panel-seo-ringkasan" },
  { key: "media-sosial", label: "Media Sosial", id: "panel-seo-media-sosial" },
];

export function SeoDashboardTabs({
  overview,
  social,
}: {
  /** Konten ringkasan SEO — dirender di server. */
  overview: ReactNode;
  /** Panel Media Sosial (client). */
  social: ReactNode;
}) {
  const [aktif, setAktif] = useState<TabKey>("ringkasan");

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Bagian halaman SEO"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-charcoal-800/50 p-1.5"
      >
        {TABS.map((tab) => {
          const terpilih = aktif === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`tab-${tab.key}`}
              aria-selected={terpilih}
              aria-controls={tab.id}
              onClick={() => setAktif(tab.key)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                terpilih
                  ? "bg-desert-400/15 text-desert-200"
                  : "text-charcoal-400 hover:bg-charcoal-700/50 hover:text-charcoal-100"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={TABS.find((tab) => tab.key === aktif)?.id}
        aria-labelledby={`tab-${aktif}`}
      >
        {aktif === "ringkasan" ? overview : social}
      </div>
    </div>
  );
}
