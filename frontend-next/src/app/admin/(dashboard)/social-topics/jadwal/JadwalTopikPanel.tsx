"use client";

import { useState, useEffect, useCallback, useTransition } from "react";
import {
  ArrowLeft,
  Bookmark,
  Clock,
  Code,
  Globe,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { Button, Input, Label, Textarea } from "@/components/ui";
import { TableWrap, Th, Td, Tr, EmptyState, Panel } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  createTopicSchedule,
  deleteTopicSchedule,
  getTopicSchedules,
  runTopicSchedule,
  updateTopicSchedule,
} from "@/lib/socialTopicClient";
import type {
  TopicSchedule,
  TopicScheduleInput,
  TopicScheduleSummary,
  TopicSchedulerStatus,
  TopicSearchSource,
} from "@/lib/socialTopicResources";

// ============================================================================
// Konstanta & util
// ============================================================================

/**
 * Preset cron yang lazim dipakai untuk monitoring topik.
 *
 * Format 5 field: menit jam hari-bulan hari-minggu.
 */
const CRON_PRESETS: Array<{ label: string; value: string; hint: string }> = [
  { label: "Setiap hari 06:00", value: "0 6 * * *", hint: "Pagi, sebelum jam kerja" },
  { label: "Setiap hari 12:00", value: "0 12 * * *", hint: "Siang hari" },
  { label: "Setiap hari 19:00", value: "0 19 * * *", hint: "Sore hari" },
  { label: "Setiap 6 jam", value: "0 */6 * * *", hint: "4 kali sehari" },
  { label: "Setiap hari kerja (Sen–Jum)", value: "0 7 * * 1-5", hint: "Senin sampai Jumat" },
  { label: "Setiap minggu (Senin 06:00)", value: "0 6 * * 1", hint: "Awal minggu" },
  { label: "Setiap bulan (tanggal 1)", value: "0 6 1 * *", hint: "Awal bulan" },
];

const DEFAULT_TIMEZONE = "Asia/Jakarta";

/** Batas jumlah topik per sumber — sama dengan batas backend (1–50). */
const LIMIT_MIN = 1;
const LIMIT_MAX = 50;
const LIMIT_DEFAULT = 10;

/** Sumber riset yang bisa dijadwalkan. */
const SOURCE_OPTIONS: Array<{ value: TopicSearchSource; label: string }> = [
  { value: "INSTAGRAM", label: "Instagram (hashtag)" },
  { value: "THREADS", label: "Threads (hashtag)" },
  { value: "GOOGLE_NEWS", label: "Google News (RSS)" },
  { value: "FACEBOOK", label: "Facebook (hashtag)" },
];

/** Ikon per sumber — dipakai di badge tabel. */
const SOURCE_ICONS: Record<TopicSearchSource, typeof Bookmark> = {
  INSTAGRAM: Bookmark,
  THREADS: Code,
  GOOGLE_NEWS: Globe,
  FACEBOOK: Bookmark,
};

interface ScheduleForm {
  name: string;
  description: string;
  keyword: string;
  sources: TopicSearchSource[];
  limitPerSource: number;
  cronExpression: string;
  timezone: string;
  saveTopics: boolean;
  isActive: boolean;
}

const EMPTY_FORM: ScheduleForm = {
  name: "",
  description: "",
  keyword: "",
  sources: ["GOOGLE_NEWS"],
  limitPerSource: LIMIT_DEFAULT,
  cronExpression: "0 6 * * *",
  timezone: DEFAULT_TIMEZONE,
  saveTopics: true,
  isActive: true,
};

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

/**
 * Ubah ekspresi cron menjadi keterangan bahasa manusia.
 *
 * Menangani pola yang paling sering dipakai admin. Ekspresi di luar pola itu
 * ditampilkan apa adanya — memalsukan keterangan yang tak akurat lebih
 * buruk daripada menampilkan string mentahnya.
 */
