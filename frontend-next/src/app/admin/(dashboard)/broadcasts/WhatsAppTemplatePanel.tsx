"use client";

import { useActionState, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { FileText, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { btn, inputClass, selectClass, textareaClass } from "@/components/admin/ui";
import type { WhatsappTemplate } from "@/lib/adminResources";
import {
  deleteWhatsappTemplateAction,
  saveWhatsappTemplateAction,
  type BroadcastActionState,
} from "./actions";

const initialState: BroadcastActionState = { status: "idle" };

/**
 * Panel pengelolaan template pesan WhatsApp.
 *
 * Satu template dipakai bersama oleh seluruh perangkat yang tertaut, jadi
 * admin cukup mengelola sekali di sini, bukan per akun.
 */
export function WhatsAppTemplatePanel({ templates }: { templates: WhatsappTemplate[] }) {
  const [editing, setEditing] = useState<WhatsappTemplate | null>(null);
  // Stabilkan callback supaya efek di form tidak berjalan tiap render.
  const clearEditing = useCallback(() => setEditing(null), []);

  return (
    <div className="space-y-5">
      <div className="rounded-[1.6rem] border border-white/10 bg-[#07111e]/80 p-5">
        <h3 className="text-base font-semibold text-white">
          {editing ? `Ubah: ${editing.name}` : "Template Baru"}
        </h3>
        <p className="mt-1 text-sm text-charcoal-400">
          Gunakan placeholder <code className="text-desert-200">{"{{nama}}"}</code> untuk
          menyisipkan nama penerima. Kosongkan daftar variabel bila ingin dideteksi otomatis.
        </p>

        <TemplateFormFields
          key={editing?.id ?? "new"}
          template={editing}
          onDone={clearEditing}
        />
      </div>

      <div className="rounded-[1.6rem] border border-white/10 bg-[#07111e]/80 p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white">Daftar Template</h3>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs uppercase tracking-[0.16em] text-charcoal-300">
            {templates.length} template
          </span>
        </div>

        {templates.length === 0 ? (
          <div className="mt-4 rounded-[1.4rem] border border-dashed border-white/12 bg-white/[0.02] p-8 text-center text-sm text-charcoal-400">
            Belum ada template. Buat satu di atas untuk mempercepat pengiriman kampanye.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {templates.map((template) => (
              <TemplateRow
                key={template.id}
                template={template}
                onEdit={() => setEditing(template)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TemplateFormFields({
  template,
  onDone,
}: {
  template: WhatsappTemplate | null;
  onDone: () => void;
}) {
  // Server action dipakai langsung — dibungkus fungsi inline, React tidak
  // pernah mengirim request ke server.
  const [state, formAction, isPending] = useActionState(
    saveWhatsappTemplateAction,
    initialState
  );

  // Kembali ke mode "baru" setelah update berhasil.
  useEffect(() => {
    if (state.status === "success" && template) onDone();
  }, [state.status, template, onDone]);

  return (
    <form action={formAction} className="mt-4 space-y-4">
      {/* Pembeda create/update. Action-nya tetap satu server action agar
          React bisa mengirim request ke server. */}
      <input type="hidden" name="id" value={template?.id ?? ""} />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
            Nama Template
          </span>
          <input
            name="name"
            required
            minLength={2}
            defaultValue={template?.name ?? ""}
            placeholder="Tawaran Proyek Renovasi"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
            Kategori
          </span>
          <input
            name="category"
            defaultValue={template?.category ?? ""}
            placeholder="Promo / Follow-up"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
            Variabel (pisahkan dengan koma)
          </span>
          <input
            name="variables"
            defaultValue={template?.variables.join(", ") ?? ""}
            placeholder="{{nama}}"
            className={inputClass}
          />
        </label>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
          Isi Pesan
        </span>
        <textarea
          name="content"
          required
          minLength={5}
          rows={7}
          defaultValue={template?.content ?? ""}
          placeholder="Halo {{nama}}, kami-protein proyek renovasi Anda..."
          className={textareaClass}
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-charcoal-200">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={template?.isActive ?? true}
            className="h-4 w-4 rounded border-white/20 bg-transparent"
          />
          Aktif
        </label>

        <button type="submit" disabled={isPending} className={btn("primary")}>
          {isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {template ? "Simpan Perubahan" : "Simpan Template"}
        </button>

        {template && (
          <button type="button" onClick={onDone} className={btn("ghost")}>
            <X size={15} />
            Batal
          </button>
        )}
      </div>

      {state.message && (
        <p
          className={`rounded-2xl border px-4 py-3 text-sm ${
            state.status === "success"
              ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/20 bg-red-500/10 text-red-200"
          }`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

function TemplateRow({
  template,
  onEdit,
}: {
  template: WhatsappTemplate;
  onEdit: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isPending, startTransition] = useTransition();

  const preview = useMemo(
    () => template.content.replace(/\s+/g, " ").slice(0, 140),
    [template.content]
  );

  return (
    <div className="rounded-[1.4rem] border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-desert-400/20 bg-desert-400/10 p-1.5 text-desert-200">
              <FileText size={13} />
            </span>
            <p className="font-medium text-white">{template.name}</p>
            {template.category && (
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] uppercase tracking-[0.16em] text-charcoal-300">
                {template.category}
              </span>
            )}
            {!template.isActive && (
              <span className="rounded-full border border-amber-400/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] uppercase tracking-[0.16em] text-amber-200">
                Nonaktif
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-charcoal-400">{preview}</p>
          <p className="mt-1.5 text-xs text-charcoal-500">
            Dipakai {template.usageCount} kali
            {template.variables.length > 0 && ` · variabel: ${template.variables.join(", ")}`}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-white"
          >
            <Pencil size={13} />
            Ubah
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 bg-red-500/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-red-200 disabled:opacity-40"
          >
            <Trash2 size={13} />
            Hapus
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Hapus template ${template.name}?`}
        confirmLabel="Hapus"
        description="Kampanye yang memakai template ini tidak ikut terhapus — isi pesan sudah tersimpan penuh."
        pending={isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          startTransition(async () => {
            await deleteWhatsappTemplateAction(template.id);
            setConfirmDelete(false);
          })
        }
      />
    </div>
  );
}

/** Ikon helper agar konsistensi ikon tetap terjaga. */
export function TemplateEmptyIcon() {
  return <Plus size={22} />;
}
