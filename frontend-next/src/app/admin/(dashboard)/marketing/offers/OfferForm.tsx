"use client";

import { useActionState } from "react";
import { Loader2, Save } from "lucide-react";
import {
  createMarketingOfferAction,
  type MarketingActionState,
} from "../actions";

const initialState: MarketingActionState = { status: "idle" };

/**
 * Formulir penawaran/promo.
 *
 * Tanggal valid-from dan valid-until dikirim sebagai ISO string supaya
 * backend bisa memarsing dengan benar; input `date` dari browser selalu
 * dalam zona waktu lokal, jadi dikonversi lewat `new Date(...)`.
 */
export function OfferForm() {
  const [state, formAction, pending] = useActionState(
    createMarketingOfferAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Judul Penawaran <span className="text-red-300">*</span>
          </span>
          <input
            name="title"
            required
            minLength={3}
            placeholder="Diskon旺季 2026"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Kode Promo
          </span>
          <input
            name="code"
            placeholder="WISATA2026"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Tipe Penawaran
          </span>
          <select
            name="type"
            defaultValue="DISCOUNT"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="DISCOUNT">Diskon</option>
            <option value="PROMO">Promo</option>
            <option value="BUNDLE">Paket</option>
            <option value="FREE_TRIAL">Uji coba gratis</option>
            <option value="SPECIAL_PRICE">Harga khusus</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Tipe Diskon
          </span>
          <select
            name="discountType"
            defaultValue="PERCENTAGE"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="PERCENTAGE">Persentase (%)</option>
            <option value="FIXED_AMOUNT">Nominal (Rp)</option>
            <option value="FREE_ITEM">Gratis satu item</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Nilai Diskon
          </span>
          <input
            name="discountValue"
            type="number"
            min={0}
            step="0.01"
            defaultValue={10}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Berlaku Mulai
          </span>
          <input
            name="startDate"
            type="date"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Berlaku Sampai
          </span>
          <input
            name="endDate"
            type="date"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Minimum Pembelian (Rp)
          </span>
          <input
            name="minPurchase"
            type="number"
            min={0}
            step="1000"
            placeholder="10000000"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Batas Pemakaian
          </span>
          <input
            name="usageLimit"
            type="number"
            min={0}
            placeholder="100"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Status
          </span>
          <select
            name="status"
            defaultValue="ACTIVE"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="DRAFT">Draf</option>
            <option value="ACTIVE">Aktif</option>
            <option value="PAUSED">Dijeda</option>
            <option value="EXPIRED">Kedaluwarsa</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            URL Gambar
          </span>
          <input
            name="imageUrl"
            placeholder="/uploads/promo/reno.jpg"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
          Deskripsi <span className="text-red-300">*</span>
        </span>
        <textarea
          name="description"
          required
          minLength={5}
          rows={4}
          placeholder="Rincian promo yang akan ditampilkan pada materi kampanye."
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
          Syarat &amp; Ketentuan
        </span>
        <textarea
          name="terms"
          rows={3}
          placeholder="Tidak berlaku untuk proyek yang sedang berjalan."
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
        />
      </label>

      {state.status === "error" && state.message && (
        <p className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {state.message}
        </p>
      )}
      {state.status === "success" && (
        <p className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-5 py-2.5 text-sm font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-55"
      >
        {pending ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Save size={15} />
        )}
        Simpan Penawaran
      </button>
    </form>
  );
}
