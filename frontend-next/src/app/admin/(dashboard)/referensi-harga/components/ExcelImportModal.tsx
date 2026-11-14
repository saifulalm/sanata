"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileIcon, X, AlertCircle, Check } from "lucide-react";
import { Button } from "@/components/ui";
import {
  importHargaReferensiExcel,
  type ImportExcelResult,
  type Region,
} from "@/lib/hargaClient";

interface ExcelImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  regions: Region[];
}

interface ParsedRow {
  kode?: string;
  nama: string;
  satuan: string;
  harga: number;
  sumber?: string;
}

/**
 * Satu sheet hasil pratinjau lokal.
 *
 * Pratinjau hanya untuk umpan balik visual ke user — penentuan region
 * sebenarnya dilakukan backend saat import. Kolom `regionCode` diisi bila
 * nama sheet mengikuti pola "<KODE> - <Nama>".
 */
interface ParsedSheetPreview {
  sheetName: string;
  regionCode?: string;
  rows: ParsedRow[];
  invalidCount: number;
}

/** Header yang dikenali, dinormalisasi (huruf kecil, tanpa spasi/underscore). */
const HEADER_ALIASES: Record<string, string[]> = {
  kode: ["kode", "code", "kodeitem", "itemcode"],
  nama: ["nama", "namaitem", "item", "uraian", "namabahan", "namaproduk"],
  satuan: ["satuan", "unit", "satuanbarang"],
  harga: ["harga", "price", "hargasatuan"],
  sumber: ["sumber", "source"],
};

/** Menormalkan nama header agar pencocokan tidak peka terhadap spasi/underscore. */
function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