function describeCron(expression: string): string {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return expression;

  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;

  const time =
    minute === "*" && hour === "*"
      ? "setiap menit"
      : minute.startsWith("*/")
        ? `setiap ${minute.slice(2)} menit`
        : hour.startsWith("*/")
          ? `setiap ${hour.slice(2)} jam`
          : `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;

  const days: string[] = [];
  if (dayOfWeek !== "*") {
    const names: Record<string, string> = {
      "1": "Senin",
      "2": "Selasa",
      "3": "Rabu",
      "4": "Kamis",
      "5": "Jumat",
      "6": "Sabtu",
      "0": "Minggu",
    };
    days.push(dayOfWeek === "1-5" ? "Senin–Jumat" : (names[dayOfWeek] ?? dayOfWeek));
  }
  if (dayOfMonth !== "*") days.push(`tanggal ${dayOfMonth}`);
  if (month !== "*") days.push(`bulan ${month}`);

  const when = days.length > 0 ? days.join(", ") : "setiap hari";
  return `${time} · ${when}`;
}

// ============================================================================
// Komponen
// ============================================================================

export function JadwalTopikPanel() {
  const [schedules, setSchedules] = useState<TopicSchedule[]>([]);
  const [summary, setSummary] = useState<TopicScheduleSummary | null>(null);
  const [scheduler, setScheduler] = useState<TopicSchedulerStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
      const result = await getTopicSchedules({ includeInactive: true });
      setSchedules(result.schedules);
      setSummary(result.summary);
      setScheduler(result.scheduler);
      setError(null);
    } catch (err) {
      setError(formatAdminError(err, "Gagal memuat jadwal scraping topik"));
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
    setForm({ ...EMPTY_FORM });
  };

  const openEditForm = (schedule: TopicSchedule) => {
    setEditingId(schedule.id);
    setForm({
      name: schedule.name,
      description: schedule.description ?? "",
      keyword: schedule.keyword,
      // Fallback ke sumber bawaan kalau data lama kosong — `<select>`/
      // checkbox tanpa opsi yang cocok akan mengirim nilai tak dikenal.
      sources:
        schedule.sources.length > 0
          ? schedule.sources
          : (["GOOGLE_NEWS"] as TopicSearchSource[]),
      limitPerSource: schedule.limitPerSource,
      cronExpression: schedule.cronExpression,
      timezone: schedule.timezone || DEFAULT_TIMEZONE,
      saveTopics: schedule.saveTopics,
      isActive: schedule.isActive,
    });
  };

  const toggleSource = (source: TopicSearchSource) => {
    if (!form) return;
    const next = form.sources.includes(source)
      ? form.sources.filter((item) => item !== source)
      : [...form.sources, source];
    setForm({ ...form, sources: next });
  };

  const handleSave = () => {
    if (!form) return;

    if (!form.name.trim() || !form.keyword.trim() || form.sources.length === 0) {
      setError("Nama jadwal, kata kunci, dan minimal satu sumber wajib diisi.");
      return;
    }

    const payload: TopicScheduleInput = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      keyword: form.keyword.trim(),
      sources: form.sources,
      limitPerSource: form.limitPerSource,
      cronExpression: form.cronExpression.trim(),
      timezone: form.timezone.trim() || DEFAULT_TIMEZONE,
      saveTopics: form.saveTopics,
      isActive: form.isActive,
    };

    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        if (editingId) {
          await updateTopicSchedule(editingId, payload);
          setNotice(`Jadwal "${payload.name}" berhasil diperbarui.`);
        } else {
          await createTopicSchedule(payload);
          setNotice(`Jadwal "${payload.name}" berhasil dibuat.`);
        }
        setForm(null);
        setEditingId(null);
        await loadData();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menyimpan jadwal"));
      }
    });
  };

  const handleToggleActive = (schedule: TopicSchedule) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        await updateTopicSchedule(schedule.id, { isActive: !schedule.isActive });
        setNotice(
          `Jadwal "${schedule.name}" ${schedule.isActive ? "dinonaktifkan" : "diaktifkan"}.`
        );
        await loadData();
      } catch (err) {
        setError(formatAdminError(err, "Gagal mengubah status jadwal"));
      }
    });
  };

  const handleRunNow = (schedule: TopicSchedule) => {
    setRunningId(schedule.id);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await runTopicSchedule(schedule.id);
        if (result.schedule.lastStatus === "FAILED") {
          setError(
            `Jadwal "${schedule.name}" gagal: ${result.schedule.lastMessage ?? "tidak diketahui"}`
          );
        } else {
          const found = result.schedule.lastTopicCount ?? 0;
          setNotice(
            `Jadwal "${schedule.name}" selesai — ${found} topik ditemukan.`
          );
        }
        await loadData();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menjalankan jadwal"));
      } finally {
        setRunningId(null);
      }
    });
  };

  const handleDelete = (schedule: TopicSchedule) => {
    ask({
      title: `Hapus jadwal "${schedule.name}"?`,
      description:
        "Jadwal akan dihapus beserta task cron-nya. Riwayat eksekusi tetap tersimpan.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        void (async () => {
          try {
            await deleteTopicSchedule(schedule.id);
            setNotice(`Jadwal "${schedule.name}" berhasil dihapus.`);
            await loadData();
          } catch (err) {
            setError(formatAdminError(err, "Gagal menghapus jadwal"));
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
        <span>Memuat jadwal scraping topik…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <Link
            href="/admin/social-topics"
            className="mb-2 inline-flex items-center gap-1 text-xs text-charcoal-400 hover:text-desert-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Riset Topik
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">
            Jadwal Scraping Topik
          </h1>
          <p className="mt-1 text-sm text-charcoal-400">
            Cari topik media sosial secara otomatis per jadwal dan simpan hasilnya ke daftar topik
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
            { label: "Gagal Terakhir", value: summary.failedLastRun },
            {
              label: "Task Terdaftar",
              value: scheduler?.registeredTasks ?? 0,
            },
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

      {/*
        Notifikasi aksi harus di level halaman, bukan di dalam dialog — kalau
        disimpan di state dialog, lenyap saat dialog ditutup. Letakkan di
        ATAS area aksi supaya tak jatuh jauh di bawah fold.
      */}
      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 rounded p-0.5 text-red-300/70 transition hover:bg-red-500/20 hover:text-red-100"
            title="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 rounded p-0.5 text-emerald-300/70 transition hover:bg-emerald-500/20 hover:text-emerald-100"
            title="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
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
                  placeholder="mis. Pantau konstruksi Jakarta"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-keyword">Kata Kunci *</Label>
                <Input
                  id="schedule-keyword"
                  value={form.keyword}
                  onChange={(e) => setForm({ ...form, keyword: e.target.value })}
                  placeholder="mis. konstruksi jakarta"
                />
                <p className="text-xs text-charcoal-500">
                  Dipakai sebagai hashtag (IG/Threads) dan query pencarian (Google News).
                </p>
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
                  5 field: menit jam hari-bulan hari-minggu — {describeCron(form.cronExpression)}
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
                <Label htmlFor="schedule-limit">Jumlah Topik per Sumber</Label>
                <Input
                  id="schedule-limit"
                  type="number"
                  min={LIMIT_MIN}
                  max={LIMIT_MAX}
                  value={form.limitPerSource}
                  onChange={(e) => {
                    // Nilai diklem agar tak pernah melewati batas backend —
                    // kalau lolos, server membalas 422 "Validation failed"
                    // tanpa menunjuk field yang salah.
                    const raw = Number(e.target.value);
                    const next = Number.isFinite(raw) ? raw : LIMIT_DEFAULT;
                    setForm({
                      ...form,
                      limitPerSource: Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, Math.trunc(next))),
                    });
                  }}
                />
                <p className="text-xs text-charcoal-500">
                  Rentang {LIMIT_MIN}–{LIMIT_MAX} topik per sumber.
                </p>
              </div>
            </div>

            {/* Sumber riset — checkbox, bukan select, karena bisa pilih banyak. */}
            <div className="space-y-1.5">
              <Label>Sumber Riset *</Label>
              <div className="flex flex-wrap gap-2">
                {SOURCE_OPTIONS.map((option) => {
                  const active = form.sources.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleSource(option.value)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                        active
                          ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                          : "border-white/10 bg-charcoal-700/50 text-charcoal-300 hover:bg-charcoal-700"
                      }`}
                    >
                      {active ? <Bookmark className="h-3 w-3" /> : null}
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {form.sources.length === 0 && (
                <p className="text-xs text-red-300">
                  Pilih minimal satu sumber riset.
                </p>
              )}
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

            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm text-charcoal-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-white/20 bg-charcoal-900 accent-desert-400"
                />
                Aktifkan jadwal
              </label>
              <label className="flex items-center gap-2 text-sm text-charcoal-300">
                <input
                  type="checkbox"
                  checked={form.saveTopics}
                  onChange={(e) => setForm({ ...form, saveTopics: e.target.checked })}
                  className="h-4 w-4 rounded border-white/20 bg-charcoal-900 accent-desert-400"
                />
                Simpan hasil ke daftar topik
              </label>
            </div>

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
          title="Belum ada jadwal scraping topik"
          description="Buat jadwal agar topik media sosial dipantau otomatis secara berkala."
        />
      ) : (
        <TableWrap>
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr>
                <Th>Nama Jadwal</Th>
                <Th>Kata Kunci &amp; Sumber</Th>
                <Th>Jadwal</Th>
                <Th>Eksekusi Terakhir</Th>
                <Th>Topik</Th>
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
                  </Td>
                  <Td>
                    <div className="text-charcoal-100">{schedule.keyword}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {schedule.sources.map((source) => {
                        const Icon = SOURCE_ICONS[source] ?? Globe;
                        return (
                          <span
                            key={source}
                            className="inline-flex items-center gap-1 rounded border border-white/10 bg-charcoal-700/50 px-1.5 py-0.5 text-[10px] font-medium text-charcoal-300"
                          >
                            <Icon className="h-2.5 w-2.5" />
                            {source}
                          </span>
                        );
                      })}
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
                      <div
                        className="mt-0.5 max-w-[220px] truncate text-charcoal-500"
                        title={schedule.lastMessage}
                      >
                        {schedule.lastMessage}
                      </div>
                    )}
                  </Td>
                  <Td>
                    <span className="font-display text-lg font-semibold text-charcoal-50">
                      {schedule.lastTopicCount ?? "—"}
                    </span>
                  </Td>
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
                      <button
                        onClick={() => handleDelete(schedule)}
                        className="flex items-center gap-1 rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
