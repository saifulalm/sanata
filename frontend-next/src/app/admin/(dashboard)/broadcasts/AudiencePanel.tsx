"use client";

/**
 * Panel "Audiens" (kontak broadcast).
 *
 * Fungsi intinya tetap sama seperti sebelumnya — menambah kontak manual dan
 * melihat siapa saja yang bisa dikirimi pesan. Yang berubah adalah
 * keterbacaan: pencarian, filter consent, dan tampilan tabel/carded yang
 * menyatu untuk desktop dan mobile (bukan dua implementasi terpisah yang
 * bisa berbeda isi).
 *
 * Kolom consent diberi penjelasan, karena ini penentu apakah kontak boleh
 * dikirimi pesan atau tidak — bukan sekadar label teknis.
 */

import { useMemo, useState, useTransition } from "react";
import { Plus, Search, UserRound, X } from "lucide-react";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import { CHANNEL_LABELS, formatDate } from "./broadcastMeta";
import {
  createBroadcastContactAction,
  deleteBroadcastContactAction,
  type BroadcastActionState,
} from "./actions";
import type { BroadcastChannel, BroadcastContact } from "@/lib/adminResources";

const initialState: BroadcastActionState = { status: "idle" };

type ConsentFilter = "ALL" | "CONSENTED" | "NO_CONSENT";

