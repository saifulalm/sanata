"use client";

/**
 * Form "Buat Pantauan" untuk panel admin Pantau Proyek.
 *
 *Tujuan bisnis: admin bisa membuat pantauan TANPA harus pakai API
 * manual — sebelumnya tak ada form sama sekali, sehingga alur
 * create → run tak bisa dijalankan dari dashboard.
 *
 * Komponen ini murni Client Component: pengiriman memakai
 * `createWatch` dari `@/lib/projectMonitorClient` (browser client yang
 * membaca cookie auth).
 */

import { useState, useTransition } from "react";
import { Loader2, Plus } from "lucide-react";
import { Badge, btn, inputClass, selectClass } from "@/components/admin/ui";
import { createWatch } from "@/lib/projectMonitorClient";
import {
  deriveWatchTags,
  normalizeWatchHandles,
  type ProjectWatchRecord,
} from "@/lib/projectMonitorResources";

/** Batas panjang input. */
const NAME_MAX = 120;
const KEYWORD_MAX = 120;

/** Cron default — harian pukul 07:00 WIB. */
const DEFAULT_CRON = "0 7 * * *";

/** Zona waktu yang bisa dipilih. */
const TIMEZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"];

/** Props form. */
export function WatchForm({
  onCreated,
}: {
  onCreated: (watch: ProjectWatchRecord) => void;
}) {
  const [name, setName] = useState("");
  const [keyword, setKeyword] = useState("");
  const [handles, setHandles] = useState("");
  const [cron, setCron] = useState(DEFAULT_CRON);
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  /** Pratinjau tag — meniru `deriveTags()` backend. */
  const tags = deriveWatchTags(keyword);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedKeyword = keyword.trim();

    if (trimmedName.length < 3) {
      setError("Nama pantauan minimal 3 karakter.");
      return;
    }
    if (trimmedName.length > NAME_MAX) {
      setError(`Nama pantauan maksimal ${NAME_MAX} karakter.`);
      return;
    }
    if (trimmedKeyword.length < 2) {
      setError("Kata kunci minimal 2 karakter.");
      return;
    }
    if (trimmedKeyword.length > KEYWORD_MAX) {
      setError(`Kata kunci maksimal ${KEYWORD_MAX} karakter.`);
      return;
    }

    startTransition(async () => {
      try {
        const record = (await createWatch({
          name: trimmedName,
          keyword: trimmedKeyword,
          // Handle dinormalisasi di sini dengan helper yang sama
          // dipakai `buildWatchPayload` — jadi satu sumber kebenaran.
          instagramHandles: normalizeWatchHandles([handles]),
          cronExpression: cron.trim() || undefined,
          timezone,
        })) as ProjectWatchRecord;

        setName("");
        setKeyword("");
        setHandles("");
        setCron(DEFAULT_CRON);
        onCreated(record);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menyimpan pantauan.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="watch-name" className="text-sm font-medium text-charcoal-100">
            Nama pantauan
          </label>
          <input
            id="watch-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Contoh: Bangun Rumah Jawa"
            maxLength={NAME_MAX}
            className={inputClass}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="watch-keyword" className="text-sm font-medium text-charcoal-100">
            Kata kunci
          </label>
          <input
            id="watch-keyword"
            type="text"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="Contoh: bangun rumah"
            maxLength={KEYWORD_MAX}
            className={inputClass}
          />
        </div>
      </div>

      {/* Pratinjau tag — admin melihat tag apa yang akan dicari sebelum menyimpan. */}
      <div className="space-y-1">
        <span className="text-sm font-medium text-charcoal-100">Pratinjau tag</span>
        <div
          aria-label="Pratinjau tag"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-charcoal-800/40 px-3 py-2"
        >
          {tags.length === 0 ? (
            <span className="text-xs text-charcoal-400">
              Tag yang akan dicari: belum ada — isi kata kunci.
            </span>
          ) : (
            <>
              <span className="text-xs text-charcoal-400">Tag yang akan dicari:</span>
              {tags.map((tag) => (
                <Badge key={tag} tone="info">
                  {tag}
                </Badge>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="watch-handles" className="text-sm font-medium text-charcoal-100">
            Handle Instagram
          </label>
          <input
            id="watch-handles"
            type="text"
            value={handles}
            onChange={(event) => setHandles(event.target.value)}
            placeholder="@sanata, @sudutsipil"
            className={inputClass}
          />
          <p className="text-xs text-charcoal-400">
            Opsional — pisahkan dengan koma. Tanda &quot;@&quot; otomatis dibuang.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="watch-cron" className="text-sm font-medium text-charcoal-100">
            Cron
          </label>
          <input
            id="watch-cron"
            type="text"
            value={cron}
            onChange={(event) => setCron(event.target.value)}
            placeholder={DEFAULT_CRON}
            className={inputClass}
          />
          <p className="text-xs text-charcoal-400">
            Jadwal otomatis — default harian pukul 07:00 WIB.
          </p>
        </div>

        <div className="space-y-1">
          <label htmlFor="watch-timezone" className="text-sm font-medium text-charcoal-100">
            Zona waktu
          </label>
          <select
            id="watch-timezone"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            className={selectClass}
          >
            {TIMEZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <button type="submit" className={btn("primary")} disabled={isPending}>
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        Simpan Pantauan
      </button>
    </form>
  );
}
