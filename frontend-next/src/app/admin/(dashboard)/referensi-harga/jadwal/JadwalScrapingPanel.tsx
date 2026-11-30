"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  Globe,
  MapPin,
} from "lucide-react";
import Link from "next/link";
import { Button, Input, Label, Select, Textarea } from "@/components/ui";
import { TableWrap, Th, Td, Tr, EmptyState, Panel } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  createScrapeSchedule,
  deleteScrapeSchedule,
  getOnlineSources,
  getRegions,
  getScrapeSchedules,
  runScrapeSchedule,
  updateScrapeSchedule,
  type Region,
  type ScrapeSchedule,
  type ScrapeScheduleInput,
  type ScrapeScheduleSummary,
} from "@/lib/hargaClient";

// ============================================================================
// Konstanta & util
// ============================================================================

/**
 * Preset cron yang lazim dipakai untuk monitoring harga bahan.
 *
 * Format 5 field: menit jam hari-bulan hari-minggu.
 */
const CRON_PRESETS: Array<{ label: string; value: string; hint: string }> = [
  { label: "Setiap hari 06:00", value: "0 6 * * *", hint: "Pagi, sebelum jam kerja" },
  { label: "Setiap hari 12:00", value: "0 12 * * *", hint: "Siang hari" },
  { label: "Setiap hari 18:00", value: "0 18 * * *", hint: "Sore hari" },
  { label: "Setiap 6 jam", value: "0 */6 * * *", hint: "4 kali sehari" },
  { label: "Setiap hari kerja (Sen–Jum)", value: "0 7 * * 1-5", hint: "Senin sampai Jumat" },
  { label: "Setiap minggu (Senin 06:00)", value: "0 6 * * 1", hint: "Awal minggu" },
  { label: "Setiap bulan (tanggal 1)", value: "0 6 1 * *", hint: "Awal bulan" },
];

const DEFAULT_TIMEZONE = "Asia/Jakarta";

interface ScheduleForm {
  name: string;
  description: string;
  sourceKey: string;
  itemName: string;
  itemCode: string;
  regionId: string;
  url: string;
  priceSelector: string;
  unitSelector: string;
  cronExpression: string;
  timezone: string;
  isActive: boolean;
}

const EMPTY_FORM: ScheduleForm = {
  name: "",
  description: "",
  sourceKey: "",
  itemName: "",
  itemCode: "",
  regionId: "",
  url: "",
  priceSelector: "",
  unitSelector: "",
  cronExpression: "0 6 * * *",
  timezone: DEFAULT_TIMEZONE,
  isActive: true,
};

/**
 * Format angka harga ke Rupiah ringkas.
 */
