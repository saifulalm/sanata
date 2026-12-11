"use client";

/**
 * Panel "Pantau Proyek" — daftar orang yang sedang membangun.
 *
 * Dua bagian:
 *   1. Status sumber — termasuk sumber yang DITOLAK robots.txt, supaya
 *      admin tahu sumber mana yang hidup dan mana yang tak bisa dipakai.
 *   2. Tabel signal — orang, peran, bukti, skor, lokasi, kontak.
 */

import { useCallback, useState, useTransition } from "react";
import { Loader2, Play, Trash2, UserPlus } from "lucide-react";
import {
  Badge,
  EmptyState,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  btn,
} from "@/components/admin/ui";
import {
  projectChannelLabel,
  projectIntentLabel,
  projectRoleLabel,
  projectStatusBadge,
  projectStatusLabel,
  PROJECT_MONITOR_PROGRESS_PHASES,
  type ProjectSignalView,
  type ProjectSourceOutcome,
  type ProjectWatchRecord,
} from "@/lib/projectMonitorResources";
import { deleteWatch, fetchSignals, fetchSourceStatus, promoteSignal, runWatch } from "@/lib/projectMonitorClient";
import { WatchForm } from "./WatchForm";
import { useGrowthEngineSocket, type GrowthEngineProgress } from "@/lib/growthEngineSocket";