/** Form tambah kontak manual. */
function AddContactForm({ onNotice }: { onNotice: (message: string) => void }) {
  const [state, setState] = useState<BroadcastActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(async () => {
          const result = await createBroadcastContactAction(initialState, formData);
          setState(result);
          if (result.status === "success") {
            onNotice("Kontak ditambahkan.");
            // Reset form setelah sukses supaya admin bisa menambah lagi.
            event.currentTarget.reset();
          }
        });
      }}
      className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
    >
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">Nama</span>
        <input
          name="name"
          required
          minLength={2}
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">Email</span>
        <input
          name="email"
          type="email"
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">WhatsApp</span>
        <input
          name="phone"
          inputMode="numeric"
          placeholder="6281234567890"
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">Telegram Chat ID</span>
        <input
          name="telegramChatId"
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">Kanal utama</span>
        <select
          name="preferredChannel"
          defaultValue=""
          className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        >
          <option value="">Tidak ditentukan</option>
          {(
            ["WHATSAPP", "EMAIL", "TELEGRAM", "INSTAGRAM", "FACEBOOK", "THREADS"] as BroadcastChannel[]
          ).map((channel) => (
            <option key={channel} value={channel}>
              {CHANNEL_LABELS[channel]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs text-charcoal-400">Tag</span>
        <input
          name="tags"
          placeholder="vip, lead"
          className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
        />
      </label>
      <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-charcoal-200">
        <input
          type="checkbox"
          name="consent"
          className="h-4 w-4 rounded border-white/20 accent-desert-400"
        />
        Sudah menyetujui
      </label>
      <div className="flex items-end">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
        >
          <Plus size={14} />
          {isPending ? "Menyimpan..." : "Tambah kontak"}
        </button>
      </div>

      {state.status !== "idle" && state.message && (
        <p
          className={`rounded-xl border px-3.5 py-2.5 text-xs md:col-span-2 xl:col-span-4 ${
            state.status === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

/** Tombol nonaktifkan satu kontak. */
function ContactActions({
  contact,
  onNotice,
}: {
  contact: BroadcastContact;
  onNotice: (message: string) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const { ask, dialogProps } = useConfirm(isPending);

  return (
    <>
      <button
        type="button"
        disabled={isPending}
        onClick={() =>
          ask({
            title: `Nonaktifkan ${contact.name}?`,
            description:
              "Kontak berhenti menerima broadcast. Riwayat pengiriman tetap tersimpan untuk audit.",
            confirmLabel: "Nonaktifkan",
            onConfirm: () => {
              startTransition(async () => {
                const result = await deleteBroadcastContactAction(contact.id);
                onNotice(
                  result.message ??
                    (result.ok ? "Kontak dinonaktifkan." : "Gagal menonaktifkan."),
                );
              });
            },
          })
        }
        className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
        title="Nonaktifkan kontak"
        aria-label={`Nonaktifkan ${contact.name}`}
      >
        <X size={15} />
      </button>
      <ConfirmDialog {...dialogProps} />
    </>
  );
}

/**
 * Daftar kontak dengan pencarian dan filter consent.
 *
 * Pencarian mencakup nama, email, nomor, dan tag — admin sering mencari
 * "Budi" lewat email, bukan nama.
 */
export function AudiencePanel({
  contacts,
  onNotice,
}: {
  contacts: BroadcastContact[];
  onNotice: (message: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [consentFilter, setConsentFilter] = useState<ConsentFilter>("ALL");

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (consentFilter === "CONSENTED" && !contact.consent) return false;
      if (consentFilter === "NO_CONSENT" && contact.consent) return false;
      if (!keyword) return true;

      const haystack = [
        contact.name,
        contact.email ?? "",
        contact.phone ?? "",
        contact.telegramChatId ?? "",
        contact.instagramHandle ?? "",
        ...contact.tags,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(keyword);
    });
  }, [contacts, search, consentFilter]);

  const consentedCount = contacts.filter((contact) => contact.consent).length;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-charcoal-500">
          Tambah kontak manual
        </p>
        <AddContactForm onNotice={onNotice} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[16rem] flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama, email, nomor, atau tag..."
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 py-2.5 pl-9 pr-3.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "ALL", label: `Semua · ${contacts.length}` },
              { value: "CONSENTED", label: `Consent · ${consentedCount}` },
              { value: "NO_CONSENT", label: `Tanpa consent · ${contacts.length - consentedCount}` },
            ] as Array<{ value: ConsentFilter; label: string }>
          ).map((item) => {
            const isActive = consentFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setConsentFilter(item.value)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                  isActive
                    ? "border-desert-400/35 bg-desert-400/15 text-desert-200"
                    : "border-white/10 bg-white/[0.03] text-charcoal-400 hover:text-charcoal-100"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
          <UserRound size={22} className="mx-auto text-charcoal-500" />
          <p className="mt-3 text-sm font-medium text-charcoal-100">
            {contacts.length === 0
              ? "Belum ada kontak broadcast"
              : "Tidak ada kontak yang cocok"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-charcoal-400">
            {contacts.length === 0
              ? "Tambahkan kontak manual di atas, atau biarkan formulir kontak publik mengisinya otomatis."
              : "Ubah kata kunci pencarian atau filter consent."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] uppercase tracking-[0.16em] text-charcoal-400">
                <th className="px-4 py-3 font-semibold">Nama</th>
                <th className="px-4 py-3 font-semibold">Identitas</th>
                <th className="px-4 py-3 font-semibold">Kanal utama</th>
                <th className="px-4 py-3 font-semibold">Tag</th>
                <th className="px-4 py-3 font-semibold">Consent</th>
                <th className="px-4 py-3 font-semibold">Riwayat</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filtered.map((contact) => (
                <tr key={contact.id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium text-charcoal-100">{contact.name}</p>
                    <p className="mt-0.5 text-[11px] text-charcoal-500">
                      Diperbarui {formatDate(contact.updatedAt)}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-charcoal-400">
                    {contact.email && <p>Email: {contact.email}</p>}
                    {contact.phone && <p>WA: {contact.phone}</p>}
                    {contact.telegramChatId && (
                      <p>Telegram: {contact.telegramChatId}</p>
                    )}
                    {contact.instagramHandle && (
                      <p>IG: {contact.instagramHandle}</p>
                    )}
                    {!contact.email &&
                      !contact.phone &&
                      !contact.telegramChatId &&
                      !contact.instagramHandle && <p>-</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-charcoal-300">
                    {contact.preferredChannel
                      ? CHANNEL_LABELS[contact.preferredChannel]
                      : "-"}
                  </td>
                  <td className="px-4 py-3">
                    {contact.tags.length > 0 ? (
                      <span className="flex flex-wrap gap-1">
                        {contact.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-desert-400/20 bg-desert-400/10 px-2 py-0.5 text-[10px] text-desert-200"
                          >
                            {tag}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="text-xs text-charcoal-500">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                        contact.consent
                          ? "border-emerald-400/25 bg-emerald-500/12 text-emerald-200"
                          : "border-white/10 bg-white/[0.05] text-charcoal-400"
                      }`}
                    >
                      {contact.consent ? "Ya" : "Tidak"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-charcoal-400">
                    {contact.metrics.deliveries} kiriman
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ContactActions contact={contact} onNotice={onNotice} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
