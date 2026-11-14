"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Globe, Loader2, ExternalLink, AlertCircle, XCircle, Save, CheckCircle } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import {
  createHargaReferensi,
  getOnlineSources,
  getRegions,
  searchOnlinePrices,
  scrapeOnlineUrl,
  type Region,
} from "@/lib/hargaClient";

interface ScrapedPrice {
  url: string;
  source: string;
  name: string;
  price: number;
  unit: string;
  currency: string;
  success: boolean;
  error?: string;
}

const PREDEFINED_ITEMS = [
  "Semen Portland",
  "Pasir Beton",
  "Besi Beton 10mm",
  "Kayu Klas II",
  "Pipa PVC 4inch",
];

export default function OnlineScrapingPage() {
  const router = useRouter();
  const [itemName, setItemName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [scrapedPrices, setScrapedPrices] = useState<ScrapedPrice[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>(["tokopedia"]);
  const [activeTab, setActiveTab] = useState<"search" | "custom">("search");
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  // Daftar sumber diambil dari backend supaya tidak ada daftar hardcode
  // yang bisa usang kalau konfigurasi scraping berubah.
  const [sources, setSources] = useState<Array<{ key: string; name: string }>>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  // Region tujuan penyimpanan. Nilai lama memakai literal "default" yang
  // tidak ada di tabel Region sehingga selalu gagal dengan FK violation.
  const [targetRegionId, setTargetRegionId] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    getOnlineSources()
      .then((list) => {
        setSources(list.map((s) => ({ key: s.key, name: s.name })));
      })
      .catch(() => setSources([]));

    getRegions()
      .then((list) => {
        setRegions(list);
        // Default ke region pertama yang tersedia supaya simpan tidak gagal.
        if (list.length > 0) setTargetRegionId((prev) => prev || list[0].id);
      })
      .catch(() => setRegions([]));
  }, []);

  const handleSearch = async () => {
    if (!itemName.trim()) return;

    setIsLoading(true);
    setScrapedPrices([]);

    try {
      const results = await searchOnlinePrices(itemName, selectedSources);
      setScrapedPrices(results);
    } catch (error) {
      console.error("Search error:", error);
      setScrapedPrices([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomScrape = async () => {
    if (!customUrl.trim()) return;

    setIsLoading(true);
    setScrapedPrices([]);

    try {
      const data = await scrapeOnlineUrl(customUrl);
      setScrapedPrices([
        {
          url: customUrl,
          source: new URL(customUrl).hostname.replace("www.", ""),
          name: data.name || "Item",
          price: data.price || 0,
          unit: data.unit || "unit",
          currency: data.currency || "IDR",
          success: true,
        },
      ]);
    } catch (error) {
      console.error("Scrape error:", error);
      setScrapedPrices([
        {
          url: customUrl,
          source: new URL(customUrl).hostname.replace("www.", ""),
          name: "Error",
          price: 0,
          unit: "",
          currency: "IDR",
          success: false,
          error: error instanceof Error ? error.message : "Gagal melakukan scraping",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveToDatabase = async (price: ScrapedPrice, key: string) => {
    if (!price.success || savedIds.has(key)) return;

    if (!targetRegionId) {
      setSaveError("Pilih region tujuan terlebih dahulu sebelum menyimpan.");
      return;
    }

    setSaveError(null);

    try {
      await createHargaReferensi({
        itemName: price.name,
        unit: price.unit,
        price: price.price,
        regionId: targetRegionId,
        source: `SCRAPED - ${price.source}`,
        sourceUrl: price.url,
      });
      setSavedIds((prev) => new Set([...prev, key]));
    } catch (err) {
      console.error("Save error:", err);
      setSaveError(err instanceof Error ? err.message : "Gagal menyimpan ke database");
    }
  };

  const formatPrice = (price: number) => `Rp ${price.toLocaleString("id-ID")}`;

  const successfulPrices = scrapedPrices.filter((p) => p.success);
  const failedPrices = scrapedPrices.filter((p) => !p.success);
  const prices = successfulPrices.map((p) => p.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
  const avgPrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;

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
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Scraping Harga Online</h1>
          <p className="text-sm text-charcoal-400">Cari dan bandingkan harga dari berbagai toko online Indonesia</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        {[
          { key: "search", label: "Pencarian Item", icon: Search },
          { key: "custom", label: "URL Custom", icon: Globe },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key as typeof activeTab)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === key ? "border-desert-400 text-desert-300" : "border-transparent text-charcoal-400 hover:text-charcoal-200"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Search Tab */}
      {activeTab === "search" && (
        <div className="rounded-lg border bg-charcoal-800/80 p-5 shadow-sm space-y-4">
          <div>
            <label className="block text-sm font-medium text-charcoal-200 mb-2">Nama Item</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-400" />
                <input
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Contoh: Semen Portland 50kg"
                  className="w-full rounded-xl border border-white/10 pl-10 pr-3 py-2.5 text-sm bg-charcoal-900/80 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
              </div>
              <Button onClick={handleSearch} disabled={!itemName.trim() || isLoading}>
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Cari
              </Button>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-charcoal-400 mb-2">Pilih cepat:</p>
            <div className="flex flex-wrap gap-2">
              {PREDEFINED_ITEMS.map((item) => (
                <button
                  key={item}
                  onClick={() => setItemName(item)}
                  className="px-3 py-1.5 text-xs rounded-full border border-white/10 text-charcoal-300 hover:bg-desert-400/10 hover:border-blue-300 hover:text-desert-300 transition-colors"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-charcoal-400 mb-2">Pilih Toko Online:</p>
            <div className="flex flex-wrap gap-2">
              {sources.map((source) => (
                <label
                  key={source.key}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                    selectedSources.includes(source.key)
                      ? "bg-desert-400/10 border-desert-400/40 text-desert-200"
                      : "border-white/10 hover:bg-charcoal-900/60"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedSources.includes(source.key)}
                    onChange={(e) => {
                      setSelectedSources(
                        e.target.checked
                          ? [...selectedSources, source.key]
                          : selectedSources.filter((s) => s !== source.key)
                      );
                    }}
                    className="rounded"
                  />
                  <span className="text-sm font-medium">{source.name}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="targetRegion" className="block text-sm font-medium text-charcoal-200 mb-2">
              Region tujuan penyimpanan
            </label>
            <select
              id="targetRegion"
              value={targetRegionId}
              onChange={(e) => setTargetRegionId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
            >
              <option value="">Pilih Region</option>
              {regions.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.name} ({region.code})
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-charcoal-400">
              Harga hasil scraping disimpan ke region ini sebagai referensi harga satuan.
            </p>
          </div>

          {saveError && (
            <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
              {saveError}
            </div>
          )}
        </div>
      )}

      {/* Custom URL Tab */}
      {activeTab === "custom" && (
        <div className="rounded-lg border bg-charcoal-800/80 p-5 shadow-sm space-y-4">
          <div>
            <label className="block text-sm font-medium text-charcoal-200 mb-2">URL Custom</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-charcoal-400" />
                <input
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://tokopedia.com/..."
                  className="w-full rounded-xl border border-white/10 pl-10 pr-3 py-2.5 text-sm bg-charcoal-900/80 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                  onKeyDown={(e) => e.key === "Enter" && handleCustomScrape()}
                />
              </div>
              <Button onClick={handleCustomScrape} disabled={!customUrl.trim() || isLoading}>
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                Scrape
              </Button>
            </div>
          </div>
          <div className="rounded-lg bg-desert-400/10 border border-desert-400/25 p-4 text-sm">
            <p className="font-medium text-desert-200 mb-2">Tips:</p>
            <ul className="space-y-1 text-desert-300">
              <li>• Copy paste URL produk dari toko online</li>
              <li>• Pastikan URL masih aktif dan bisa diakses</li>
              <li>• Beberapa toko mungkin memiliki proteksi anti-scraping</li>
            </ul>
          </div>
        </div>
      )}

      {/* Stats Row */}
      {successfulPrices.length > 0 && (
        <div className="grid gap-4 md:grid-cols-4">
          <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-4">
            <p className="text-xs font-medium text-emerald-300 uppercase tracking-wider mb-1">Harga Terendah</p>
            <p className="text-xl font-bold text-emerald-200">{formatPrice(minPrice)}</p>
          </div>
          <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-4">
            <p className="text-xs font-medium text-red-300 uppercase tracking-wider mb-1">Harga Tertinggi</p>
            <p className="text-xl font-bold text-red-200">{formatPrice(maxPrice)}</p>
          </div>
          <div className="rounded-lg border border-desert-400/25 bg-desert-400/10 p-4">
            <p className="text-xs font-medium text-desert-300 uppercase tracking-wider mb-1">Rata-rata</p>
            <p className="text-xl font-bold text-desert-200">{formatPrice(Math.round(avgPrice))}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-charcoal-900/60 p-4">
            <p className="text-xs font-medium text-charcoal-400 uppercase tracking-wider mb-1">Hasil</p>
            <p className="text-xl font-bold text-charcoal-200">{successfulPrices.length} item</p>
          </div>
        </div>
      )}

      {/* Results Table */}
      {scrapedPrices.length > 0 && (
        <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] bg-gray-50/50 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-charcoal-50">Hasil Pencarian</h3>
            <Badge tone={successfulPrices.length > 0 ? "success" : "destructive"}>
              {successfulPrices.length} berhasil, {failedPrices.length} gagal
            </Badge>
          </div>

          {successfulPrices.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-gray-50/50">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Rank</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Sumber</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Nama Produk</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Harga</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-charcoal-400 uppercase tracking-wider">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {successfulPrices.map((price, idx) => {
                    const key = `${price.source}-${price.url}`;
                    const isSaved = savedIds.has(key);
                    const isCheapest = idx === 0;
                    return (
                      <tr key={key} className={isCheapest ? "bg-emerald-50/30" : "hover:bg-gray-50/50 transition-colors"}>
                        <td className="px-4 py-3">
                          <Badge tone={isCheapest ? "success" : "default"}>#{idx + 1}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4 text-charcoal-400" />
                            <span className="font-medium text-charcoal-200">{price.source}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-charcoal-50 max-w-xs truncate">{price.name}</td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono font-bold text-lg text-charcoal-50">{formatPrice(price.price)}</span>
                          <p className="text-xs text-charcoal-400">{price.unit}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 justify-center">
                            <a
                              href={price.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 px-2 py-1 rounded text-charcoal-400 hover:text-desert-300 hover:bg-desert-400/10 transition-colors"
                              title="Buka di browser"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            <button
                              onClick={() => handleSaveToDatabase(price, key)}
                              disabled={isSaved}
                              className={`flex items-center gap-1 px-2 py-1 rounded transition-colors ${
                                isSaved
                                  ? "text-emerald-300 bg-emerald-500/10 cursor-default"
                                  : "text-charcoal-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                              }`}
                              title={isSaved ? "Tersimpan" : "Simpan ke database"}
                            >
                              {isSaved ? <CheckCircle className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                              <span className="text-xs">{isSaved ? "Tersimpan" : "Simpan"}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {failedPrices.length > 0 && (
            <div className="border-t border-white/[0.07] p-4 bg-red-50/30">
              <h4 className="font-medium text-red-200 mb-2 text-sm">Gagal Scrape ({failedPrices.length})</h4>
              <div className="space-y-2">
                {failedPrices.map((price, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-2 rounded bg-charcoal-800/80 border border-red-400/25">
                    <XCircle className="h-4 w-4 text-red-400 flex-shrink-0" />
                    <span className="flex-1 text-sm text-charcoal-300 truncate">{price.url}</span>
                    <span className="text-xs text-red-400">{price.error}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="rounded-lg border bg-charcoal-800/80 p-12 text-center shadow-sm">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-desert-300 mb-4" />
          <p className="text-charcoal-400 text-sm">
            {activeTab === "search" ? "Mencari harga dari toko online..." : "Melakukan scraping..."}
          </p>
          <p className="text-xs text-charcoal-400 mt-2">Ini mungkin memakan waktu beberapa saat...</p>
        </div>
      )}

      {/* Empty Welcome State */}
      {!isLoading && scrapedPrices.length === 0 && (
        <div className="rounded-lg border border-dashed bg-charcoal-800/80 p-12 text-center">
          <Search className="mx-auto h-12 w-12 text-charcoal-500 mb-4" />
          <h3 className="text-lg font-semibold text-charcoal-200">Scraping Harga Online</h3>
          <p className="text-sm text-charcoal-400 mt-2 max-w-md mx-auto">
            Cari harga material dari toko online Indonesia atau masukkan URL custom untuk scraping.
          </p>
        </div>
      )}
    </div>
  );
}
