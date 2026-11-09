"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { ArrowLeft, Loader2 } from "lucide-react";

interface Region {
  id: string;
  code: string;
  name: string;
}

interface HargaReferensi {
  id: string;
  itemName: string;
  itemCode: string | null;
  unit: string;
  price: string;
  source: string | null;
  sourceUrl: string | null;
  currency: string;
  regionId: string;
  notes: string | null;
}

interface Props {
  params: Promise<{ id: string }>;
}

export default function EditHargaReferensiPage({ params }: Props) {
  const router = useRouter();
  const [id, setId] = useState<string>("");
  const [regions, setRegions] = useState<Region[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    itemName: "",
    itemCode: "",
    unit: "",
    price: "",
    regionId: "",
    source: "",
    notes: "",
  });

  useEffect(() => {
    params.then((p) => setId(p.id));
  }, [params]);

  useEffect(() => {
    if (!id) return;

    Promise.all([
      fetch(`/api/harga-referensi/${id}`, {
        headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_API_TOKEN || ""}` },
      }).then((r) => r.json()),
      fetch("/api/harga-referensi/regions/list", {
        headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_API_TOKEN || ""}` },
      }).then((r) => r.json()),
    ])
      .then(([itemData, regionData]) => {
        if (!itemData.success) {
          setError(itemData.message || "Item tidak ditemukan");
          return;
        }
        const item: HargaReferensi = itemData.data;
        setFormData({
          itemName: item.itemName,
          itemCode: item.itemCode || "",
          unit: item.unit,
          price: item.price,
          regionId: item.regionId,
          source: item.source || "",
          notes: item.notes || "",
        });
        setRegions(regionData.data || []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat data"))
      .finally(() => setIsLoading(false));
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/harga-referensi/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_API_TOKEN || ""}`,
        },
        body: JSON.stringify({ ...formData, price: Number(formData.price) }),
      });

      const data = await response.json();

      if (!response.ok) throw new Error(data.message || "Gagal menyimpan data");

      router.push("/admin/referensi-harga");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setIsSaving(false);
    }
  };

  const commonUnits = ["kg", "m3", "m2", "pcs", "unit", "ls", "OH", "jam", "hari", "m", "lembar", "btg", "zak"];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-desert-300" />
      </div>
    );
  }

  if (error && !formData.itemName) {
    return (
      <div className="max-w-2xl mx-auto py-8 space-y-4">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-sm font-medium text-charcoal-400 hover:text-charcoal-50 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </button>
        <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-6 text-center">
          <p className="text-red-300 font-medium">{error}</p>
          <Button variant="outline" className="mt-4" onClick={() => router.push("/admin/referensi-harga")}>
            Kembali ke Daftar
          </Button>
        </div>
      </div>
    );
  }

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
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Edit Referensi Harga</h1>
          <p className="text-sm text-charcoal-400">Perbarui data harga satuan material</p>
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
                    {commonUnits.map((unit) => (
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

            {/* Source */}
            <div className="space-y-1.5">
              <Label htmlFor="source">Sumber</Label>
              <Input
                id="source"
                value={formData.source}
                onChange={(e) => setFormData({ ...formData, source: e.target.value })}
              />
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label htmlFor="notes">Catatan</Label>
              <textarea
                id="notes"
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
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
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
          </Button>
        </div>
      </form>
    </div>
  );
}
