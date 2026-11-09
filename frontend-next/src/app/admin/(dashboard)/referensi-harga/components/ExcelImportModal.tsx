"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileIcon, X, AlertCircle, Check } from "lucide-react";
import { Button } from "@/components/ui";
import { importHargaReferensiExcel, type Region } from "@/lib/hargaClient";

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

export function ExcelImportModal({ open, onOpenChange, regions }: ExcelImportModalProps) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [regionId, setRegionId] = useState("");
  const [source, setSource] = useState("EXCEL_IMPORT");
  const [parsedData, setParsedData] = useState<ParsedRow[] | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{
    total: number;
    success: number;
    skipped: number;
    failed: number;
    errors: string[];
  } | null>(null);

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
    setParsedData(null);
    setIsParsing(true);

    try {
      const XLSX = await import("xlsx");
      const data = await selectedFile.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as unknown[][];

      const headers = (jsonData[0] as string[]) || [];
      const hasHeader = headers.some((h) =>
        typeof h === "string" &&
        ["kode", "nama", "satuan", "harga", "sumber"].some((kw) =>
          h.toLowerCase().includes(kw)
        )
      );

      const rows = hasHeader ? jsonData.slice(1) : jsonData;

      const parsed: ParsedRow[] = rows
        .filter((row) => row && row.length >= 3)
        .map((row) => ({
          kode: row[0] ? String(row[0]) : undefined,
          nama: String(row[1] || ""),
          satuan: String(row[2] || ""),
          harga: Number(row[3]) || 0,
          sumber: row[4] ? String(row[4]) : undefined,
        }))
        .filter((item) => item.nama && item.harga > 0);

      setParsedData(parsed);
    } catch {
      setError("Gagal membaca file Excel");
      setParsedData(null);
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleImport = async () => {
    if (!file || !regionId) return;

    setIsImporting(true);
    setError(null);

    try {
      const result = await importHargaReferensiExcel(file, regionId, source || undefined);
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
    setRegionId("");
    setSource("EXCEL_IMPORT");
    setParsedData(null);
    setError(null);
    setSuccess(null);
    onOpenChange(false);
  };

  const formatPrice = (price: number) => `Rp ${price.toLocaleString("id-ID")}`;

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
                    onClick={() => { setFile(null); setParsedData(null); }}
                    className="p-2 rounded-lg text-charcoal-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Region */}
            <div>
              <label className="block text-sm font-medium text-charcoal-200 mb-2">Region *</label>
              <select
                value={regionId}
                onChange={(e) => setRegionId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
              >
                <option value="">Pilih Region</option>
                {regions.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.name} ({region.code})
                  </option>
                ))}
              </select>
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

            {/* Preview */}
            {parsedData && parsedData.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-charcoal-200 mb-2">
                  Preview Data ({parsedData.length} item ditemukan)
                </label>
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
                      {parsedData.slice(0, 20).map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 text-charcoal-400">{row.kode || "—"}</td>
                          <td className="px-3 py-2 text-charcoal-50 font-medium">{row.nama}</td>
                          <td className="px-3 py-2 text-charcoal-300">{row.satuan}</td>
                          <td className="px-3 py-2 text-right font-mono text-charcoal-50">{formatPrice(row.harga)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedData.length > 20 && (
                    <div className="p-2 text-center text-xs text-charcoal-400 bg-charcoal-900/60 border-t border-white/[0.07]">
                      ...dan {parsedData.length - 20} item lainnya
                    </div>
                  )}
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
              disabled={!file || !regionId || isParsing || isImporting}
            >
              {isImporting ? "Mengimport..." : "Import"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
