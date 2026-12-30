"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { Save, Sparkles, Upload, X, ImageIcon } from "lucide-react";
import { updateSettingsAction, type SiteContentActionState } from "./actions";
import type { AdminSiteSetting } from "@/lib/adminResources";
import { Panel } from "@/components/admin/ui";
import { uploadMediaAction } from "@/app/admin/(dashboard)/media-actions";
import { mediaSrc } from "@/lib/media";

const initialState: SiteContentActionState = { status: "idle" };

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/10 px-4 py-2 text-sm font-semibold text-desert-400 transition-all hover:border-desert-400/60 hover:bg-desert-400/20 disabled:opacity-60"
    >
      <Save size={14} /> {pending ? "Menyimpan..." : "Simpan Pengaturan"}
    </button>
  );
}

/**
 * Bilah simpan yang menempel di bagian bawah layar.
 *
 * Form pengaturan situs memuat ratusan field (semua setelan CMS dalam satu
 * `<form>`), jadi halaman ini bisa tumbuh sampai belasan ribu piksel.
 * Tombol simpan yang hanya ada di header panel berarti admin harus menggulir
 * kembali ke ATAS halaman — dari bagian "Halaman Legal" di paling bawah —
 * untuk menyimpan perubahan. Bilah lengket ini membuat tombol selalu
 * terjangkau tanpa mengubah posisi dokumen.
 *
 * `sticky bottom-0` bekerja karena tak ada leluhur yang punya `overflow`
 * tersembunyi; yang menggulir adalah dokumen itu sendiri.
 */
function StickySaveBar({ message, error }: { message?: string; error?: string }) {
  return (
    /*
     * Lebar bilah PERSIS sama dengan kartu Panel di atasnya: tanpa
     * `-mx-5` (margin negatif) bilah ini melebar 20px ke kiri dan kanan
     * dibanding kartu, sehingga tepinya tidak rata dengan isi panel dan
     * tombol Simpan di sini bergeser 24px dari tombol Simpan di header
     * panel. Padding dalam `px-5` sengaja disamakan dengan `px-5` header
     * Panel supaya tepi kanan kedua tombol sama persis.
     */
    <div className="sticky bottom-0 z-10 mt-6 rounded-xl border border-line-soft bg-surface-sunken/95 px-5 py-2.5 shadow-[0_-8px_24px_rgba(2,6,23,0.45)] backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted">
          {error ? (
            <span className="text-red-400">{error}</span>
          ) : message ? (
            <span className="text-emerald-400">{message}</span>
          ) : (
            "Perubahan langsung terlihat di situs publik setelah disimpan."
          )}
        </p>
        <SaveButton />
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10 transition";

/**
 * Opsi pilihan untuk setting bertipe "select".
 *
 * Dipakai agar admin memilih dari daftar yang sah, bukan mengetik bebas.
 * Backend juga memvalidasi nilainya, jadi pilihan di sini dan allowable
 * value di backend tak bisa berbeda.
 */
const SELECT_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  "appearance.default_theme": [
    { value: "dark", label: "Gelap" },
    { value: "light", label: "Terang" },
  ],
  "appearance.pattern": [
    { value: "grid", label: "Grid Garis Halus" },
    { value: "dots", label: "Titik Halus" },
    { value: "none", label: "Tanpa Pola" },
  ],
};

/**
 * Pemilih berkas gambar untuk setting bertipe "image" (logo, favicon).
 * Mengunggah lewat Server Action yang sama dengan Pustaka Media, lalu
 * menyimpan URL hasilnya pada input tersembunyi `setting:<key>` sehingga
 * formulir induk tetap membaca nilai seperti biasa.
 */
function ImageSettingField({ name, defaultValue }: { name: string; defaultValue: string }) {
  const [url, setUrl] = useState(defaultValue);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    setError("");
    const payload = new FormData();
    payload.append("file", file);
    startTransition(async () => {
      const result = await uploadMediaAction(payload);
      if (result.ok) setUrl(result.media.url);
      else setError(result.message);
    });
  };

  return (
    <div>
      <input type="hidden" name={name} value={url} />
      {url ? (
        <div className="flex items-center gap-3 rounded-[1.25rem] border border-white/10 bg-white/[0.03] p-3">
          {/* Pratinjau memakai img biasa — aman untuk SVG statis maupun hasil unggahan. */}
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-white/[0.04]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaSrc(url)} alt="" className="h-full w-full object-contain" />
          </div>
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-charcoal-400">{url}</p>
          <button
            type="button"
            onClick={() => setUrl("")}
            className="rounded-xl p-1.5 text-charcoal-400 hover:bg-red-500/10 hover:text-red-300"
            aria-label="Hapus gambar"
          >
            <X size={15} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isPending}
          className="flex w-full items-center justify-center gap-2 rounded-[1.25rem] border border-dashed border-desert-400/20 bg-white/[0.03] px-4 py-6 text-sm text-charcoal-400 hover:border-desert-400/35 hover:text-desert-200 disabled:opacity-60"
        >
          {isPending ? (
            <>
              <Upload size={16} className="animate-pulse" /> Mengunggah...
            </>
          ) : (
            <>
              <ImageIcon size={16} /> Pilih gambar
            </>
          )}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
      <p className="mt-1 text-[11px] text-charcoal-500">
        JPEG, PNG, WEBP, GIF, atau SVG · atau masukkan URL gambar secara manual
      </p>
    </div>
  );
}