/** Mengubah nilai Excel menjadi angka, mendukung format Indonesia. */
function parseNumeric(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;

  const raw = String(value).trim();
  if (raw === "") return 0;

  let cleaned = raw.replace(/rp/gi, "").replace(/\s/g, "");
  if (/,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    cleaned = cleaned.replace(/[.,]/g, "");
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

/** Menebak kode region dari nama sheet ("JKT - Jakarta" -> "JKT"). */
function detectRegionCode(sheetName: string): string | undefined {
  const match = sheetName.trim().match(/^([A-Z][A-Z0-9_]{1,9})\s*[-\u2013\u2014]\s*(.+)$/i);
  return match ? match[1].toUpperCase() : undefined;
}

/** Mencari baris header di dalam sheet (bisa tidak di baris pertama). */
function findHeaderRow(rows: unknown[][]): number {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const normalized = (rows[i] ?? []).map(normalizeHeader);
    const hasNama = normalized.some((h) => HEADER_ALIASES.nama.includes(h));
    const hasHarga = normalized.some((h) => h.includes("harga"));
    if (hasNama && hasHarga) return i;
  }
  return -1;
}

/**
 * Memparsing seluruh sheet dalam workbook.
 *
 * Versi lama hanya membaca `SheetNames[0]`, jadi sheet per-daerah pada
 * template komprehensif sama sekali tidak terlihat di pratinjau.
 */
function parseWorkbookPreview(sheetNames: string[], matrixOf: (name: string) => unknown[][]): ParsedSheetPreview[] {
  const previews: ParsedSheetPreview[] = [];

  for (const sheetName of sheetNames) {
    const matrix = matrixOf(sheetName);
    if (matrix.length === 0) continue;

    const headerIndex = findHeaderRow(matrix);
    const rows: ParsedRow[] = [];
    let invalidCount = 0;

    if (headerIndex === -1) {
      // Tanpa header: asumsi KODE, NAMA, SATUAN, HARGA, SUMBER berurutan.
      for (const row of matrix) {
        if (!row || row.length < 3) continue;
        const nama = String(row[1] ?? "").trim();
        if (!nama) continue;
        const satuan = String(row[2] ?? "").trim();
        const harga = parseNumeric(row[3]);
        if (!satuan || harga <= 0) {
          invalidCount += 1;
          continue;
        }
        rows.push({
          kode: String(row[0] ?? "").trim() || undefined,
          nama,
          satuan,
          harga,
          sumber: row[4] ? String(row[4]).trim() : undefined,
        });
      }
    } else {
      const header = (matrix[headerIndex] ?? []).map(normalizeHeader);
      const idx = (field: keyof typeof HEADER_ALIASES) =>
        header.findIndex((h) => HEADER_ALIASES[field].includes(h));

      const iKode = idx("kode");
      const iNama = idx("nama");
      const iSatuan = idx("satuan");
      const iHarga = idx("harga");
      const iSumber = idx("sumber");

      if (iNama === -1) continue;

      for (let r = headerIndex + 1; r < matrix.length; r += 1) {
        const row = matrix[r] ?? [];
        const nama = iNama >= 0 ? String(row[iNama] ?? "").trim() : "";
        if (!nama) continue;
        const satuan = iSatuan >= 0 ? String(row[iSatuan] ?? "").trim() : "";
        const harga = iHarga >= 0 ? parseNumeric(row[iHarga]) : 0;
        if (!satuan || harga <= 0) {
          invalidCount += 1;
          continue;
        }
        rows.push({
          kode: iKode >= 0 ? String(row[iKode] ?? "").trim() || undefined : undefined,
          nama,
          satuan,
          harga,
          sumber: iSumber >= 0 ? String(row[iSumber] ?? "").trim() || undefined : undefined,
        });
      }
    }

    previews.push({
      sheetName,
      regionCode: detectRegionCode(sheetName),
      rows,
      invalidCount,
    });
  }

  return previews;
}

export function ExcelImportModal({ open, onOpenChange, regions }: ExcelImportModalProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  // Multi-daerah: user boleh memilih beberapa daerah sekaligus, atau
  // membiarkan kosong bila file sudah punya penanda daerah per sheet.
  const [regionIds, setRegionIds] = useState<string[]>([]);
  const [source, setSource] = useState("EXCEL_IMPORT");
  const [sheetPreviews, setSheetPreviews] = useState<ParsedSheetPreview[] | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<ImportExcelResult | null>(null);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const validTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
    ];
    if (
      !validTypes.includes(selectedFile.type) &&
      !selectedFile.name.endsWith(".xlsx") &&
      !selectedFile.name.endsWith(".xls")
    ) {
      setError("Hanya file Excel (.xlsx, .xls) yang diizinkan");
      return;
    }

    setFile(selectedFile);
    setError(null);
    setSheetPreviews(null);
    setIsParsing(true);

    try {
      const XLSX = await import("xlsx");
      const data = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });

      // Pratinjau seluruh sheet, bukan hanya yang pertama. Template
      // komprehensif memuat satu sheet per daerah, jadi hanya melihat sheet pertama
      // membuat user hanya melihat sebagian kecil data yang akan diimport.
      const matrixOf = (name: string) =>
        XLSX.utils.sheet_to_json(workbook.Sheets[name], {
          header: 1,
          blankrows: false,
          defval: "",
        }) as unknown[][];

      const previews = parseWorkbookPreview(workbook.SheetNames, matrixOf);
      setSheetPreviews(previews);
    } catch {
      setError("Gagal membaca file Excel");
      setSheetPreviews(null);
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleImport = async () => {
    if (!file) return;

    // File tanpa penanda daerah per sheet wajib punya sedikit satu daerah
    // tujuan. Kalau ada sheet berlabel region, pilihan daerah di bawah
    // hanya jadi cadangan (fallback).
    const hasRegionSheets = (sheetPreviews ?? []).some((s) => s.regionCode);
    if (!hasRegionSheets && regionIds.length === 0) {
      setError("Pilih minimal satu daerah tujuan, atau gunakan file dengan sheet per daerah.");
      return;
    }

    setIsImporting(true);
    setError(null);

    try {
      const result = await importHargaReferensiExcel(file, regionIds, source || undefined);
      setSuccess(result);
      setTimeout(() => {
        router.refresh();
        handleClose();
      }, 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setIsImporting(false);
    }
  };

  const handleClose = () => {
    setFile(null);
    setRegionIds([]);
    setSource("EXCEL_IMPORT");
    setSheetPreviews(null);
    setError(null);
    setSuccess(null);
    onOpenChange(false);
  };

  const toggleRegion = (id: string) => {
    setRegionIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]
    );
  };

  const formatPrice = (price: number) => `Rp ${price.toLocaleString("id-ID")}`;

  // Total baris & jumlah sheet yang benar-benar berisi harga.
  const totalPreview = (sheetPreviews ?? []).reduce((sum, s) => sum + s.rows.length, 0);
  const dataSheetCount = (sheetPreviews ?? []).filter((s) => s.rows.length > 0).length;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-charcoal-800/80 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/[0.07]">
          <div>
            <h2 className="text-lg font-bold text-charcoal-50">Import Referensi Harga dari Excel</h2>
            <p className="text-sm text-charcoal-400 mt-0.5">Format: KODE, NAMA, SATUAN, HARGA, SUMBER</p>
          </div>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-charcoal-400 hover:text-charcoal-300 hover:bg-charcoal-900/70 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {success ? (
          <div className="p-10 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-400/25">
              <Check className="h-7 w-7 text-emerald-300" />
            </div>
            <h3 className="text-lg font-semibold text-charcoal-50">Import Berhasil!</h3>
            <div className="mt-3 inline-flex gap-6 text-sm">
              <div className="text-center">
                <p className="text-2xl font-bold text-emerald-300">{success.success}</p>
                <p className="text-charcoal-400 text-xs">Dibuat</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-desert-300">{success.skipped}</p>
                <p className="text-charcoal-400 text-xs">Diupdate</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-red-300">{success.failed}</p>
                <p className="text-charcoal-400 text-xs">Gagal</p>
              </div>
            </div>
            {success.regions && success.regions.length > 0 && (
              <div className="mt-5 max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-charcoal-900/60 text-left">
                <table className="w-full text-xs">
                  <thead className="bg-charcoal-900/80 sticky top-0 border-b border-white/[0.07]">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-charcoal-400 uppercase tracking-wider">Daerah</th>
                      <th className="px-3 py-2 text-right font-semibold text-charcoal-400 uppercase tracking-wider">Baru</th>
                      <th className="px-3 py-2 text-right font-semibold text-charcoal-400 uppercase tracking-wider">Diupdate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {success.regions.map((r, idx) => (
                      <tr key={`${r.regionId}-${idx}`}>
                        <td className="px-3 py-2 text-charcoal-200">{r.regionName}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-300">{r.success}</td>
                        <td className="px-3 py-2 text-right font-mono text-desert-300">{r.skipped}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-sm text-charcoal-400">Halaman akan diperbarui otomatis...</p>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            {/* File Upload */}
            <div>
              <label className="block text-sm font-medium text-charcoal-200 mb-2">File Excel</label>
              <div className="flex items-center gap-3">
                <label className="flex h-28 w-full cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-white/10 bg-gray-50/50 hover:bg-charcoal-900/60 transition-colors">
                  {file ? (
                    <>
                      <FileIcon className="mb-2 h-8 w-8 text-desert-300" />
                      <span className="text-sm font-medium text-charcoal-200">{file.name}</span>
                      <span className="text-xs text-charcoal-400">{(file.size / 1024).toFixed(1)} KB</span>
                    </>
                  ) : (
                    <>
                      <Upload className="mb-2 h-8 w-8 text-charcoal-500" />
                      <span className="text-sm text-charcoal-400">Klik untuk upload file Excel</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </label>
                {file && (
                  <button
                    onClick={() => { setFile(null); setSheetPreviews(null); }}
                    className="p-2 rounded-lg text-charcoal-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Region tujuan */}
            <div>
              <label className="block text-sm font-medium text-charcoal-200 mb-2">
                Daerah tujuan
              </label>
              <p className="mb-2 text-xs text-charcoal-400">
                Pilih satu atau beberapa daerah. Bila file memuat sheet per daerah
                (nama sheet berformat &quot;KODE - Nama&quot;), pilihan di sini hanya
                dipakai sebagai cadangan.
              </p>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-white/10 bg-charcoal-900/80 p-2">
                <div className="flex flex-wrap gap-2">
                  {regions.map((region) => {
                    const active = regionIds.includes(region.id);
                    return (
                      <button
                        key={region.id}
                        type="button"
                        onClick={() => toggleRegion(region.id)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-desert-400/40 bg-desert-400/15 text-desert-200"
                            : "border-white/15 text-charcoal-300 hover:bg-charcoal-900/60"
                        }`}
                      >
                        {region.code} - {region.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              {regionIds.length === 0 && (
                <p className="mt-1.5 text-xs text-charcoal-500">
                  Belum ada daerah dipilih.
                </p>
              )}
            </div>

            {/* Source */}
            <div>
              <label className="block text-sm font-medium text-charcoal-200 mb-2">Sumber</label>
              <input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Contoh: Import Excel Jan 2025"
                className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
              />
            </div>

            {/* Error */}
            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-400/30 p-3 text-sm text-red-300">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                {error}
              </div>
            )}

            {/* Parsing */}
            {isParsing && (
              <div className="py-4 text-center text-sm text-charcoal-400">Membaca file...</div>
            )}

            {/* Preview per sheet */}
            {sheetPreviews && sheetPreviews.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-charcoal-200 mb-2">
                  Preview Data ({totalPreview} item di {dataSheetCount} sheet)
                </label>
                <div className="space-y-3">
                  {sheetPreviews.map((sheet) => (
                    <div key={sheet.sheetName}>
                      <div className="flex items-center justify-between px-1 pb-1.5">
                        <span className="text-xs font-medium text-charcoal-200">
                          {sheet.sheetName}
                        </span>
                        <span className="text-[11px] text-charcoal-400">
                          {sheet.rows.length} baris
                          {sheet.invalidCount > 0 && ` · ${sheet.invalidCount} dilewati`}
                        </span>
                      </div>
                      {sheet.rows.length === 0 ? (
                        <div className="rounded-md border border-white/10 bg-charcoal-900/60 px-3 py-2 text-xs text-charcoal-400">
                          Sheet ini tidak berisi data harga (master/panduan) — dilewati saat import.
                        </div>
                      ) : (
                        <div className="max-h-48 overflow-y-auto rounded-md border border-white/10 bg-charcoal-800/80">
                          <table className="w-full text-xs">
                            <thead className="bg-charcoal-900/60 sticky top-0 border-b border-white/[0.07]">
                              <tr>
                                <th className="px-3 py-2 text-left font-semibold text-charcoal-400 uppercase tracking-wider">Kode</th>
                                <th className="px-3 py-2 text-left font-semibold text-charcoal-400 uppercase tracking-wider">Nama</th>
                                <th className="px-3 py-2 text-left font-semibold text-charcoal-400 uppercase tracking-wider">Satuan</th>
                                <th className="px-3 py-2 text-right font-semibold text-charcoal-400 uppercase tracking-wider">Harga</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.05]">
                              {sheet.rows.slice(0, 10).map((row, idx) => (
                                <tr key={idx}>
                                  <td className="px-3 py-2 text-charcoal-400">{row.kode || "—"}</td>
                                  <td className="px-3 py-2 text-charcoal-50 font-medium">{row.nama}</td>
                                  <td className="px-3 py-2 text-charcoal-300">{row.satuan}</td>
                                  <td className="px-3 py-2 text-right font-mono text-charcoal-50">{formatPrice(row.harga)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {sheet.rows.length > 10 && (
                            <div className="p-2 text-center text-xs text-charcoal-400 bg-charcoal-900/60 border-t border-white/[0.07]">
                              ...dan {sheet.rows.length - 10} baris lainnya
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex justify-end gap-3 p-6 border-t border-white/[0.07] bg-gray-50/50">
          <Button variant="outline" onClick={handleClose}>
            {success ? "Tutup" : "Batal"}
          </Button>
          {!success && (
            <Button
              onClick={handleImport}
              disabled={!file || isParsing || isImporting}
            >
              {isImporting ? "Mengimport..." : "Import"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