/** Props panel. */
export function ProjectWatchPanel({
  initialWatches,
  initialSignals,
  initialStatuses,
}: {
  initialWatches: ProjectWatchRecord[];
  initialSignals: ProjectSignalView[];
  initialStatuses: ProjectSourceOutcome[];
}) {
  const [watches, setWatches] = useState<ProjectWatchRecord[]>(initialWatches);
  const [signals, setSignals] = useState<ProjectSignalView[]>(initialSignals);
  const [statuses, setStatuses] = useState<ProjectSourceOutcome[]>(initialStatuses);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  /**
   * Progres real-time lewat Socket.IO.
   *
   * Backend memancarkan event `growth-engine:progress` yang SAMA dengan
   * broadcast, dengan `phase` `project-watch-*`. Hook yang ada sudah
   * mendaftarkan listener-nya — tak perlu listener Socket.IO baru.
   */
  const handleSocketProgress = useCallback((payload: GrowthEngineProgress) => {
    if (payload.phase === PROJECT_MONITOR_PROGRESS_PHASES.started) {
      setProgress(payload.message ?? "Pencarian orang yang sedang membangun dimulai.");
      return;
    }

    if (payload.phase === PROJECT_MONITOR_PROGRESS_PHASES.finished) {
      setProgress(payload.message ?? "Pencarian selesai.");
      void fetchSignals({ limit: 50 })
        .then(setSignals)
        .catch(() => undefined);
    }
  }, []);

  useGrowthEngineSocket(handleSocketProgress);

  const handleRun = useCallback((watchId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await runWatch(watchId);
        // Muat ulang signal lewat client browser (bukan `fetch` relatif —
        // path relatif tanpa header auth dijawab 401).
        const fresh = await fetchSignals({ limit: 50 });
        setSignals(fresh);
        // Status sumber juga berubah setelah run — sumber aktif kini
        // punya jumlah item nyata, bukan "Belum Dijalankan".
        const freshStatuses = await fetchSourceStatus();
        setStatuses(freshStatuses);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjalankan pantauan.");
      }
    });
  }, []);

  const handlePromote = useCallback((signalId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await promoteSignal(signalId);
        setSignals((prev) =>
          prev.map((signal) =>
            signal.id === signalId
              ? { ...signal, leadProfileId: result.leadId }
              : signal
          )
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjadikan prospek.");
      }
    });
  }, []);

  const handleDelete = useCallback((watchId: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await deleteWatch(watchId);
        setWatches((prev) => prev.filter((watch) => watch.id !== watchId));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menghapus pantauan.");
      }
    });
  }, []);

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {progress && (
        <div className="rounded-lg border border-white/10 bg-charcoal-800/40 px-4 py-3 text-sm text-charcoal-200">
          {progress}
        </div>
      )}

      <Panel
        title="Status Sumber"
        description="Sumber yang tidak diizinkan oleh robots.txt ditampilkan eksplisit — bukan disembunyikan sebagai hasil kosong."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {statuses.map((status) => (
            <div
              key={`${status.platform}-${status.label}`}
              className="rounded-lg border border-white/10 bg-charcoal-800/40 px-4 py-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-charcoal-100">
                  {status.label}
                </span>
                <Badge tone={projectStatusBadge(status.status)}>
                  {projectStatusLabel(status.status)}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-charcoal-400">{status.itemCount} item</p>
              {status.message && (
                <p className="mt-2 text-xs leading-relaxed text-charcoal-400">
                  {status.message}
                </p>
              )}
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Pantauan"
        description="Jalankan pantauan untuk mencari orang yang sedang membangun di media sosial."
      >
        {/* Form create — sebelumnya tak ada, sehingga alur create → run
            tak bisa dijalankan dari dashboard. */}
        <WatchForm
          onCreated={(watch) => {
            setWatches((prev) => [watch, ...prev]);
            setError(null);
          }}
        />

        {watches.length === 0 ? (
          <EmptyState
            title="Belum ada pantauan"
            description="Buat pantauan lebih dulu di atas, lalu jalankan untuk menemukan orang yang sedang membangun."
          />
        ) : (
          <ul className="space-y-3">
            {watches.map((watch) => (
              <li
                key={watch.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-charcoal-100">{watch.name}</p>
                  <p className="mt-0.5 text-xs text-charcoal-400">
                    Kata kunci: {watch.keyword} · tag: {watch.tags.join(", ") || "-"} · cron:{" "}
                    {watch.cronExpression}
                  </p>
                  {watch.lastMessage && (
                    <p className="mt-0.5 text-xs text-charcoal-400">
                      Run terakhir: {watch.lastMessage}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={btn("primary", "sm")}
                    disabled={isPending}
                    onClick={() => handleRun(watch.id)}
                  >
                    {isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Jalankan
                  </button>
                  <button
                    type="button"
                    className={btn("ghost", "sm")}
                    disabled={isPending}
                    onClick={() => handleDelete(watch.id)}
                    aria-label={`Hapus pantauan ${watch.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Orang yang Sedang Membangun"
        description="Signal dengan skor tinggi adalah calon klien. Peran menentukan efektivitas follow-up."
      >
        {signals.length === 0 ? (
          <EmptyState
            title="Belum ada signal"
            description="Jalankan pantauan untuk melihat orang yang sedang membangun."
          />
        ) : (
          <TableWrap>
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <Th>Orang</Th>
                  <Th>Peran</Th>
                  <Th>Bukti</Th>
                  <Th>Skor</Th>
                  <Th>Lokasi</Th>
                  <Th>Kontak</Th>
                  <Th>Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {signals.map((signal) => (
                  <Tr key={signal.id}>
                    <Td>
                      <a
                        href={signal.profileUrl ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-charcoal-100 underline-offset-2 hover:underline"
                      >
                        @{signal.username}
                      </a>
                      {signal.displayName && (
                        <span className="block text-xs text-charcoal-400">
                          {signal.displayName}
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone="info">{projectRoleLabel(signal.role)}</Badge>
                      <span className="mt-1 block text-xs text-charcoal-400">
                        {signal.platform}
                      </span>
                    </Td>
                    <Td className="max-w-sm">
                      <span className="block text-xs uppercase text-charcoal-400">
                        {projectChannelLabel(signal.evidenceChannel)}
                      </span>
                      <span className="mt-1 line-clamp-3 text-xs text-charcoal-200">
                        {signal.evidenceText}
                      </span>
                    </Td>
                    <Td>
                      <span className="font-semibold text-charcoal-100">
                        {signal.intentScore}
                      </span>
                      <span className="block text-xs text-charcoal-400">
                        {projectIntentLabel(signal.intentLabel)}
                      </span>
                    </Td>
                    <Td className="text-xs text-charcoal-300">{signal.locationText ?? "-"}</Td>
                    <Td className="text-xs text-charcoal-300">
                      {signal.whatsapp ? (
                        <a
                          href={`https://wa.me/${signal.whatsapp}`}
                          target="_blank"
                          rel="noreferrer"
                          className="underline-offset-2 hover:underline"
                        >
                          {signal.whatsapp}
                        </a>
                      ) : (
                        "-"
                      )}
                    </Td>
                    <Td>
                      {signal.leadProfileId ? (
                        <Badge tone="success">Prospek</Badge>
                      ) : (
                        <button
                          type="button"
                          className={btn("secondary", "sm")}
                          disabled={isPending}
                          onClick={() => handlePromote(signal.id)}
                        >
                          <UserPlus className="h-4 w-4" />
                          Jadikan Prospek
                        </button>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>
    </div>
  );
}
