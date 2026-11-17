"use client";

/**
 * Formulir pembuatan kampanye omnichannel.
 *
 * Mendukung 4 jenis kampanye:
 * - **LEAD_FOLLOWUP** — WhatsApp ke prospek hasil scraping.
 * - **WA_PROMO_BLAST** — promosi massal ke kontak broadcast.
 * - **SEO_SYNDICATION** — publish post sosmed + injeksi link komentar pertama.
 * - **ALL_IN_ONE** — gabungan semua kanal.
 *
 * Template pesan mendukung spintax `{Halo|Hai}` dan variabel
 * `{{full_name}}`, `{{username}}`, `{{topic_keyword}}`, `{{context_snippet}}`.
 */

import { useState, useTransition } from "react";
import { Loader2, Megaphone, Wand2 } from "lucide-react";
import { btn, inputClass, selectClass, textareaClass } from "@/components/admin/ui";
import { createCampaign, previewTemplate } from "@/lib/growthEngineClient";
import type { OmnichannelCampaign } from "@/lib/growthEngineResources";

/** Kanal yang bisa dipilih. */
const CHANNELS = [
  { id: "WHATSAPP", label: "WhatsApp" },
  { id: "THREADS", label: "Threads" },
  { id: "INSTAGRAM", label: "Instagram" },
  { id: "FACEBOOK_PAGE", label: "Facebook Page" },
  { id: "FACEBOOK_GROUP", label: "Facebook Group" },
] as const;

/** Jenis kampanye. */
const CAMPAIGN_TYPES = [
  { id: "LEAD_FOLLOWUP", label: "Follow-up Lead (WA)" },
  { id: "WA_PROMO_BLAST", label: "Promo Blast WA" },
  { id: "SEO_SYNDICATION", label: "Sindikasi SEO" },
  { id: "ALL_IN_ONE", label: "Omnichannel All-in-One" },
] as const;

