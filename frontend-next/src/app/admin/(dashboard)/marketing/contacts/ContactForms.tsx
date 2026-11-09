"use client";

import { useActionState, useState } from "react";
import { Loader2, Plus, Save, Upload, X } from "lucide-react";
import {
  createMarketingContactAction,
  importMarketingContactsAction,
  type MarketingActionState,
} from "../actions";

/**
 * Formulir kontak marketing dan impor massal.
 *
 * Nomor telepon dinormalkan ke format internasional tanpa "+" supaya tautan
 * `wa.me` langsung bisa dipakai — tidak ada nomor yang menggantung karena
 * masih memakai format lokal "08xx".
 */

const initialState: MarketingActionState = { status: "idle" };

/** "0812-3456-7890" → "6281234567890". Nomor non-Indonesia tetap dipakai apa adanya. */
export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("62")) return digits;
  if (digits.length <= 10) return "62" + digits;
  return digits;
}

export function ContactForm() {
  const [state, formAction, pending] = useActionState(
    createMarketingContactAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Nama <span className="text-red-300">*</span>
          </span>
          <input
            name="name"
            required
            minLength={2}
            placeholder="Nama lengkap"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Nomor WhatsApp
          </span>
          <input
            name="phone"
            inputMode="tel"
            placeholder="0812-3456-7890"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Email
          </span>
          <input
            name="email"
            type="email"
            placeholder="nama@perusahaan.co.id"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Sumber
          </span>
          <input
            name="source"
            placeholder="Website / Referral / Pameran"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Tag <span className="text-charcoal-500">(pisahkan dengan koma)</span>
          </span>
          <input
            name="tags"
            placeholder="priority, vip, proyek"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
            Kanal Pilihan
          </span>
          <select
            name="preferredChannel"
            defaultValue="WHATSAPP"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="WHATSAPP">WhatsApp</option>
            <option value="EMAIL">Email</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="TELEGRAM">Telegram</option>
            <option value="FACEBOOK">Facebook</option>
          </select>
        </label>
      </div>

      <label className="flex items-start gap-2 text-xs leading-5 text-charcoal-400">
        <input
          type="checkbox"
          name="isSubscribed"
          defaultChecked
          className="mt-0.5 rounded border-white/20 bg-transparent"
        />
        Kontak bersedia dihubungi kembali untuk penawaran dan informasi layanan.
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
        Simpan Kontak
      </button>
    </form>
  );
}

/**
 * Impor kontak massal dari CSV sederhana.
 *
 * Format: nama,email,telp,tag1|tag2
 * Baris yang tidak punya email maupun telepon akan ditolak dengan pesan
 * yang jelas, bukan diam-diam terlewat.
 */
export function ContactImportForm({ onDone }: { onDone?: () => void }) {
  const [state, formAction, pending] = useActionState(
    importMarketingContactsAction,
    initialState
  );
  const [raw, setRaw] = useState("");

  /** Ubah teks CSV menjadi payload JSON yang dipahami backend. */
  const toPayload = () => {
    const contacts = raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name = "", email = "", phone = "", tags = ""] = line
          .split(",")
          .map((part) => part.trim());
        return {
          name,
          email: email || undefined,
          phone: phone || undefined,
          tags: tags ? tags.split("|").map((t) => t.trim()).filter(Boolean) : [],
        };
      })
      .filter((contact) => contact.name);
    return JSON.stringify({ contacts, duplicateHandling: "SKIP" });
  };

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <span className="mb-1.5 block text-xs font-medium text-charcoal-300">
          Data CSV
        </span>
        <textarea
          rows={7}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder={"Budi Santoso,budi@contoh.co.id,0812-3456-7890,priority|vip\nSiti Rahayu,siti@contoh.co.id,0813-9876-5432"}
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm leading-relaxed text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
        />
        <span className="mt-1.5 block text-[11px] text-charcoal-500">
          Urutan kolom: nama, email, telepon, tag (tag dipisahkan tanda&nbsp;
          <code className="text-charcoal-400">|</code>).
        </span>
      </div>
      <input type="hidden" name="payload" value={toPayload()} />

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
        disabled={pending || raw.trim().length === 0}
        className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-5 py-2.5 text-sm font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-55"
      >
        {pending ? (
          <Loader2 size={15} className="animate-spin" />
        ) : (
          <Upload size={15} />
        )}
        Impor Kontak
      </button>
    </form>
  );
}