/**
 * Satu field pengaturan: input terkontrol + tombol bantuan AI. AI mengisi
 * nilai field dari prompt berbasis label dan grup pengaturan, sehingga admin
 * bisa mempercepat pengisian teks — hasilnya tetap bisa diedit bebas sebelum
 * disimpan.
 */
function SettingField({ setting }: { setting: AdminSiteSetting }) {
  const [value, setValue] = useState(setting.value);
  const [aiError, setAiError] = useState("");
  const [aiPending, startAi] = useTransition();
  const selectOptions = SELECT_OPTIONS[setting.key];

  const generateWithAi = () => {
    const isLong = setting.type === "textarea";
    const prompt = [
      "Anda penulis konten situs web resmi perusahaan konstruksi SANATA GROUP (Tangerang Selatan, Indonesia).",
      "Spesialisasi: konstruksi struktural & renovasi (SANATA) serta desain interior, fit out, dan finishing (RUMAMESRA).",
      `Tulis isi pengaturan "${setting.label}" (grup: ${setting.group}) untuk panel admin situs tersebut.`,
      isLong
        ? "Tulis 2-3 kalimat profesional dalam Bahasa Indonesia yang jelas dan meyakinkan."
        : "Tulis satu kalimat pendek (maksimal 25 kata).",
      "Balas HANYA dengan isi kontennya — tanpa tanda kutip, tanpa penjelasan, tanpa judul.",
    ].join("\n");

    setAiError("");
    startAi(async () => {
      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [{ role: "user", content: prompt }],
            temperature: 0.7,
            maxTokens: 220,
          }),
        });
        const json = await res.json().catch(() => ({}));
        const text = json?.data?.content?.trim();
        if (!res.ok || !text) {
          setAiError(json?.error || "AI tidak dapat membuat saran. Coba lagi.");
          return;
        }
        setValue(text);
      } catch {
        setAiError("Layanan AI tidak terjangkau. Coba lagi nanti.");
      }
    });
  };

  return (
    /*
     * `min-w-0` WAJIB di sini. Item grid punya `min-width: auto` secara
     * bawaan, jadi isinya tak boleh menyusut lebih kecil dari lebar
     * minimumnya. Untuk `<textarea>`/`input` berlebar, `min-content` itu
     * berasal dari atribut `cols` bawaan (~400px) — bukan dari teks yang
     * ditampilkan. Akibatnya satu field memaksa kolom grid melebar,
     * dan di layar sempit seluruh halaman ikut melebar (scroll horizontal).
     *
     * `min-w-0` mengizinkan field menyusut mengikuti lebar kolom.
     */
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="block text-[11px] font-medium uppercase tracking-[0.16em] text-charcoal-400">
          {setting.label}
        </label>
        <button
          type="button"
          onClick={generateWithAi}
          disabled={aiPending}
          title="Buat saran isi konten dengan AI"
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-charcoal-300 transition-colors hover:border-desert-400/40 hover:text-desert-400 disabled:opacity-60"
        >
          <Sparkles size={11} className={aiPending ? "animate-pulse" : undefined} />
          {aiPending ? "Membuat..." : "Rancang dengan AI"}
        </button>
      </div>
      {selectOptions ? (
        <select
          name={`setting:${setting.key}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={inputClass}
        >
          {selectOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : setting.type === "textarea" ? (
        <textarea
          name={`setting:${setting.key}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={3}
          className={inputClass}
        />
      ) : (
        <input
          name={`setting:${setting.key}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={inputClass}
        />
      )}
      {/*
        Nilai snapshot saat form dirender. Dipakai Server Action untuk
        menentukan field mana yang benar-benar berubah — tanpa ini, form
        yang memuat seluruh 121 setting akan menimpa nilai database yang
        lebih baru dengan nilai basi milik snapshot ini.
      */}
      <input type="hidden" name={`setting-base:${setting.key}`} value={setting.value} />
      {aiError && <p className="mt-1 text-xs text-red-400">{aiError}</p>}
    </div>
  );
}

export function SettingsForm({
  settings,
  title = "Teks & Info Umum",
  description = "Headline hero, tagline, dan detail kontak",
  showGroupLabels = true,
  children,
}: {
  settings: AdminSiteSetting[];
  title?: string;
  description?: string;
  showGroupLabels?: boolean;
  /**
   * Konten tambahan yang dirender DI DALAM `<form>`, setelah panel
   * pengaturan.
   *
   * Ini bukan sekadar dekorasi: elemen-elemen ini harus berada di dalam
   * form yang sama supaya batas bawah form sama dengan batas bawah
   * halaman. Batas itulah yang menentukan kapan bilah simpan lengket
   * berhenti menempel — kalau form berakhir lebih tinggi daripada
   * halaman, bilah simpan terlepas begitu admin menggulir melewati
   * ujung form, dan tombol Simpan ikut hilang dari layar.
   */
  children?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(updateSettingsAction, initialState);

  const groups = new Map<string, AdminSiteSetting[]>();
  for (const setting of settings) {
    const list = groups.get(setting.group) ?? [];
    list.push(setting);
    groups.set(setting.group, list);
  }

  return (
    /*
     * Form membungkus seluruh `Panel` — termasuk tombol "Simpan Pengaturan"
     * yang ada di slot `actions` pada header panel.
     *
     * Tombol itu HARUS berada di dalam elemen `<form>`: `SaveButton` memakai
     * `useFormStatus()` yang membaca konteks React `<form>` terdekat, jadi
     * atribut HTML `form="..."` tak akan cukup (konteksnya tidak terbentuk)
     * dan tombol pun tak akan pernah menampilkan status "Menyimpan...".
     *
     * `Panel` sendiri tidak diubah — ia dipakai hundreds kali di panel admin
     * lain, jadi bentuknya dibiarkan apa adanya.
     */
    <form action={formAction}>
      <Panel
        title={title}
        description={description}
        actions={<SaveButton />}
      >
        {state.status === "error" && (
          <p className="mb-4 text-sm text-red-400">{state.message}</p>
        )}
        {state.status === "success" && (
          <p className="mb-4 text-sm text-emerald-400">{state.message}</p>
        )}

        <div className="space-y-6">
          {[...groups.entries()].map(([group, items]) => (
            <div key={group}>
              {showGroupLabels && (
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-charcoal-500">
                  {group}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {items.map((setting) =>
                  setting.type === "image" ? (
                    /* `min-w-0` — sama seperti `SettingField`, item grid
                       tak boleh punya lebar minimum bawaan. */
                    <div key={setting.key} className="min-w-0">
                      <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.16em] text-charcoal-400">
                        {setting.label}
                      </label>
                      <ImageSettingField
                        name={`setting:${setting.key}`}
                        defaultValue={setting.value}
                      />
                      {/* Baseline snapshot — lihat catatan di `SettingField`. */}
                      <input type="hidden" name={`setting-base:${setting.key}`} value={setting.value} />
                    </div>
                  ) : (
                    <SettingField key={setting.key} setting={setting} />
                  )
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {children}

      {/*
       * Bilah simpan diletakkan DI LUAR `<Panel>` tapi tetap di dalam
       * `<form>`, dan sebagai elemen TERAKHIR form.
       *
       * Dua alasan:
       *
       * 1. `Panel` memakai `backdrop-blur-xl`. Elemen dengan
       *    `backdrop-filter` membuat containing block, dan
       *    `position: sticky` di dalam containing block yang ikut ter-scroll
       *    tidak akan menempel ke viewport — ia menempel ke kotak panel itu
       *    sendiri. Diuji langsung di browser: bilah simpan tetap di
       *    posisi `-2917px` saat halaman digulir ke bawah, artinya tidak
       *    menempel sama sekali.
       *
       * 2. Urutannya harus paling akhir. `sticky bottom-0` menahan elemen
       *    di tepi bawah viewport selama elemen itu masih "di depan" ujung
       *    leluhurnya. Kalau bilah ini diletakkan sebelum kartu Legal, maka
       *    posisinya natural ada ribuan piksel di atas akhir halaman,
       *    dan begitu digulir ke bawah ia terlepas dari layar — justru di
       *    bagian paling bawah tempat tombol Simpan paling dibutuhkan.
       *
       * Sebagai elemen terakhir, bilah ini menempel di tepi bawah viewport
       * selama halaman masih panjang, dan "dilepas" tepat di akhir
       * halaman, tempat di mana isinya sudah terlihat penuh.
       */}
      <StickySaveBar
        message={state.status === "success" ? state.message : undefined}
        error={state.status === "error" ? state.message : undefined}
      />
    </form>
  );
}