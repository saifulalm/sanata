"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { ArrowLeft } from "lucide-react";
import {
  createHargaReferensi,
  getRegions,
  type Region,
} from "@/lib/hargaClient";
import { PriceItemLinkSelect } from "../components/PriceItemLinkSelect";

export default function NewHargaReferensiPage() {
  const router = useRouter();
  const [regions, setRegions] = useState<Region[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    itemName: "",
    itemCode: "",
    unit: "",
    price: "",
    regionId: "",
    priceItemId: "",
    source: "MANUAL",
    notes: "",
  });

  useEffect(() => {
    getRegions()
      .then(setRegions)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat daftar region"));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      await createHargaReferensi({
        itemName: formData.itemName,
        itemCode: formData.itemCode || null,
        unit: formData.unit,
        price: Number(formData.price),
        regionId: formData.regionId,
        priceItemId: formData.priceItemId || null,
        source: formData.source || null,
        notes: formData.notes || null,
      });

      router.push("/admin/referensi-harga");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setIsLoading(false);
    }
  };

  // Satuan lazim di proyek konstruksi Indonesia. Daftar ini memudahkan
  // pemilihan cepat — input bebas tetap diterima lewat kolom "Custom".
  const commonUnits = [
    "kg", "m3", "m2", "m1", "pcs", "unit", "ls", "OH", "jam", "hari", "m",
    "lembar", "btg", "zak", "bh", "btk", "lbr", "bt", "sak", "roll", "dus",
    "litter", "kWh", "ton", "paket", "set", "poin",
  ];

  // Satuan yang sedang dipakai ikut dimasukkan ke daftar opsi supaya
  // satuan kustom (di luar daftar umum) tidak membuat dropdown kosong —
  // kalau kosong, state satuan ikut kosong dan server menolak dengan 422.
  const unitOptions = commonUnits.includes(formData.unit)
    ? commonUnits
    : [...commonUnits, formData.unit].filter(Boolean);

  return (
    <div className="max-w-2xl mx-auto py-8 space-y-6">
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
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Tambah Referensi Harga</h1>
          <p className="text-sm text-charcoal-400">Tambahkan harga satuan material secara manual</p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="rounded-lg border bg-charcoal-800/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.07] bg-gray-50/50">
            <h3 className="text-sm font-semibold text-charcoal-50 uppercase tracking-wider">Data Item</h3>
          </div>
          <div className="p-6 space-y-4">
            {/* Item Name */}
            <div className="space-y-1.5">
              <Label htmlFor="itemName">Nama Item <span className="text-red-300">*</span></Label>
              <Input
                id="itemName"
                value={formData.itemName}
                onChange={(e) => setFormData({ ...formData, itemName: e.target.value })}
                placeholder="Contoh: Semen Portland"
                required
              />
            </div>

            {/* Item Code */}
            <div className="space-y-1.5">
              <Label htmlFor="itemCode">Kode Item</Label>
              <Input
                id="itemCode"
                value={formData.itemCode}
                onChange={(e) => setFormData({ ...formData, itemCode: e.target.value })}
                placeholder="Contoh: SEM001"
              />
            </div>

            {/* Unit & Price Row */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="unit">Satuan <span className="text-red-300">*</span></Label>
                <div className="flex gap-2">
                  <select
                    id="unit"
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="flex-1 rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                  >
                    <option value="">Pilih Satuan</option>
                    {unitOptions.map((unit) => (
                      <option key={unit} value={unit}>{unit}</option>
                    ))}
                  </select>
                  <Input
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    placeholder="Custom"
                    className="w-28"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="price">Harga (IDR) <span className="text-red-300">*</span></Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400 text-sm">Rp</span>
                  <Input
                    id="price"
                    type="number"
                    min="0"
                    step="1"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    placeholder="0"
                    className="pl-10"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Region */}
            <div className="space-y-1.5">
              <Label htmlFor="regionId">Region <span className="text-red-300">*</span></Label>
              <select
                id="regionId"
                value={formData.regionId}
                onChange={(e) => setFormData({ ...formData, regionId: e.target.value })}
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

            {/* Taut ke Harga Satuan */}
            <PriceItemLinkSelect
              value={formData.priceItemId}
              onChange={(priceItemId) => setFormData({ ...formData, priceItemId })}
              fallbackLabel={formData.itemName}
            />

            {/* Source */}
            <div className="space-y-1.5">
              <Label htmlFor="source">Sumber</Label>
              <Input
                id="source"
                value={formData.source}
                onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                placeholder="Contoh: Toko Material ABC"
              />
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label htmlFor="notes">Catatan</Label>
              <textarea
                id="notes"
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="Catatan tambahan (opsional)..."
                className="w-full min-h-[80px] rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Batal
          </Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </div>
  );
}
