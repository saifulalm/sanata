"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Send, Pause, Play, MessageSquare, Mail, Loader2 } from "lucide-react";
import { btn } from "@/components/admin/ui";

/**
 * Aksi baris untuk tabel marketing.
 *
 * Semua mutasi memanggil server action sehingga sesi admin (cookie HTTP-only)
 * tetap dipakai dan token tidak pernah menyentuh kode di sisi klien.
 */

function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  const run = (
    action: () => Promise<{ ok: boolean; message?: string }>,
    onDone?: () => void
  ) => {
    startTransition(async () => {
      const result = await action();
      setFeedback(result.message ?? (result.ok ? "Berhasil" : "Gagal"));
      if (result.ok) {
        router.refresh();
        onDone?.();
      }
    });
  };

  return { pending, feedback, run, setFeedback };
}

export function CampaignRowActions({
  campaignId,
  status,
  onDelete,
  onSend,
}: {
  campaignId: string;
  status: string;
  onDelete: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onSend: (id: string, force: boolean) => Promise<{ ok: boolean; message?: string }>;
}) {
  const { pending, run } = useAction();
  const canSend = status === "DRAFT" || status === "SCHEDULED" || status === "PARTIAL";

  return (
    <div className="flex items-center justify-end gap-1">
      {canSend && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => onSend(campaignId, false))}
          className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-emerald-300 disabled:opacity-40"
          title="Kirim kampanye"
          aria-label={`Kirim kampanye ${campaignId}`}
        >
          <Send size={15} />
        </button>
      )}
      {status === "SENT" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => onSend(campaignId, true))}
          className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-amber-300 disabled:opacity-40"
          title="Kirim ulang"
          aria-label={`Kirim ulang kampanye ${campaignId}`}
        >
          <Play size={15} />
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => onDelete(campaignId))}
        className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
        title="Hapus kampanye"
        aria-label={`Hapus kampanye ${campaignId}`}
      >
        <Trash2 size={15} />
      </button>
      {pending && <Loader2 size={14} className="animate-spin text-charcoal-500" />}
    </div>
  );
}

export function ContactRowActions({
  contactId,
  phone,
  email,
  onDelete,
}: {
  contactId: string;
  phone: string | null;
  email: string | null;
  onDelete: (id: string) => Promise<{ ok: boolean; message?: string }>;
}) {
  const { pending, run } = useAction();
  const waDigits = (phone ?? "").replace(/\D/g, "");
  const hasWa = waDigits.length >= 8;

  return (
    <div className="flex items-center justify-end gap-1">
      {hasWa && (
        <a
          href={`https://wa.me/${waDigits}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-emerald-500/10 hover:text-emerald-300"
          title="Buka WhatsApp"
          aria-label="Buka WhatsApp"
        >
          <MessageSquare size={15} />
        </a>
      )}
      {email && (
        <a
          href={`mailto:${email}`}
          className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-sky-300"
          title="Kirim email"
          aria-label="Kirim email"
        >
          <Mail size={15} />
        </a>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => onDelete(contactId))}
        className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
        title="Nonaktifkan kontak"
        aria-label={`Nonaktifkan kontak ${contactId}`}
      >
        <Trash2 size={15} />
      </button>
      {pending && <Loader2 size={14} className="animate-spin text-charcoal-500" />}
    </div>
  );
}

/**
 * Tombol hapus generik untuk baris tabel.
 *
 * **Penting — batas server/client:** `action` harus berupa *referensi server
 * action* yang diteruskan langsung, bukan closure seperti `() => action(id)`.
 * Closure tidak serializable, jadi tidak bisa melintasi batas Server →
 * Client Component; Next.js akan melempar "Event handlers cannot be passed to
 * Client Component props". Karena itu `id` diteruskan sebagai data biasa dan
 * pemanggilannya dilakukan di sini, di dalam Client Component.
 */
export function DeleteRowButton({
  id,
  label,
  action,
}: {
  /** Id baris yang akan dihapus — data biasa, aman dikirim dari server. */
  id: string;
  label: string;
  /** Server action yang menerima id baris. */
  action: (id: string) => Promise<{ ok: boolean; message?: string }>;
}) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => run(() => action(id))}
      className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
      title={label}
      aria-label={label}
    >
      {pending ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <Trash2 size={15} />
      )}
    </button>
  );
}
