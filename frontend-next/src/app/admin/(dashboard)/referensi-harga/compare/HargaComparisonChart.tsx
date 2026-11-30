"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  TrendingDown,
  TrendingUp,
  Minus,
  BarChart2,
  Table,
  Filter,
  Search,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui";
import {
  getHargaReferensiList,
  type HargaReferensi,
  type Region,
} from "@/lib/hargaClient";

interface PriceData {
  id: string;
  price: string;
  region: Region;
  source: string | null;
  sourceUrl: string | null;
  unit: string;
  currency: string;
  validFrom: string | null;
  validUntil: string | null;
  updatedAt: string;
}

interface ComparisonResult {
  itemName: string;
  prices: PriceData[];
  statistics: {
    count: number;
    min: number;
    max: number;
    average: number;
    range: number;
    rangePct: number;
  } | null;
  lowest: { itemName: string; price: string; region: Region } | null;
  highest: { itemName: string; price: string; region: Region } | null;
  average: number | null;
}

interface AggregatedItem {
  itemName: string;
  unit: string;
  prices: Array<{
    regionCode: string;
    regionName: string;
    price: number;
    isLowest: boolean;
    isHighest: boolean;
  }>;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  range: number;
  rangePct: number;
}

interface Props {
  regions: Region[];
}

