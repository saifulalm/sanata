"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Upload, FileSpreadsheet, Check, AlertCircle, X, Download, ArrowRight } from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { getRegions, type Region } from "@/lib/hargaClient";

const ACCESS_COOKIE = "admin_access";

/**
 * Get access token from cookie (client-side)
 */
function getAccessTokenFromCookie() {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
  return match ? match[1] : null;
}

interface ImportItem {
  description: string;
  unit: string;
  volume: number;
  unitPrice: number;
  amount: number;
  startOffsetDays: number;
  durationDays: number;
  bobot: number;
}

interface ImportSection {
  name: string;
  order: number;
  items: ImportItem[];
}

interface ImportData {
  number?: string;
  title: string;
  clientName?: string;
  location?: string;
  projectDate?: string;
  scheduleStart: string;
  restDays: number[];
  notes?: string;
  /** Daerah acuan harga proyek (id master `Region`). Kosong = harga master. */
  regionId?: string;
  sections: ImportSection[];
}

interface ImportError {
  row: number;
  field: string;
  message: string;
  severity: "error" | "warning";
}

interface ImportStatistics {
  totalRows: number;
  validRows: number;
  errorRows: number;
  totalSections: number;
  totalItems: number;
  totalAmount: number;
  totalBobot: number;
  earliestStart: string | null;
  latestEnd: string | null;
  totalDuration: number;
}

interface ImportPreview {
  valid: boolean;
  errors: ImportError[];
  warnings: ImportError[];
  data: ImportData | null;
  statistics: ImportStatistics;
}

interface ImportFormProps {
  onSuccess?: (rabId: string, number: string) => void;
  onCancel?: () => void;
}