export function CampaignForm({
  onCreated,
}: {
  onCreated?: (campaign: OmnichannelCampaign) => void;
}) {
  const [title, setTitle] = useState("");
  const [campaignType, setCampaignType] = useState("LEAD_FOLLOWUP");
  const [channels, setChannels] = useState<string[]>(["WHATSAPP"]);
  const [targetSeoUrl, setTargetSeoUrl] = useState("");
  const [anchorKeyword, setAnchorKeyword] = useState("");
  const [messageTemplate, setMessageTemplate] = useState(
    "{Halo|Hai|Selamat pagi} {{full_name}},\n\nKami sedang mengerjakan proyek konstruksi di sekitar {{topic_keyword}}. Boleh minta info harga borongan dan detail proyeknya?\n\n{bisa|kontak|hubungi} saya untuk informasi lengkap."
  );
  const [firstCommentLinkMode, setFirstCommentLinkMode] = useState(true);
  const [waDelayMin, setWaDelayMin] = useState("25");
  const [waDelayMax, setWaDelayMax] = useState("90");
  const [humanPresence, setHumanPresence] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const toggleChannel = (channel: string) => {
    setChannels((prev) =>
      prev.includes(channel)
        ? prev.filter((c) => c !== channel)
        : [...prev, channel]
    );
  };

  const handlePreview = () => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await previewTemplate({
          template: messageTemplate,
          variables: {
            full_name: "Budi Santoso",
            username: "budi.santoso",
            topic_keyword: "renovasi gudang",
            context_snippet: "Butuh info harga borongan",
          },
          seoUrl: targetSeoUrl || null,
          anchorKeyword: anchorKeyword || null,
        });
        setPreview(result.message);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal membuat preview.");
      }
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        const campaign = await createCampaign({
          title: title.trim() || "Kampanye tanpa judul",
          campaignType,
          channels,
          targetSeoUrl: targetSeoUrl.trim() || null,
          anchorKeyword: anchorKeyword.trim() || null,
          messageTemplate,
          firstCommentLinkMode,
          waDelayMinSec: Number(waDelayMin) || 25,
          waDelayMaxSec: Number(waDelayMax) || 90,
          humanPresenceEnabled: humanPresence,
          autoStart: false,
        });

        setSuccess(`Kampanye "${campaign.title}" dibuat. Tekan "Jalankan" untuk eksekusi.`);
        setTitle("");
        onCreated?.(campaign);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal membuat kampanye.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Judul kampanye
          </label>
          <input
            className={inputClass}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="mis. Promo Renovasi Gudang Q4"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Jenis kampanye
          </label>
          <select
            className={selectClass}
            value={campaignType}
            onChange={(event) => setCampaignType(event.target.value)}
          >
            {CAMPAIGN_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-semibold text-charcoal-300">
          Kanal
        </span>
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map((channel) => {
            const active = channels.includes(channel.id);
            return (
              <button
                key={channel.id}
                type="button"
                onClick={() => toggleChannel(channel.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                    : "border-white/10 bg-charcoal-800/60 text-charcoal-400 hover:text-charcoal-200"
                }`}
              >
                {channel.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            URL target SEO
          </label>
          <input
            className={inputClass}
            value={targetSeoUrl}
            onChange={(event) => setTargetSeoUrl(event.target.value)}
            placeholder="https://sanatagroup.id/layanan/renovasi"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Anchor keyword
          </label>
          <input
            className={inputClass}
            value={anchorKeyword}
            onChange={(event) => setAnchorKeyword(event.target.value)}
            placeholder="mis. harga borongan renovasi"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
          Template pesan
        </label>
        <textarea
          className={textareaClass}
          value={messageTemplate}
          onChange={(event) => setMessageTemplate(event.target.value)}
          rows={6}
        />
        <p className="mt-1 text-[11px] text-charcoal-500">
          Spintax: <code className="text-charcoal-400">{"{Halo|Hai}"}</code> ·
          Variabel:{" "}
          <code className="text-charcoal-400">
            {"{{full_name}} {{username}} {{topic_keyword}} {{context_snippet}}"}
          </code>
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Jeda WA minimum (detik)
          </label>
          <input
            type="number"
            min={0}
            className={inputClass}
            value={waDelayMin}
            onChange={(event) => setWaDelayMin(event.target.value)}
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
            Jeda WA maksimum (detik)
          </label>
          <input
            type="number"
            min={0}
            className={inputClass}
            value={waDelayMax}
            onChange={(event) => setWaDelayMax(event.target.value)}
          />
        </div>
        <div className="flex items-end gap-4 pb-2">
          <label className="inline-flex items-center gap-2 text-xs text-charcoal-300">
            <input
              type="checkbox"
              checked={humanPresence}
              onChange={(event) => setHumanPresence(event.target.checked)}
              className="accent-desert-400"
            />
            Simulasi mengetik
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-charcoal-300">
            <input
              type="checkbox"
              checked={firstCommentLinkMode}
              onChange={(event) => setFirstCommentLinkMode(event.target.checked)}
              className="accent-desert-400"
            />
            Injeksi link komentar pertama
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={isPending} className={btn("primary", "md")}>
          {isPending ? <Loader2 size={14} className="animate-spin" /> : <Megaphone size={14} />}
          {isPending ? "Menyimpan…" : "Simpan Kampanye"}
        </button>
        <button
          type="button"
          onClick={handlePreview}
          disabled={isPending}
          className={btn("secondary", "md")}
        >
          <Wand2 size={14} />
          Preview Pesan
        </button>
      </div>

      {preview && (
        <div className="rounded-xl border border-white/10 bg-charcoal-900/70 p-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-400">
            Preview (hasil render acak)
          </p>
          <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-charcoal-200">
            {preview}
          </pre>
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}
      {success && (
        <p className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {success}
        </p>
      )}
    </form>
  );
}
