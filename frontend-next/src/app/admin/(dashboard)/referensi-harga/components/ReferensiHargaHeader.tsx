"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Upload,
  Plus,
  BarChart3,
  CalendarClock,
  Globe,
  Loader2,
  MapPin,
  TrendingUp,
} from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { ExcelImportModal } from "./ExcelImportModal";
import Link from "next/link";
import { downloadHargaTemplate, type Region } from "@/lib/hargaClient";

/** Pilihan filter jenis sumber harga. */
const SOURCE_TYPE_OPTIONS = [
  { value: "MANUAL", label: "Manual" },
  { value: "EXCEL_IMPORT", label: "Import Excel" },
  { value: "SCRAPED", label: "Scraping" },
];

export function ReferensiHargaHeader({ regions }: { regions: Region[] }) {
  const router = useRouter();
  const [showImport, setShowImport] = useState(false);
  const [search, setSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  // Filter jenis sumber. Backend mencocokkan dengan awalan teks pada kolom
  // `source`, jadi "SCRAPED" juga menangkap "SCRAPED - Tokopedia".
  const [sourceTypeFilter, setSourceTypeFilter] = useState("");
  const [isDownloading, setIsDownloading] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (regionFilter) params.set("regionId", regionFilter);
    if (sourceTypeFilter) params.set("sourceType", sourceTypeFilter);
    router.push(`/admin/referensi-harga?${params.toString()}`);
  };

  const handleDownloadTemplate = useCallback(async () => {
    setIsDownloading(true);
    try {
      await downloadHargaTemplate("template_harga_referensi_komprehensif.xlsx");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal mengunduh template");
    } finally {
      setIsDownloading(false);
    }
  }, []);

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Referensi Harga AHSP</h1>
          <p className="mt-1 text-sm text-charcoal-400">Manajemen harga satuan untuk estimasi biaya multi-daerah</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin/referensi-harga/wilayah">
            <Button variant="outline" size="sm">
              <MapPin className="h-4 w-4" />
              Wilayah &amp; Sumber
            </Button>
          </Link>
          <Link href="/admin/referensi-harga/compare">
            <Button variant="outline" size="sm">
              <BarChart3 className="h-4 w-4" />
              Bandingkan Harga
            </Button>
          </Link>
          <Link href="/admin/referensi-harga/trend">
            <Button variant="outline" size="sm">
              <TrendingUp className="h-4 w-4" />
              Tren Harga
            </Button>
          </Link>
          <Link href="/admin/referensi-harga/online">
            <Button variant="outline" size="sm">
              <Globe className="h-4 w-4" />
              Scraping Online
            </Button>
          </Link>
          <Link href="/admin/referensi-harga/jadwal">
            <Button variant="outline" size="sm">
              <CalendarClock className="h-4 w-4" />
              Jadwal Scraping
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={handleDownloadTemplate} disabled={isDownloading}>
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Template
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4" />
            Import Excel
          </Button>
          <Link href="/admin/referensi-harga/new">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Tambah Manual
            </Button>
          </Link>
        </div>
      </div>

      {/* Search Row */}
      <form onSubmit={handleSearch} className="flex flex-col gap-3 md:flex-row">
        <Input
          placeholder="Cari nama item atau kode..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1"
        />
        <Select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="w-full md:w-[220px]"
        >
          <option value="">Semua Region</option>
          {regions.map((region) => (
            <option key={region.id} value={region.id}>
              {region.name} ({region.code})
            </option>
          ))}
        </Select>
        <Select
          value={sourceTypeFilter}
          onChange={(e) => setSourceTypeFilter(e.target.value)}
          className="w-full md:w-[180px]"
        >
          <option value="">Semua Sumber</option>
          {SOURCE_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        <Button type="submit" className="md:w-auto">Cari</Button>
      </form>

      <ExcelImportModal open={showImport} onOpenChange={setShowImport} regions={regions} />
    </div>
  );
}
