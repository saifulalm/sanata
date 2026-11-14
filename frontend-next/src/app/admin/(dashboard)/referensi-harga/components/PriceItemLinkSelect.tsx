"use client";

import { useEffect, useMemo, useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { getActivePriceItems, type PriceItemRef } from "@/lib/hargaClient";

interface Props {
  /** Id price item terpilih. String kosong berarti tidak ditautkan. */
  value: string;
  onChange: (value: string) => void;
  /** Label lama yang dipakai server sebagai fallback pencocokan by-nama. */
  fallbackLabel?: string;
}

/**
 * Dropdown tautan ke master Harga Satuan (PriceItem).
 *
 * Tautan ini yang membuat harga daerah ikut dipakai perhitungan AHSP:
 * baris referensi harga yang tertaut ke price item akan diprioritaskan
 * saat harga komponen AHSP dihitung untuk daerah tertentu.
 *
 * Daftar harga satuan diambil sendiri (bukan lewat props) supaya form baru
 * dan form edit memakai sumber data yang sama tanpa perlu plumbing tambahan
 * dari halaman server.
 */
export function PriceItemLinkSelect({ value, onChange, fallbackLabel }: Props) {
  const [items, setItems] = useState<PriceItemRef[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getActivePriceItems()
      .then((list) => {
        if (cancelled) return;
        setItems(list);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Gagal memuat daftar harga satuan");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Kelompokkan per jenis supaya daftar panjang tetap mudah dipindai.
  const grouped = useMemo(() => {
    const map = new Map<string, PriceItemRef[]>();
    for (const item of items) {
      const key = item.type;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [items]);

  const selected = items.find((i) => i.id === value);

  return (
    <div className="space-y-1.5">
      <label htmlFor="priceItemId" className="block text-xs font-medium text-charcoal-400">
        Taut ke Harga Satuan
      </label>
      <div className="relative">
        <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-500" />
        {isLoading ? (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm text-charcoal-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat daftar harga satuan...
          </div>
        ) : (
          <select
            id="priceItemId"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 pl-10 pr-3 py-2.5 text-sm text-charcoal-50 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          >
            <option value="">Tidak ditautkan</option>
            {selected && !grouped.has(selected.type) && (
              <option value={selected.id}>
                {selected.code} - {selected.name}
              </option>
            )}
            {Array.from(grouped.entries()).map(([type, list]) => (
              <optgroup key={type} label={type}>
                {list.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} - {item.name} ({item.unit})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <p className="text-xs text-charcoal-500">
        {value
          ? "Harga daerah ini akan dipakai otomatis saat menghitung AHSP untuk daerah terpilih."
          : fallbackLabel
            ? `Kosongkan bila tidak ada. Server akan mencoba mencocokkan otomatis dengan nama "${fallbackLabel}".`
            : "Kosongkan bila tidak ada. Server akan mencoba mencocokkan otomatis dengan nama item."}
      </p>
    </div>
  );
}
