"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  TrendingDown,
  TrendingUp,
  Minus,
  History,
  Search,
  Loader2,
  LineChart,
  Table,
} from "lucide-react";
import { Badge } from "@/components/ui";
import {
  getHargaHistory,
  getPriceTrend,
  type HargaHistoryEntry,
  type PriceTrend,
  type Region,
  type TrendPoint,
} from "@/lib/hargaClient";

interface Props {
  regions: Region[];
}

/** Label jenis perubahan harga pada riwayat. */
const CHANGE_TYPE_LABEL: Record<string, string> = {
  CREATED: "Dibuat",
  UPDATED: "Diubah",
  IMPORTED: "Impor Excel",
  SCRAPED: "Scraping",
};

const formatPrice = (price: number) => `Rp ${price.toLocaleString("id-ID")}`;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function HargaTrendPanel({ regions }: Props) {
  const router = useRouter();
  const [itemName, setItemName] = useState("");
  const [regionId, setRegionId] = useState("");
  const [trend, setTrend] = useState<PriceTrend | null>(null);
  const [history, setHistory] = useState<HargaHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Dropdown suggestion ditutup manual saat item dipilih.
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);

  // Muat riwayat perubahan harga terbaru sebagai sumber daftar item —
  // item yang punya riwayat bisa langsung dipilih untuk melihat trennya.
  useEffect(() => {
    let cancelled = false;

    getHargaHistory({ limit: 100 })
      .then((rows) => {
        if (cancelled) return;
        setHistory(rows);
      })
      .catch(() => {
        // Riwayat kosong bukan kondisi fatal — tren tetap bisa dicari manual.
        if (!cancelled) setHistory([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Daftar nama item unik dari riwayat, untuk autocomplete.
  const itemSuggestions = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of history) {
      const key = row.itemName.toLowerCase();
      if (!names.has(key)) names.set(key, row.itemName);
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
  }, [history]);

  const filteredSuggestions = useMemo(() => {
    if (itemName.trim().length < 2) return [];
    const q = itemName.toLowerCase();
    return itemSuggestions
      .filter((n) => n.toLowerCase().includes(q))
      .slice(0, 10);
  }, [itemName, itemSuggestions]);

  const loadTrend = async (name: string, rid: string) => {
    if (!name.trim()) {
      setTrend(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [t, h] = await Promise.all([
        getPriceTrend({ itemName: name, regionId: rid || undefined }),
        getHargaHistory({ itemName: name, regionId: rid || undefined, limit: 100 }),
      ]);
      setTrend(t);
      setHistory(h);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat tren harga");
      setTrend(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadTrend(itemName, regionId);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-sm font-medium text-charcoal-400 hover:text-charcoal-50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">
            Tren Harga
          </h1>
          <p className="text-sm text-charcoal-400">
            Riwayat perubahan harga material dari waktu ke waktu
          </p>
        </div>
      </div>

      {/* Filter */}
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border bg-charcoal-800/80 p-4 shadow-sm"
      >
        <div className="grid gap-3 md:grid-cols-[1fr_240px_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-400" />
            <input
              value={itemName}
              onChange={(e) => {
                setItemName(e.target.value);
                setSuggestionsOpen(true);
              }}
              placeholder="Ketik nama item (contoh: Semen Portland)..."
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 pl-10 pr-3 py-2.5 text-sm text-charcoal-50 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
            />
            {suggestionsOpen && filteredSuggestions.length > 0 && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-white/10 bg-charcoal-800 shadow-lg overflow-hidden">
                {filteredSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setItemName(s);
                      setSuggestionsOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-charcoal-200 hover:bg-desert-400/10 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <select
            value={regionId}
            onChange={(e) => setRegionId(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm text-charcoal-50 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          >
            <option value="">Semua Daerah</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.code})
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={isLoading}
            className="rounded-full border border-desert-400/30 bg-desert-400/10 px-5 py-2 text-sm font-semibold text-desert-400 transition-all hover:border-desert-400/60 hover:bg-desert-400/20 disabled:opacity-50"
          >
            {isLoading ? "Memuat..." : "Tampilkan"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {isLoading && (
        <div className="rounded-lg border bg-charcoal-800/80 p-10 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-desert-300 mb-3" />
          <p className="text-charcoal-400 text-sm">Memuat tren harga...</p>
        </div>
      )}

      {!isLoading && trend && (
        <>
          {/* Ringkasan */}
          <div className="grid gap-4 md:grid-cols-4">
            <StatCard
              label="Harga Awal"
              value={trend.startPrice !== null ? formatPrice(trend.startPrice) : "-"}
              sub={trend.points.length > 0 ? formatDate(trend.points[0].changedAt) : ""}
              color="bg-charcoal-900/60 border-white/10 text-charcoal-200"
              icon={<History className="h-5 w-5" />}
            />
            <StatCard
              label="Harga Terakhir"
              value={trend.endPrice !== null ? formatPrice(trend.endPrice) : "-"}
              sub={trend.points.length > 0 ? formatDate(trend.points[trend.points.length - 1].changedAt) : ""}
              color="bg-desert-400/10 border-desert-400/25 text-desert-300"
              icon={<LineChart className="h-5 w-5" />}
            />
            <StatCard
              label="Perubahan"
              value={
                trend.changeAmount !== null
                  ? `${trend.changeAmount >= 0 ? "+" : ""}${formatPrice(trend.changeAmount)}`
                  : "-"
              }
              sub={
                trend.changePct !== null ? `${trend.changePct.toFixed(1)}% dari harga awal` : ""
              }
              color={
                (trend.changeAmount ?? 0) > 0
                  ? "bg-red-500/10 border-red-400/30 text-red-300"
                  : (trend.changeAmount ?? 0) < 0
                    ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-300"
                    : "bg-charcoal-900/60 border-white/10 text-charcoal-400"
              }
              icon={
                (trend.changeAmount ?? 0) > 0 ? (
                  <TrendingUp className="h-5 w-5" />
                ) : (trend.changeAmount ?? 0) < 0 ? (
                  <TrendingDown className="h-5 w-5" />
                ) : (
                  <Minus className="h-5 w-5" />
                )
              }
            />
            <StatCard
              label="Jumlah Perubahan"
              value={String(trend.changeCount)}
              sub="perubahan harga tercatat"
              color="bg-violet-500/10 border-purple-200 text-violet-300"
              icon={<Table className="h-5 w-5" />}
            />
          </div>

          {/* Chart tren */}
          {trend.points.length > 0 && (
            <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07]">
                <h3 className="text-sm font-semibold text-charcoal-50">
                  Grafik Harga — {trend.itemName}
                </h3>
              </div>
              <TrendChart points={trend.points} />
            </div>
          )}

          {/* Riwayat */}
          <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-charcoal-50">
                Riwayat Perubahan Harga ({history.length})
              </h3>
            </div>
            {history.length === 0 ? (
              <div className="py-12 text-center">
                <History className="mx-auto h-10 w-10 text-charcoal-500 mb-3" />
                <p className="text-charcoal-400 text-sm">
                  Belum ada riwayat perubahan harga untuk item ini.
                </p>
                <p className="text-charcoal-500 text-xs mt-1">
                  Riwayat tercatat otomatis setiap kali harga diimport atau diubah.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.07]">
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Waktu
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Item
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Daerah
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Harga Lama
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Harga Baru
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Selisih
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">
                        Jenis
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {history.map((row) => {
                      const diff =
                        row.previousPrice !== null ? row.price - row.previousPrice : null;
                      return (
                        <tr key={row.id} className="hover:bg-charcoal-900/60 transition-colors">
                          <td className="px-4 py-3 text-charcoal-300">
                            {formatDateTime(row.changedAt)}
                          </td>
                          <td className="px-4 py-3 font-medium text-charcoal-50">
                            {row.itemName}
                            <span className="ml-2 text-xs text-charcoal-500">{row.unit}</span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="default">{row.regionCode}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-charcoal-400">
                            {row.previousPrice !== null ? formatPrice(row.previousPrice) : "-"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-charcoal-50">
                            {formatPrice(row.price)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono ${
                              diff === null
                                ? "text-charcoal-500"
                                : diff > 0
                                  ? "text-red-300"
                                  : diff < 0
                                    ? "text-emerald-300"
                                    : "text-charcoal-400"
                            }`}
                          >
                            {diff === null
                              ? "-"
                              : `${diff > 0 ? "+" : ""}${formatPrice(diff)}`}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              tone={
                                row.changeType === "UPDATED"
                                  ? "warning"
                                  : row.changeType === "IMPORTED"
                                    ? "info"
                                    : "default"
                              }
                            >
                              {CHANGE_TYPE_LABEL[row.changeType] ?? row.changeType}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {!isLoading && !trend && !error && (
        <div className="rounded-lg border border-dashed bg-charcoal-800/80 p-10 text-center">
          <LineChart className="mx-auto h-10 w-10 text-charcoal-500 mb-3" />
          <p className="text-charcoal-400 font-medium">
            Pilih item untuk melihat tren harganya
          </p>
          <p className="text-sm text-charcoal-400 mt-1">
            Riwayat harga tercatat otomatis saat import Excel, scraping, atau ubah manual.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Grafik tren harga digambar sendiri dengan SVG.
 *
 * Proyek ini tidak memakai library chart, jadi garis, area, dan titik
 * digambar manual. Skala Y dihitung dari min/max data, dengan padding
 * supaya garis tidak menempel tepi.
 */
function TrendChart({ points }: { points: TrendPoint[] }) {
  const width = 900;
  const height = 260;
  const padding = { top: 20, right: 20, bottom: 36, left: 78 };

  if (points.length === 0) return null;

  const prices = points.map((p) => p.price);
  const rawMin = Math.min(...prices);
  const rawMax = Math.max(...prices);
  // Padding 10% supaya fluktuasi kecil tetap terlihat.
  const span = rawMax - rawMin || Math.max(rawMax * 0.1, 1);
  const min = rawMin - span * 0.1;
  const max = rawMax + span * 0.1;

  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const xFor = (i: number) =>
    padding.left +
    (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);

  const yFor = (price: number) =>
    padding.top + innerH - ((price - min) / (max - min)) * innerH;

  const linePoints = points.map((p, i) => `${xFor(i)},${yFor(p.price)}`).join(" ");
  const areaPoints = `${padding.left},${padding.top + innerH} ${linePoints} ${xFor(
    points.length - 1
  )},${padding.top + innerH}`;

  // Lima garis bantu horizontal dengan label harga.
  const gridLines = Array.from({ length: 5 }, (_, i) => {
    const ratio = i / 4;
    const y = padding.top + innerH - ratio * innerH;
    const value = min + ratio * (max - min);
    return { y, value };
  });

  // Maksimal 7 label sumbu X supaya tidak bertumpuk.
  const labelStep = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className="p-4">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        style={{ maxHeight: 300 }}
        role="img"
        aria-label="Grafik tren harga"
      >
        <defs>
          <linearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(212 175 55)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="rgb(212 175 55)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {gridLines.map((g, i) => (
          <g key={`grid-${i}`}>
            <line
              x1={padding.left}
              y1={g.y}
              x2={width - padding.right}
              y2={g.y}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth={1}
            />
            <text
              x={padding.left - 10}
              y={g.y + 4}
              textAnchor="end"
              fontSize={10}
              fill="rgb(140 140 140)"
            >
              {Math.round(g.value).toLocaleString("id-ID")}
            </text>
          </g>
        ))}

        {points.length > 1 && (
          <polygon points={areaPoints} fill="url(#trendArea)" />
        )}
        <polyline
          points={linePoints}
          fill="none"
          stroke="rgb(212 175 55)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((p, i) => (
          <g key={`pt-${i}`}>
            <circle cx={xFor(i)} cy={yFor(p.price)} r={3.5} fill="rgb(212 175 55)" />
            <title>
              {`${formatDateTime(p.changedAt)}\n${formatPrice(p.price)}`}
            </title>
          </g>
        ))}

        {points.map((p, i) =>
          i % labelStep === 0 ? (
            <text
              key={`x-${i}`}
              x={xFor(i)}
              y={height - 12}
              textAnchor="middle"
              fontSize={10}
              fill="rgb(140 140 140)"
            >
              {formatDate(p.changedAt)}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

/** Kartu statistik ringkas untuk halaman tren. */
function StatCard({
  label,
  value,
  sub,
  color,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  color: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-4 ${color}`}>
      <div className="flex items-center gap-2 mb-2">
        <span className="opacity-80">{icon}</span>
        <span className="text-xs font-medium uppercase tracking-wider opacity-80">{label}</span>
      </div>
      <p className="text-xl font-bold">{value}</p>
      {sub && <p className="mt-1 text-xs opacity-70">{sub}</p>}
    </div>
  );
}