export function HargaComparisonChart({ regions }: Props) {
  const router = useRouter();
  const [allPrices, setAllPrices] = useState<ComparisonResult[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [itemName, setItemName] = useState("");
  const [isLoadingAll, setIsLoadingAll] = useState(true);
  const [activeTab, setActiveTab] = useState<"compare" | "all">("compare");
  const [suggestions, setSuggestions] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      try {
        // Ambil seluruh data harga sekali, lalu turunkan ke perbandingan
        // per item secara lokal. Versi lama memanggil /compare untuk tiap
        // nama item — 50 request beruntun yang lambat dan mudah kena rate limit.
        //
        // Backend membatasi `pageSize` maksimal 100, jadi satu request saja
        // TIDAK cukup: data di luar 100 baris terpotong tanpa pemberitahuan. Karena itu
        // halaman diambil bertahap sampai seluruh `totalPages` terlcovered.
        const rows: HargaReferensi[] = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const res = await getHargaReferensiList({ page, pageSize: 100 });
          if (cancelled) return;

          rows.push(...res.data);
          totalPages = res.meta.totalPages || 1;
          page += 1;
        }
        if (cancelled) return;

        // Kelompokkan harga per nama item (huruf besar-kecil dianggap sama).
        const byItem = new Map<string, PriceData[]>();
        for (const row of rows) {
          const key = row.itemName.toLowerCase();
          const list = byItem.get(key) ?? [];
          list.push({
            id: row.id,
            price: row.price,
            region: row.region,
            source: row.source,
            sourceUrl: row.sourceUrl,
            unit: row.unit,
            currency: row.currency,
            validFrom: row.validFrom,
            validUntil: row.validUntil,
            updatedAt: row.updatedAt,
          });
          byItem.set(key, list);
        }

        const comparisons: ComparisonResult[] = [];
        for (const [key, prices] of byItem.entries()) {
          if (prices.length === 0) continue;

          const numbers = prices.map((p) => Number(p.price));
          const min = Math.min(...numbers);
          const max = Math.max(...numbers);
          const average = numbers.reduce((a, b) => a + b, 0) / numbers.length;

          const sorted = [...prices].sort((a, b) => Number(a.price) - Number(b.price));
          const lowest = sorted[0];
          const highest = sorted[sorted.length - 1];

          comparisons.push({
            itemName: key,
            prices,
            statistics: {
              count: numbers.length,
              min,
              max,
              average,
              range: max - min,
              rangePct: min > 0 ? ((max - min) / min) * 100 : 0,
            },
            lowest: lowest
              ? ({ ...lowest, itemName: key, region: lowest.region } as ComparisonResult["lowest"])
              : null,
            highest: highest
              ? ({ ...highest, itemName: key, region: highest.region } as ComparisonResult["highest"])
              : null,
            average,
          });
        }

        // Nama item asli (bukan lowercase) supaya tampilan konsisten dengan daftar.
        const originalNames = new Map<string, string>();
        for (const row of rows) {
          originalNames.set(row.itemName.toLowerCase(), row.itemName);
        }
        const withNames = comparisons.map((c) => ({
          ...c,
          itemName: originalNames.get(c.itemName.toLowerCase()) ?? c.itemName,
        }));

        if (!cancelled) setAllPrices(withNames);
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setIsLoadingAll(false);
      }
    }

    fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Saran nama item dihitung dari data harga yang sudah dimuat.
  //
  // Penulisan state-nya ditunda ke microtask supaya tidak memicu render
  // berantai (aturan `react-hooks/set-state-in-effect`): menulis state
  // secara sinkron di dalam efek discouraged oleh React.
  useEffect(() => {
    if (itemName.length < 2) {
      queueMicrotask(() => {
        setSuggestions([]);
      });
      return;
    }
    const filtered = allPrices
      .filter((p) => p.itemName.toLowerCase().includes(itemName.toLowerCase()))
      .map((p) => p.itemName);
    const unique = filtered.filter((v, i, a) => a.indexOf(v) === i);
    queueMicrotask(() => {
      setSuggestions(unique.slice(0, 10));
    });
  }, [itemName, allPrices]);

  const currentComparison = useMemo(() => {
    return allPrices.find((p) => p.itemName.toLowerCase() === itemName.toLowerCase());
  }, [allPrices, itemName]);

  const aggregatedData = useMemo(() => {
    const itemMap = new Map<string, AggregatedItem>();

    for (const comparison of allPrices) {
      if (comparison.prices.length === 0) continue;
      const itemName = comparison.itemName;
      const unit = comparison.prices[0]?.unit || "unit";

      if (!itemMap.has(itemName)) {
        itemMap.set(itemName, { itemName, unit, prices: [], avgPrice: 0, minPrice: 0, maxPrice: 0, range: 0, rangePct: 0 });
      }

      const item = itemMap.get(itemName)!;
      for (const price of comparison.prices) {
        const priceNum = Number(price.price);
        item.prices.push({
          regionCode: price.region.code,
          regionName: price.region.name,
          price: priceNum,
          isLowest: priceNum === comparison.statistics?.min,
          isHighest: priceNum === comparison.statistics?.max,
        });
      }
    }

    for (const item of itemMap.values()) {
      if (item.prices.length === 0) continue;
      const prices = item.prices.map((p) => p.price);
      item.minPrice = Math.min(...prices);
      item.maxPrice = Math.max(...prices);
      item.avgPrice = prices.reduce((a, b) => a + b, 0) / prices.length;
      item.range = item.maxPrice - item.minPrice;
      item.rangePct = item.minPrice > 0 ? ((item.maxPrice - item.minPrice) / item.minPrice) * 100 : 0;
      item.prices.sort((a, b) => a.price - b.price);
      item.prices = item.prices.map((p, idx, arr) => ({ ...p, isLowest: idx === 0, isHighest: idx === arr.length - 1 }));
    }

    return Array.from(itemMap.values()).sort((a, b) => a.itemName.localeCompare(b.itemName));
  }, [allPrices]);

  const filteredAggregatedData = useMemo(() => {
    if (selectedRegions.length === 0) return aggregatedData;
    return aggregatedData
      .map((item) => ({ ...item, prices: item.prices.filter((p) => selectedRegions.includes(p.regionCode)) }))
      .filter((item) => item.prices.length > 0);
  }, [aggregatedData, selectedRegions]);

  const formatPrice = (price: number) => `Rp ${price.toLocaleString("id-ID")}`;

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  };

  const filteredPrices = currentComparison?.prices.filter(
    (p) => selectedRegions.length === 0 || selectedRegions.includes(p.region.code)
  ) ?? [];

  const rowBg = (idx: number, arr: PriceData[]) =>
    idx === 0 ? "bg-emerald-50/50" : idx === arr.length - 1 ? "bg-red-50/50" : "";

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-sm font-medium text-charcoal-400 hover:text-charcoal-50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Bandingkan Harga</h1>
          <p className="text-sm text-charcoal-400">Analisis dan bandingkan harga material di berbagai daerah</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        {[
          { key: "compare", label: "Cari Item", icon: Search },
          { key: "all", label: "Semua Perbandingan", icon: Table },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key as typeof activeTab)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === key
                ? "border-desert-400 text-desert-300"
                : "border-transparent text-charcoal-400 hover:text-charcoal-200"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Search Tab */}
      {activeTab === "compare" && (
        <div className="space-y-4">
          {/* Search Input */}
          <div className="rounded-lg border bg-charcoal-800/80 p-4 shadow-sm">
            <label className="block text-sm font-medium text-charcoal-200 mb-2">Nama Item</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-400" />
              <input
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Ketik nama item (contoh: Semen Portland)..."
                className="w-full rounded-xl border border-white/10 pl-10 pr-3 py-2.5 text-sm bg-charcoal-900/80 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10 transition-colors"
              />
              {suggestions.length > 0 && (
                <div className="absolute z-20 mt-1 w-full rounded-lg border border-white/10 bg-charcoal-800/80 shadow-lg overflow-hidden">
                  {suggestions.map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => { setItemName(s); setSuggestions([]); }}
                      className="w-full px-4 py-2.5 text-left text-sm hover:bg-desert-400/10 text-charcoal-200 transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Region Filter */}
          <div className="rounded-lg border bg-charcoal-800/80 p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Filter className="h-4 w-4 text-charcoal-400" />
              <span className="text-sm font-medium text-charcoal-200">Filter Region</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedRegions([])}
                className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                  selectedRegions.length === 0
                    ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                    : "border-white/15 text-charcoal-300 hover:bg-charcoal-900/60"
                }`}
              >
                Semua
              </button>
              {regions.map((r) => (
                <button
                  key={r.code}
                  onClick={() => {
                    setSelectedRegions(
                      selectedRegions.includes(r.code)
                        ? selectedRegions.filter((c) => c !== r.code)
                        : [...selectedRegions, r.code]
                    );
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                    selectedRegions.includes(r.code)
                      ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                      : "border-white/15 text-charcoal-300 hover:bg-charcoal-900/60"
                  }`}
                >
                  {r.code}
                </button>
              ))}
            </div>
          </div>

          {/* Statistics Cards */}
          {currentComparison && filteredPrices.length > 0 && currentComparison.statistics && (
            <div className="grid gap-4 md:grid-cols-4">
              <StatCard
                label="Harga Terendah"
                value={formatPrice(currentComparison.statistics.min)}
                sub={currentComparison.lowest?.region.name ?? ""}
                color="bg-emerald-500/10 border-emerald-400/25 text-emerald-300"
                icon={<TrendingDown className="h-5 w-5" />}
              />
              <StatCard
                label="Harga Tertinggi"
                value={formatPrice(currentComparison.statistics.max)}
                sub={currentComparison.highest?.region.name ?? ""}
                color="bg-red-500/10 border-red-400/30 text-red-300"
                icon={<TrendingUp className="h-5 w-5" />}
              />
              <StatCard
                label="Rata-rata"
                value={formatPrice(Math.round(currentComparison.statistics.average))}
                sub={`dari ${currentComparison.statistics.count} data`}
                color="bg-desert-400/10 border-desert-400/25 text-desert-300"
                icon={<Minus className="h-5 w-5" />}
              />
              <StatCard
                label="Selisih"
                value={`${currentComparison.statistics.rangePct.toFixed(1)}%`}
                sub={formatPrice(currentComparison.statistics.range)}
                color="bg-violet-500/10 border-purple-200 text-violet-300"
                icon={<BarChart2 className="h-5 w-5" />}
              />
            </div>
          )}

          {/* Results Table */}
          {currentComparison && filteredPrices.length > 0 && (
            <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.07] bg-gray-50/50">
                <h3 className="text-sm font-semibold text-charcoal-50">
                  Hasil Perbandingan — {currentComparison.itemName}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.07] bg-gray-50/50">
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Rank</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Region</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Harga</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Selisih</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Sumber</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Update</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {filteredPrices.map((item, idx) => {
                      const price = Number(item.price);
                      const diff = currentComparison.statistics
                        ? ((price - currentComparison.statistics.average) / currentComparison.statistics.average) * 100
                        : 0;
                      return (
                        <tr key={item.id} className={rowBg(idx, filteredPrices)}>
                          <td className="px-4 py-3">
                            <Badge tone={idx === 0 ? "success" : idx === filteredPrices.length - 1 ? "destructive" : "default"}>
                              #{idx + 1}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-charcoal-50">{item.region.name}</p>
                            <p className="text-xs text-charcoal-400">{item.region.province} · {item.region.code}</p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <p className="font-mono font-semibold text-charcoal-50">{formatPrice(price)}</p>
                            <p className="text-xs text-charcoal-400">{item.unit}</p>
                          </td>
                          <td className={`px-4 py-3 text-right font-medium ${diff < 0 ? "text-emerald-300" : diff > 0 ? "text-red-300" : "text-charcoal-400"}`}>
                            {diff >= 0 ? "+" : ""}{diff.toFixed(1)}%
                          </td>
                          <td className="px-4 py-3">
                            {item.source ? (
                              <Badge tone="default">{item.source}</Badge>
                            ) : <span className="text-charcoal-400">—</span>}
                          </td>
                          <td className="px-4 py-3 text-sm text-charcoal-400">{formatDate(item.updatedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Empty State */}
          {itemName && !currentComparison && !isLoadingAll && (
            <div className="rounded-lg border border-dashed bg-charcoal-800/80 p-10 text-center">
              <Search className="mx-auto h-10 w-10 text-charcoal-500 mb-3" />
              <p className="text-charcoal-400 font-medium">Tidak ada data untuk &quot;{itemName}&quot;</p>
              <p className="text-sm text-charcoal-400 mt-1">Coba gunakan nama item yang lebih umum.</p>
            </div>
          )}

          {isLoadingAll && (
            <div className="rounded-lg border bg-charcoal-800/80 p-10 text-center">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-desert-300 mb-3" />
              <p className="text-charcoal-400 text-sm">Memuat data perbandingan...</p>
            </div>
          )}
        </div>
      )}

      {/* All Comparisons Tab */}
      {activeTab === "all" && (
        <div className="space-y-4">
          {/* Region Filter */}
          <div className="rounded-lg border bg-charcoal-800/80 p-4 shadow-sm">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setSelectedRegions([])}
                className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                  selectedRegions.length === 0
                    ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                    : "border-white/15 text-charcoal-300 hover:bg-charcoal-900/60"
                }`}
              >
                Semua
              </button>
              {regions.map((r) => (
                <button
                  key={r.code}
                  onClick={() => {
                    setSelectedRegions(
                      selectedRegions.includes(r.code)
                        ? selectedRegions.filter((c) => c !== r.code)
                        : [...selectedRegions, r.code]
                    );
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                    selectedRegions.includes(r.code)
                      ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                      : "border-white/15 text-charcoal-300 hover:bg-charcoal-900/60"
                  }`}
                >
                  {r.code}
                </button>
              ))}
            </div>
          </div>

          {/* Aggregated Table */}
          <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] bg-gray-50/50">
              <h3 className="text-sm font-semibold text-charcoal-50">
                Daftar Perbandingan ({filteredAggregatedData.length} item)
              </h3>
            </div>
            {filteredAggregatedData.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.07] bg-gray-50/50">
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Item</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Unit</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Min</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Max</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Rata-rata</th>
                      <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Selisih %</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Region</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {filteredAggregatedData.map((item) => (
                      <tr key={item.itemName} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-charcoal-50">{item.itemName}</td>
                        <td className="px-4 py-3 text-charcoal-400">{item.unit}</td>
                        <td className="px-4 py-3 text-right font-mono text-emerald-300 font-medium">{formatPrice(item.minPrice)}</td>
                        <td className="px-4 py-3 text-right font-mono text-red-300 font-medium">{formatPrice(item.maxPrice)}</td>
                        <td className="px-4 py-3 text-right font-mono text-charcoal-200">{formatPrice(Math.round(item.avgPrice))}</td>
                        <td className="px-4 py-3 text-right">
                          <Badge tone={item.rangePct > 10 ? "warning" : "default"}>
                            {item.rangePct.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 justify-center">
                            {item.prices.slice(0, 3).map((p) => (
                              <Badge key={p.regionCode} tone={p.isLowest ? "success" : p.isHighest ? "warning" : "default"}>
                                {p.regionCode}
                              </Badge>
                            ))}
                            {item.prices.length > 3 && (
                              <Badge tone="default">+{item.prices.length - 3}</Badge>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center">
                <Table className="mx-auto h-10 w-10 text-charcoal-500 mb-3" />
                <p className="text-charcoal-400 text-sm">
                  {isLoadingAll ? "Memuat data..." : "Tidak ada data perbandingan tersedia"}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Inline stat card for this page
function StatCard({
  label,
  value,
  sub,
  color,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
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