export function ImportRabForm({ onSuccess, onCancel }: ImportFormProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"upload" | "preview" | "form" | "success">("upload");
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [formData, setFormData] = useState<Partial<ImportData>>({});
  const [error, setError] = useState<string | null>(null);
  // Daftar daerah acuan untuk dropdown. Dimuat sekali saat komponen mount.
  const [regions, setRegions] = useState<Region[]>([]);

  useEffect(() => {
    let cancelled = false;
    getRegions()
      .then((rows) => {
        if (!cancelled) setRegions(rows);
      })
      .catch(() => {
        // Gagal memuat daftar daerah tidak boleh memblokir import — user
        // tetap bisa mengimpor dengan harga master.
        if (!cancelled) setRegions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Handle file selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);

    try {
      const formDataFile = new FormData();
      formDataFile.append("file", file);

      const token = getAccessTokenFromCookie();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/rab/import-preview", {
        method: "POST",
        credentials: "include",
        headers,
        body: formDataFile,
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error || result.message || "Gagal parsing file");
      }

      setPreview(result.data);
      setFormData(result.data?.data || {});
      setStep("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setIsLoading(false);
    }
  };

  // Download template
  const downloadTemplate = async () => {
    try {
      const token = getAccessTokenFromCookie();
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/rab/import-template", {
        credentials: "include",
        headers,
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "template_import_rab.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError("Gagal mengunduh template");
    }
  };

  // Confirm import
  const confirmImport = async () => {
    if (!formData.title || !formData.scheduleStart) {
      setError("Nama proyek dan tanggal mulai wajib diisi");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const token = getAccessTokenFromCookie();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/rab/import-confirm", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          number: formData.number || `RAB-${Date.now()}`,
          title: formData.title,
          // Backend membaca `client` — kirim kedua nama agar aman terhadap
          // perubahan nama field di sisi server.
          client: formData.clientName,
          clientName: formData.clientName,
          location: formData.location,
          projectDate: formData.projectDate,
          scheduleStart: formData.scheduleStart,
          restDays: formData.restDays || [0],
          notes: formData.notes,
          regionId: formData.regionId || null,
          sections: preview?.data?.sections || [],
        }),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error || result.message || "Gagal import");
      }

      setStep("success");
      onSuccess?.(result.data.id, result.data.number);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">Import RAB dari Excel</h2>
          <p className="text-sm text-charcoal-400 mt-1">
            Upload file Excel dengan format yang benar untuk import RAB beserta jadwalnya
          </p>
        </div>
        {onCancel && (
          <button onClick={onCancel} className="p-2 text-charcoal-400 hover:text-white">
            <X size={20} />
          </button>
        )}
      </div>

      {/* Error Alert */}
      {error && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/20">
          <AlertCircle className="text-red-400 shrink-0 mt-0.5" size={18} />
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      {/* Step 1: Upload */}
      {step === "upload" && (
        <div className="space-y-4">
          {/* Template Download */}
          <div className="flex items-center justify-between p-4 rounded-xl bg-charcoal-800/50 border border-charcoal-700">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="text-desert-400" size={24} />
              <div>
                <p className="text-sm font-medium text-white">Download Template Excel</p>
                <p className="text-xs text-charcoal-400">Gunakan template ini untuk format yang benar</p>
              </div>
            </div>
            <button
              onClick={downloadTemplate}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-desert-400/10 text-desert-400 hover:bg-desert-400/20 transition"
            >
              <Download size={16} />
              Download Template
            </button>
          </div>

          {/* Upload Area */}
          <label
            className={`flex flex-col items-center justify-center gap-4 p-12 rounded-2xl border-2 border-dashed cursor-pointer transition-all ${
              isLoading
                ? "border-charcoal-600 bg-charcoal-800/30"
                : "border-desert-400/30 bg-desert-400/5 hover:bg-desert-400/10 hover:border-desert-400/50"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleFileChange}
              disabled={isLoading}
            />
            {isLoading ? (
              <>
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-desert-400 border-t-transparent" />
                <p className="text-sm text-charcoal-400">Memproses file...</p>
              </>
            ) : (
              <>
                <Upload className="text-desert-400" size={32} />
                <div className="text-center">
                  <p className="text-sm font-medium text-white">Klik atau drag file Excel ke sini</p>
                  <p className="text-xs text-charcoal-400 mt-1">.xlsx atau .xls, maks 10MB</p>
                </div>
              </>
            )}
          </label>
        </div>
      )}

      {/* Step 2: Preview */}
      {step === "preview" && preview && (
        <div className="space-y-4">
          {/* Statistics Card */}
          <div className="grid grid-cols-4 gap-4">
            <StatBox label="Sections" value={preview.statistics.totalSections} />
            <StatBox label="Items" value={preview.statistics.totalItems} />
            <StatBox label="Total Nilai" value={formatRupiah(preview.statistics.totalAmount)} />
            <StatBox label="Total Bobot" value={`${preview.statistics.totalBobot.toFixed(1)}%`} />
          </div>

          {/* Errors/Warnings */}
          {(preview.errors.length > 0 || preview.warnings.length > 0) && (
            <div className="space-y-2">
              {preview.errors.map((err, i) => (
                <div key={`err-${i}`} className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-sm">
                  <AlertCircle className="text-red-400 shrink-0" size={16} />
                  <span className="text-red-400">
                    {err.row > 0 ? `Baris ${err.row}: ` : ""}
                    {err.message}
                  </span>
                </div>
              ))}
              {preview.warnings.map((warn, i) => (
                <div key={`warn-${i}`} className="flex items-center gap-2 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-sm">
                  <AlertCircle className="text-yellow-400 shrink-0" size={16} />
                  <span className="text-yellow-400">
                    {warn.row > 0 ? `Baris ${warn.row}: ` : ""}
                    {warn.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Validation Status */}
          {preview.valid ? (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <Check className="text-emerald-400 shrink-0" size={20} />
              <div>
                <p className="text-sm font-medium text-emerald-400">Data Valid</p>
                <p className="text-xs text-emerald-400/70">Data siap untuk di-import</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30">
              <AlertCircle className="text-red-400 shrink-0" size={20} />
              <div>
                <p className="text-sm font-medium text-red-400">Data Tidak Valid</p>
                <p className="text-xs text-red-400/70">Perbaiki error di atas sebelum meng-import</p>
              </div>
            </div>
          )}

          {/* Data Preview Table */}
          <div className="rounded-xl border border-charcoal-700 overflow-hidden">
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-charcoal-800">
                  <tr className="text-left text-xs text-charcoal-400 uppercase">
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Deskripsi</th>
                    <th className="px-3 py-2 text-right">Volume</th>
                    <th className="px-3 py-2 text-right">Harga</th>
                    <th className="px-3 py-2 text-right">Jumlah</th>
                    <th className="px-3 py-2 text-right">Bobot %</th>
                    <th className="px-3 py-2 text-center">Offset</th>
                    <th className="px-3 py-2 text-center">Durasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal-800">
                  {preview.data?.sections.map((sec) =>
                    sec.items.map((item, i) => (
                      <tr key={`${sec.order}-${i}`} className="hover:bg-charcoal-800/50">
                        <td className="px-3 py-2 text-charcoal-400 text-xs">{sec.name}</td>
                        <td className="px-3 py-2 text-white">{item.description}</td>
                        <td className="px-3 py-2 text-right text-charcoal-300 tabular-nums">
                          {item.volume} {item.unit}
                        </td>
                        <td className="px-3 py-2 text-right text-charcoal-300 tabular-nums">
                          {formatRupiah(item.unitPrice)}
                        </td>
                        <td className="px-3 py-2 text-right text-desert-400 tabular-nums font-medium">
                          {formatRupiah(item.amount)}
                        </td>
                        <td className="px-3 py-2 text-right text-yellow-400 tabular-nums">
                          {item.bobot.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-center text-charcoal-400 tabular-nums">
                          H+{item.startOffsetDays}
                        </td>
                        <td className="px-3 py-2 text-center text-charcoal-400 tabular-nums">
                          {item.durationDays} hari
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-charcoal-800/50 border border-charcoal-700">
            <FormField label="Nomor RAB *">
              <input
                type="text"
                value={formData.number || ""}
                onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                placeholder="RAB-2026-XXX"
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400 focus:outline-none"
              />
            </FormField>
            <FormField label="Nama Proyek *">
              <input
                type="text"
                value={formData.title || ""}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Nama proyek"
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400 focus:outline-none"
              />
            </FormField>
            <FormField label="Nama Klien">
              <input
                type="text"
                value={formData.clientName || ""}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                placeholder="Nama klien/pemilik proyek"
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400 focus:outline-none"
              />
            </FormField>
            <FormField label="Lokasi">
              <input
                type="text"
                value={formData.location || ""}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                placeholder="Alamat lokasi proyek"
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400 focus:outline-none"
              />
            </FormField>
            <FormField label="Tanggal Mulai *">
              <input
                type="date"
                value={formData.scheduleStart || ""}
                onChange={(e) => setFormData({ ...formData, scheduleStart: e.target.value })}
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white focus:border-desert-400 focus:outline-none"
              />
            </FormField>
            {/* Daerah acuan harga — menentukan harga bahan yang dipakai RAB.
                Kosong = harga master (perilaku lama). */}
            <FormField label="Daerah Acuan Harga">
              <select
                value={formData.regionId || ""}
                onChange={(e) => setFormData({ ...formData, regionId: e.target.value })}
                className="w-full rounded-lg bg-charcoal-900 border border-charcoal-700 px-3 py-2 text-sm text-white focus:border-desert-400 focus:outline-none"
              >
                <option value="">Harga master (tanpa daerah)</option>
                {regions.map((rg) => (
                  <option key={rg.id} value={rg.id}>
                    {rg.name} ({rg.code})
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3">
            <button
              onClick={() => { setStep("upload"); setPreview(null); }}
              className="px-4 py-2 rounded-lg border border-charcoal-600 text-charcoal-400 hover:bg-charcoal-800 transition"
            >
              Batal
            </button>
            <button
              onClick={confirmImport}
              disabled={isLoading || !formData.title || !formData.scheduleStart || (preview && !preview.valid)}
              className="flex items-center gap-2 px-6 py-2 rounded-lg bg-desert-400 text-charcoal-900 font-medium hover:bg-desert-400 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {isLoading ? (
                <>
                  <div className="animate-spin h-4 w-4 border-2 border-charcoal-900 border-t-transparent rounded-full" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Check size={16} />
                  Import Sekarang
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Success */}
      {step === "success" && (
        <div className="flex flex-col items-center gap-6 py-12">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center">
            <Check className="text-emerald-400" size={32} />
          </div>
          <div className="text-center">
            <h3 className="text-lg font-semibold text-white">Import Berhasil!</h3>
            <p className="text-sm text-charcoal-400 mt-1">
              RAB berhasil diimport ke sistem
            </p>
          </div>
          <button
            onClick={() => window.location.href = "/admin/rab"}
            className="flex items-center gap-2 px-6 py-2 rounded-lg bg-desert-400 text-charcoal-900 font-medium hover:bg-desert-400 transition"
          >
            Lihat Daftar RAB
            <ArrowRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="p-4 rounded-xl bg-charcoal-800/50 border border-charcoal-700 text-center">
      <p className="text-2xl font-bold text-white tabular-nums">{value}</p>
      <p className="text-xs text-charcoal-400 mt-1">{label}</p>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-charcoal-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

export default ImportRabForm;
