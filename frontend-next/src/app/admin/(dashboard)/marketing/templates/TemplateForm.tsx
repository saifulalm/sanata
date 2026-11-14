"use client";

import { useActionState } from "react";
import { Loader2, Save } from "lucide-react";
import {
  createMarketingTemplateAction,
  type MarketingActionState,
} from "../actions";
import {
  MARKETING_CHANNELS,
  MARKETING_CHANNEL_KEYS,
} from "@/lib/marketingChannels";

const initialState: MarketingActionState = { status: "idle" };

/**
 * Formulir template pesan.
 *
 * Variabel yang tersedia dicantumkan eksplisit supaya admin tahu placeholder
 * apa yang bisa dipakai — server memang menyediakan placeholder baku.
 */
export function TemplateForm() {
  const [state, formAction, pending] = useActionState(
    createMarketingTemplateAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Nama Template <span className="text-red-300">*</span>
          </span>
          <input
            name="name"
            required
            minLength={2}
            placeholder="Promo Awal Tahun"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Kategori
          </span>
          <input
            name="category"
            placeholder="Promo / Welcome / Follow-up"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Kanal
          </span>
          <select
            name="type"
            defaultValue="WHATSAPP"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            {MARKETING_CHANNEL_KEYS.map((key) => (
              <option key={key} value={key}>
                {MARKETING_CHANNELS[key].label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Subjek <span className="text-charcoal-500">(email)</span>
          </span>
          <input
            name="subject"
            maxLength={200}
            placeholder="Penawaran proyek renovasi"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
          Isi Pesan <span className="text-red-300">*</span>
        </span>
        <textarea
          name="content"
          required
          minLength={5}
          rows={6}
          placeholder="Halo {{name}}, kami punya penawaran spesial untuk Anda."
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
        Simpan Template
      </button>
    </form>
  );
}