function formatRupiah(value: string | number | null): string {
  if (value === null || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return `Rp ${num.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
}

/**
 * Format tanggal menjadi string lokal yang mudah dibaca.
 */
function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ============================================================================
// Komponen
// ============================================================================

export function JadwalScrapingPanel({ canManage }: { canManage: boolean }) {
  const router = useRouter();

  const [schedules, setSchedules] = useState<ScrapeSchedule[]>([]);
  const [summary, setSummary] = useState<ScrapeScheduleSummary | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [sources, setSources] = useState<Array<{ key: string; name: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [form, setForm] = useState<ScheduleForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  // `pending` pada dialog harus mengikuti status transisi, bukan `true` statis.
  // Kalau selalu `true`, tombol konfirmasi tampil "Memproses..." dan
  // `disabled` — user tidak pernah bisa menyetujui penghapusan.
  const { ask, dialogProps } = useConfirm(isPending);

  const loadData = useCallback(async () => {
    try {
      const [{ schedules: list, summary: sum }, regionList, sourceList] = await Promise.all([
        getScrapeSchedules(true),
        getRegions(),
        getOnlineSources(),
      ]);
      setSchedules(list);
      setSummary(sum);
      setRegions(regionList);
      setSources(sourceList.map((s) => ({ key: s.key, name: s.name })));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat jadwal scraping");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Muat data awal saat panel dibuka.
  //
  // Pemanggilan dibungkus `queueMicrotask` supaya penulisan state di dalam
  // `loadData` (hasil fetch server) tidak terjadi sinkron di body efek —
  // aturan `react-hooks/set-state-in-effect` melarang pemanggilan setState
  // sinkron di dalam efek karena memicu render berantai.
  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  // ---------------------------------------------------------------------
  // Form
  // ---------------------------------------------------------------------

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      // Default ke sumber & daerah pertama yang tersedia supaya form bisa
      // langsung disimpan tanpa memilih dari daftar tertutup yang kosong.
      sourceKey: sources[0]?.key ?? "",
      regionId: regions[0]?.id ?? "",
    });
  };

  const openEditForm = (schedule: ScrapeSchedule) => {
    setEditingId(schedule.id);
    setForm({
      name: schedule.name,
      description: schedule.description ?? "",
      sourceKey: schedule.sourceKey,
      itemName: schedule.itemName,
      itemCode: schedule.itemCode ?? "",
      regionId: schedule.regionId,
      url: schedule.url ?? "",
      priceSelector: schedule.priceSelector ?? "",
      unitSelector: schedule.unitSelector ?? "",
      cronExpression: schedule.cronExpression,
      timezone: schedule.timezone || DEFAULT_TIMEZONE,
      isActive: schedule.isActive,
    });
  };

  const handleSave = () => {
    if (!form) return;

    if (!form.name.trim() || !form.itemName.trim() || !form.sourceKey || !form.regionId) {
      setError("Nama jadwal, item, sumber, dan daerah wajib diisi.");
      return;
    }

    const payload: ScrapeScheduleInput = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      sourceKey: form.sourceKey,
      itemName: form.itemName.trim(),
      itemCode: form.itemCode.trim() || null,
      regionId: form.regionId,
      url: form.url.trim() || null,
      priceSelector: form.priceSelector.trim() || null,
      unitSelector: form.unitSelector.trim() || null,
      cronExpression: form.cronExpression.trim(),
      timezone: form.timezone.trim() || DEFAULT_TIMEZONE,
      isActive: form.isActive,
    };

    setError(null);
    startTransition(async () => {
      try {
        if (editingId) {
          await updateScrapeSchedule(editingId, payload);
        } else {
          await createScrapeSchedule(payload);
        }
        setForm(null);
        setEditingId(null);
        await loadData();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menyimpan jadwal");
      }
    });
  };

  const handleToggleActive = (schedule: ScrapeSchedule) => {
    setError(null);
    startTransition(async () => {
      try {
        await updateScrapeSchedule(schedule.id, { isActive: !schedule.isActive });
        await loadData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal mengubah status jadwal");
      }
    });
  };

  const handleRunNow = (schedule: ScrapeSchedule) => {
    setRunningId(schedule.id);
    setError(null);
    startTransition(async () => {
      try {
        const result = await runScrapeSchedule(schedule.id);
        if (result.schedule.lastStatus === "FAILED") {
          setError(
            `Jadwal "${schedule.name}" gagal: ${result.schedule.lastMessage ?? "tidak diketahui"}`
          );
        }
        await loadData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menjalankan jadwal");
      } finally {
        setRunningId(null);
      }
    });
  };

  const handleDelete = (schedule: ScrapeSchedule) => {
    ask({
      title: `Hapus jadwal "${schedule.name}"?`,
      description:
        "Jadwal akan dihapus beserta task cron-nya. Riwayat eksekusi tetap tersimpan.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        void (async () => {
          try {
            await deleteScrapeSchedule(schedule.id);
            await loadData();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus jadwal");
          }
        })();
      },
    });
  };

  // ---------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-3 py-16 text-charcoal-400">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Memuat jadwal scraping…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <Link
            href="/admin/referensi-harga"
            className="mb-2 inline-flex items-center gap-1 text-xs text-charcoal-400 hover:text-desert-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Referensi Harga
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">
            Jadwal Scraping Harga
          </h1>
          <p className="mt-1 text-sm text-charcoal-400">
            Jalankan scraping harga secara otomatis per jadwal dan simpan hasilnya ke daerah tujuan
          </p>
        </div>

        <Button onClick={openCreateForm}>
          <Plus className="h-4 w-4" />
          Jadwal Baru
        </Button>
      </div>

      {/* Statistik */}
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Total Jadwal", value: summary.total },
            { label: "Aktif", value: summary.active },
            { label: "Gagal Terakhir", value: summary.failed },
            { label: "Eksekusi 24 Jam", value: summary.runsLast24h },
          ].map((card) => (
            <Panel key={card.label} className="px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-charcoal-500">
                {card.label}
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-charcoal-50">
                {card.value}
              </p>
            </Panel>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Form Tambah / Ubah */}
      {form && (
        <Panel title={editingId ? "Ubah Jadwal" : "Tambah Jadwal"}>
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="schedule-name">Nama Jadwal *</Label>
                <Input
                  id="schedule-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="mis. Semen Portland — Jakarta"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-item">Nama Item *</Label>
                <Input
                  id="schedule-item"
                  value={form.itemName}
                  onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                  placeholder="mis. Semen Portland"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-source">Sumber *</Label>
                <Select
                  id="schedule-source"
                  value={form.sourceKey}
                  onChange={(e) => setForm({ ...form, sourceKey: e.target.value })}
                >
                  {sources.length === 0 && <option value="">— belum ada sumber —</option>}
                  {sources.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-region">Daerah Tujuan *</Label>
                <Select
                  id="schedule-region"
                  value={form.regionId}
                  onChange={(e) => setForm({ ...form, regionId: e.target.value })}
                >
                  {regions.length === 0 && <option value="">— belum ada daerah —</option>}
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-cron">Ekspresi Cron *</Label>
                <Input
                  id="schedule-cron"
                  value={form.cronExpression}
                  onChange={(e) => setForm({ ...form, cronExpression: e.target.value })}
                  placeholder="0 6 * * *"
                />
                <p className="text-xs text-charcoal-500">
                  5 field: menit jam hari-bulan hari-minggu
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-tz">Zona Waktu</Label>
                <Input
                  id="schedule-tz"
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                  placeholder={DEFAULT_TIMEZONE}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-code">Kode Item</Label>
                <Input
                  id="schedule-code"
                  value={form.itemCode}
                  onChange={(e) => setForm({ ...form, itemCode: e.target.value })}
                  placeholder="mis. M.01"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-url">URL Kustom (opsional)</Label>
                <Input
                  id="schedule-url"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="Kosongkan untuk mencari di katalog sumber"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-price-selector">Selector Harga (opsional)</Label>
                <Input
                  id="schedule-price-selector"
                  value={form.priceSelector}
                  onChange={(e) => setForm({ ...form, priceSelector: e.target.value })}
                  placeholder="mis. .price_color"
                />
                <p className="text-xs text-charcoal-500">
                  CSS selector harga. Isi bila sumber memakai class obfuscated.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-unit-selector">Selector Satuan (opsional)</Label>
                <Input
                  id="schedule-unit-selector"
                  value={form.unitSelector}
                  onChange={(e) => setForm({ ...form, unitSelector: e.target.value })}
                  placeholder="mis. .unit"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Preset Cron</Label>
              <div className="flex flex-wrap gap-2">
                {CRON_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setForm({ ...form, cronExpression: preset.value })}
                    title={preset.hint}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      form.cronExpression === preset.value
                        ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                        : "border-white/10 bg-charcoal-700/50 text-charcoal-300 hover:bg-charcoal-700"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="schedule-desc">Catatan</Label>
              <Textarea
                id="schedule-desc"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Catatan singkat tentang jadwal ini"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-charcoal-300">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-white/20 bg-charcoal-900 accent-desert-400"
              />
              Aktifkan jadwal
            </label>

            <div className="flex justify-end gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setForm(null);
                  setEditingId(null);
                }}
              >
                Batal
              </Button>
              <Button onClick={handleSave} disabled={isPending}>
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Simpan
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {/* Tabel Jadwal */}
      {schedules.length === 0 ? (
        <EmptyState
          title="Belum ada jadwal scraping"
          description="Buat jadwal agar harga bahan diambil otomatis secara berkala dari toko online."
        />
      ) : (
        <TableWrap>
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr>
                <Th>Nama Jadwal</Th>
                <Th>Item &amp; Daerah</Th>
                <Th>Jadwal</Th>
                <Th>Eksekusi Terakhir</Th>
                <Th>Harga Terakhir</Th>
                <Th>Status</Th>
                <Th className="text-right">Aksi</Th>
              </tr>
            </thead>
            <tbody>
              {schedules.map((schedule) => (
                <Tr key={schedule.id}>
                  <Td>
                    <div className="font-medium text-charcoal-50">{schedule.name}</div>
                    {schedule.description && (
                      <div className="mt-0.5 text-xs text-charcoal-500">{schedule.description}</div>
                    )}
                    <div className="mt-1 flex items-center gap-1 text-xs text-charcoal-500">
                      <Globe className="h-3 w-3" />
                      {schedule.sourceKey}
                    </div>
                  </Td>
                  <Td>
                    <div className="text-charcoal-100">{schedule.itemName}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-charcoal-500">
                      <MapPin className="h-3 w-3" />
                      {schedule.region?.name ?? schedule.regionId}
                    </div>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1 font-mono text-xs text-charcoal-200">
                      <Clock className="h-3 w-3" />
                      {schedule.cronExpression}
                    </div>
                    <div className="mt-0.5 text-xs text-charcoal-500">{schedule.timezone}</div>
                    <div className="mt-0.5 text-xs text-charcoal-500">
                      Berikut: {formatDateTime(schedule.nextRunAt)}
                    </div>
                  </Td>
                  <Td className="text-xs text-charcoal-400">
                    {formatDateTime(schedule.lastRunAt)}
                    {schedule.lastMessage && (
                      <div className="mt-0.5 max-w-[220px] truncate text-charcoal-500" title={schedule.lastMessage}>
                        {schedule.lastMessage}
                      </div>
                    )}
                  </Td>
                  <Td>{formatRupiah(schedule.lastPrice)}</Td>
                  <Td>
                    {schedule.isActive ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                        Aktif
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-charcoal-700/60 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-charcoal-300">
                        Nonaktif
                      </span>
                    )}
                    {schedule.lastStatus === "FAILED" && (
                      <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-red-300">
                        Gagal
                      </div>
                    )}
                  </Td>
                  <Td>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleRunNow(schedule)}
                        disabled={isPending || runningId === schedule.id}
                        className="flex items-center gap-1 rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors disabled:opacity-50"
                        title="Jalankan sekarang"
                      >
                        {runningId === schedule.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        Jalankan
                      </button>
                      <button
                        onClick={() => handleToggleActive(schedule)}
                        disabled={isPending}
                        className="rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors disabled:opacity-50"
                      >
                        {schedule.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                      <button
                        onClick={() => openEditForm(schedule)}
                        className="flex items-center gap-1 rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors"
                        title="Ubah"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {canManage && (
                        <button
                          onClick={() => handleDelete(schedule)}
                          className="flex items-center gap-1 rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
                          title="Hapus"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
