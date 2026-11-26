"use client";

import { useState } from "react";
import { Plus, Trash2, Loader2, Radar } from "lucide-react";
import { Badge, btn, inputClass, selectClass } from "@/components/admin/ui";
import {
  createResearchSource,
  deleteResearchSource,
  getResearchSources,
  probeResearchSource,
} from "@/lib/socialResearchClient";
import {
  RESEARCH_SOURCE_LABELS,
  RESEARCH_STATUS_LABELS,
  type ResearchSourceKind,
  type ResearchSourceRecord,
  type ResearchSourceStatus,
} from "@/lib/socialResearchResources";

/** Jenis sumber yang bisa ditambah admin. */
const ADDABLE_KINDS: ResearchSourceKind[] = [
  "TELEGRAM_CHANNEL",
  "YOUTUBE_CHANNEL",
  "RSS_FEED",
  "MASTODON_TAG",
];

/** Petunjuk pengisian identifier per jenis sumber. */
const IDENTIFIER_HINTS: Record<ResearchSourceKind, string> = {
  TELEGRAM_CHANNEL: "mis. sudutsipil",
  YOUTUBE_CHANNEL: "mis. didiksubi",
  RSS_FEED: "https://www.bangunrumah.com/feed/",
  MASTODON_TAG: "mis. bangunrumah",
  BING_NEWS: "sumber bawaan — tak perlu ditambah",
};

/** Props komponen. */
interface ResearchSourceManagerProps {
  initialSources: ResearchSourceRecord[];
}

/**
 * Kelola sumber terkonfigurasi: tambah, hapus, dan uji satu sumber.
 *
 * Tombol "Uji" memanggil endpoint probe yang menjalankan fetcher sungguhan
 * lalu menyimpan statusnya — admin jadi tahu sumber mana yang benar-benar
 * hidup tanpa harus menjalankan riset penuh.
 */
export function ResearchSourceManager({ initialSources }: ResearchSourceManagerProps) {
  const [sources, setSources] = useState(initialSources);
  const [kind, setKind] = useState<ResearchSourceKind>("TELEGRAM_CHANNEL");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = async () => {
    try {
      setSources(await getResearchSources());
    } catch {
      // Biarkan daftar lama tampil bila refresh gagal.
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await createResearchSource({
        kind,
        name: name.trim(),
        identifier: identifier.trim(),
      });
      setName("");
      setIdentifier("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah sumber.");
    }
  };

  const handleProbe = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await probeResearchSource(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menguji sumber.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await deleteResearchSource(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus sumber.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleAdd}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Jenis
          </span>
          <select
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as ResearchSourceKind)}
          >
            {ADDABLE_KINDS.map((option) => (
              <option key={option} value={option}>
                {RESEARCH_SOURCE_LABELS[option]}
              </option>
            ))}
          </select>
        </label>

        <label className="flex-1 space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Nama
          </span>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="mis. Sudutsipil"
            maxLength={120}
            required
          />
        </label>

        <label className="flex-[2] space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-charcoal-400">
            Identifier
          </span>
          <input
            className={inputClass}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={IDENTIFIER_HINTS[kind]}
            maxLength={500}
            required
          />
        </label>

        <button type="submit" className={btn("secondary")}>
          <Plus size={14} />
          Tambah
        </button>
      </form>

      {error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
          {error}
        </p>
      )}

      {sources.length === 0 ? (
        <p className="text-xs text-charcoal-500">
          Belum ada sumber terkonfigurasi. Bing News &amp; Mastodon selalu
          aktif.
        </p>
      ) : (
        <ul className="space-y-2">
          {sources.map((source) => (
            <li
              key={source.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-charcoal-800/60 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-charcoal-100">
                  {source.name}
                </p>
                <p className="truncate text-xs text-charcoal-400">
                  {source.identifier}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {source.lastStatus && (
                  <Badge tone={source.lastStatus === "OK" ? "success" : "danger"}>
                    {RESEARCH_STATUS_LABELS[
                      source.lastStatus as ResearchSourceStatus
                    ] ?? source.lastStatus}{" "}
                    ({source.lastItemCount ?? 0})
                  </Badge>
                )}
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => handleProbe(source.id)}
                  disabled={busyId === source.id}
                >
                  {busyId === source.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Radar size={13} />
                  )}
                  Uji
                </button>
                <button
                  type="button"
                  className={btn("ghost", "sm")}
                  onClick={() => handleDelete(source.id)}
                  disabled={busyId === source.id}
                >
                  <Trash2 size={13} />
                  Hapus
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
