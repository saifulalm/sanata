"use client";

/**
 * Panel Social SEO + form metrik manual.
 *
 * Dua bagian dalam satu panel:
 * 1. Form caption per platform → analyzer backend
 *    (`POST /ai/seo/social/analyze`).
 * 2. Form metrik manual untuk post milik Sanata sendiri
 *    (`PATCH /social/posts/:id/metrics`).
 *
 * Aturan penting:
 * - Semua request lewat `adminFetch` dengan path RELATIF (tanpa `/api`),
 *   karena wrapper sudah menambah prefix `NEXT_PUBLIC_API_URL`.
 * - Skor, grade, dan status check SELALU dari backend — tidak dihitung ulang.
 * - `searchShare` hanya dibaca dari response, tidak pernah dikirim.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";

import { adminFetch, formatAdminError } from "@/lib/adminApi.client";
import {
  DAFTAR_PLATFORM,
  LABEL_GRADE,
  LABEL_PLATFORM,
  specFieldPlatform,
  type OwnedSocialPost,
  type SocialPostMetricsView,
  type SocialSeoAnalysis,
  type SocialSeoCheckStatus,
  type SocialSeoFieldKey,
  type SocialSeoPlatform,
} from "@/lib/socialSeoResources";
import { Badge, Panel, btn, inputClass, selectClass, textareaClass } from "@/components/admin/ui";

/** Label & kelas badge untuk tiap status check dari backend. */
const STATUS_CHECK: Record<SocialSeoCheckStatus, { label: string; kelas: string }> = {
  good: { label: "Baik", kelas: "border-emerald-400/25 bg-emerald-500/12 text-emerald-200" },
  warning: {
    label: "Perlu Perhatian",
    kelas: "border-amber-400/25 bg-amber-500/12 text-amber-200",
  },
  bad: { label: "Perlu Perbaikan", kelas: "border-red-400/25 bg-red-500/12 text-red-200" },
};

/** Kolom form per field platform. */
type NilaiField = Partial<Record<SocialSeoFieldKey, string>>;

/** Keadaan form metrik manual. */
interface FormMetrik {
  totalViews: string;
  searchViews: string;
  searchQueries: string;
}

/** Keadaan awal form metrik — string kosong berarti "belum diisi", bukan nol. */
const FORM_METRIK_AWAL: FormMetrik = { totalViews: "", searchViews: "", searchQueries: "" };

/**
 * Panel utama tab Media Sosial.
 */
export function SocialSeoPanel() {
  const [platform, setPlatform] = useState<SocialSeoPlatform>("instagram");
  const [nilai, setNilai] = useState<NilaiField>({});
  const [primaryKeyword, setPrimaryKeyword] = useState("");
  const [captionPembanding, setCaptionPembanding] = useState<string[]>(["", "", ""]);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [requiresAiLabel, setRequiresAiLabel] = useState(false);

  const [analisis, setAnalisis] = useState<SocialSeoAnalysis | null>(null);
  const [menganalisis, setMenganalisis] = useState(false);
  const [galatAnalisis, setGalatAnalisis] = useState<string | null>(null);

  const [post, setPost] = useState<OwnedSocialPost[]>([]);
  const [postDipilih, setPostDipilih] = useState("");
  const [metrik, setMetrik] = useState<FormMetrik>(FORM_METRIK_AWAL);
  const [hasilMetrik, setHasilMetrik] = useState<SocialPostMetricsView | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [galatMetrik, setGalatMetrik] = useState<string | null>(null);

  const spesifikasi = useMemo(() => specFieldPlatform(platform), [platform]);

  /** Ambil daftar post milik Sanata sendiri untuk form metrik. */
  const muatPost = useCallback(async (): Promise<OwnedSocialPost[]> => {
    // Filter kepemilikan diminta ke server (`ownedBySanata=true`), bukan
    // difilter di sisi klien — daftar post diurutkan dari yang terbaru, jadi
    // post milik Sanata yang lama bisa ada di halaman berikutnya dan tak
    // pernah terlihat kalau difilter setelah pemagination.
    const res = await adminFetch<{ data: OwnedSocialPost[] }>(
      "/social/posts?ownedBySanata=true&limit=100"
    );
    // Filter klien tetap dipertahankan sebagai jaring pengaman.
    return (res?.data ?? []).filter((item) => item.isOwnedBySanata);
  }, []);

  useEffect(() => {
    // Panggilan async di dalam effect: state baru hanya di-set setelah
    // request selesai, jadi tidak ada setState sinkron yang memicu
    // cascading render.
    let dibatalkan = false;
    void (async () => {
      try {
        const milik = await muatPost();
        if (!dibatalkan) setPost(milik);
      } catch (err) {
        if (!dibatalkan) {
          setGalatMetrik(
            formatAdminError(err, "Daftar post tidak dapat dimuat. Coba lagi nanti.")
          );
        }
      }
    })();
    return () => {
      dibatalkan = true;
    };
  }, [muatPost]);

  /** Ganti platform → form dan hasil analisis direset. */
  function gantiPlatform(next: SocialSeoPlatform) {
    setPlatform(next);
    setNilai({});
    setAnalisis(null);
    setGalatAnalisis(null);
  }

  /** Reset seluruh isi form analyzer. */
  function resetForm() {
    setNilai({});
    setPrimaryKeyword("");
    setCaptionPembanding(["", "", ""]);
    setIsAiGenerated(false);
    setRequiresAiLabel(false);
    setAnalisis(null);
    setGalatAnalisis(null);
  }

  /** Validasi cepat di client — hanya untuk umpan balik, bukan aturan final. */
  function validasiClient(): string | null {
    for (const spec of spesifikasi) {
      const isi = (nilai[spec.key] ?? "").trim();
      if (spec.required && isi.length === 0) {
        return `${spec.label} wajib diisi untuk ${LABEL_PLATFORM[platform]}.`;
      }
    }
    return null;
  }

  /** Kirim satu payload ke analyzer backend. */
  async function jalankanAnalisis() {
    if (menganalisis) return; // cegah double submit
    const pesanValidasi = validasiClient();
    if (pesanValidasi) {
      setGalatAnalisis(pesanValidasi);
      setAnalisis(null);
      return;
    }

    setMenganalisis(true);
    setGalatAnalisis(null);
    try {
      const payload: Record<string, unknown> = {
        platform,
        primaryKeyword: primaryKeyword.trim() || undefined,
        bestPreviousCaptions: captionPembanding
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
          .slice(0, 3),
        isAiGenerated,
        requiresAiLabel,
      };
      for (const spec of spesifikasi) {
        const isi = (nilai[spec.key] ?? "").trim();
        if (isi.length > 0) payload[spec.key] = isi;
      }

      const res = await adminFetch<{ data: SocialSeoAnalysis }>("/ai/seo/social/analyze", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAnalisis(res?.data ?? null);
    } catch (err) {
      setAnalisis(null);
      setGalatAnalisis(
        formatAdminError(err, "Analisis gagal. Periksa kembali isian dan coba lagi.")
      );
    } finally {
      setMenganalisis(false);
    }
  }

  /** Pilih post → form metrik diisi dari data post yang ada. */
  function pilihPost(id: string) {
    setPostDipilih(id);
    setHasilMetrik(null);
    setGalatMetrik(null);
    const terpilih = post.find((item) => item.id === id);
    setMetrik({
      totalViews: terpilih?.totalViews != null ? String(terpilih.totalViews) : "",
      searchViews: terpilih?.searchViews != null ? String(terpilih.searchViews) : "",
      searchQueries: (terpilih?.searchQueries ?? []).join("\n"),
    });
  }

  /** Simpan metrik manual — `searchShare` selalu dihitung server. */
  async function simpanMetrik() {
    if (!postDipilih || menyimpan) return;

    const total = metrik.totalViews.trim() === "" ? null : Number(metrik.totalViews.trim());
    const cari = metrik.searchViews.trim() === "" ? null : Number(metrik.searchViews.trim());

    if (total !== null && (!Number.isInteger(total) || total < 0)) {
      setGalatMetrik("Total views harus bilangan bulat non-negatif.");
      return;
    }
    if (cari !== null && (!Number.isInteger(cari) || cari < 0)) {
      setGalatMetrik("Search views harus bilangan bulat non-negatif.");
      return;
    }
    if (total !== null && cari !== null && cari > total) {
      setGalatMetrik("Search views tidak boleh lebih besar dari total views.");
      return;
    }

    setMenyimpan(true);
    setGalatMetrik(null);
    try {
      const kueri = metrik.searchQueries
        .split("\n")
        .map((baris) => baris.trim())
        .filter((baris) => baris.length > 0)
        .slice(0, 50);

      const res = await adminFetch<{ data: SocialPostMetricsView }>(
        `/social/posts/${postDipilih}/metrics`,
        {
          method: "PATCH",
          body: JSON.stringify({
            searchViews: cari,
            totalViews: total,
            searchQueries: kueri,
          }),
        }
      );
      // Render ulang baris yang sama dari response server.
      setHasilMetrik(res?.data ?? null);
      setPost((sekarang) =>
        sekarang.map((item) =>
          item.id === postDipilih
            ? {
                ...item,
                searchViews: res?.data?.searchViews ?? item.searchViews,
                totalViews: res?.data?.totalViews ?? item.totalViews,
                searchQueries: res?.data?.searchQueries ?? item.searchQueries,
                searchShare: res?.data?.searchShare ?? item.searchShare,
              }
            : item
        )
      );
    } catch (err) {
      // Input pengguna dipertahankan supaya tidak kehilangan data.
      setHasilMetrik(null);
      setGalatMetrik(
        formatAdminError(err, "Metrik gagal disimpan. Periksa nilai lalu coba lagi.")
      );
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <div className="space-y-5">
      <Panel
        title="Analisis Caption Media Sosial"
        description="Isi caption sesuai platform, lalu minta analyzer menilai kelayakan SEO dan gaya tulisnya."
      >
        <div className="space-y-4">
          <div className="max-w-xs">
            <label
              htmlFor="sos-platform"
              className="mb-1.5 block text-xs font-medium text-charcoal-300"
            >
              Platform
            </label>
            <select
              id="sos-platform"
              className={selectClass}
              value={platform}
              onChange={(event) => gantiPlatform(event.target.value as SocialSeoPlatform)}
            >
              {DAFTAR_PLATFORM.map((item) => (
                <option key={item} value={item}>
                  {LABEL_PLATFORM[item]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {spesifikasi.map((spec, index) => {
              const inputId = `sos-field-${spec.key}-${index}`;
              const panjang = (nilai[spec.key] ?? "").length;
              return (
                <div key={`${spec.key}-${index}`}>
                  <label
                    htmlFor={inputId}
                    className="mb-1.5 block text-xs font-medium text-charcoal-300"
                  >
                    {spec.label}
                    {spec.required ? " (wajib)" : " (opsional)"}
                  </label>
                  {spec.maxLength && spec.maxLength > 400 ? (
                    <textarea
                      id={inputId}
                      className={textareaClass}
                      value={nilai[spec.key] ?? ""}
                      onChange={(event) =>
                        setNilai((sekarang) => ({
                          ...sekarang,
                          [spec.key]: event.target.value,
                        }))
                      }
                    />
                  ) : (
                    <input
                      id={inputId}
                      className={inputClass}
                      value={nilai[spec.key] ?? ""}
                      onChange={(event) =>
                        setNilai((sekarang) => ({
                          ...sekarang,
                          [spec.key]: event.target.value,
                        }))
                      }
                    />
                  )}
                  <p className="mt-1 text-[11px] text-charcoal-500">
                    {spec.maxLength
                      ? `Batas: maks. ${spec.maxLength} karakter`
                      : "Tanpa batas karakter khusus"}
                    {panjang > 0 ? ` · terisi ${panjang} karakter` : ""}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="sos-keyword"
                className="mb-1.5 block text-xs font-medium text-charcoal-300"
              >
                Kata kunci utama
              </label>
              <input
                id="sos-keyword"
                className={inputClass}
                value={primaryKeyword}
                onChange={(event) => setPrimaryKeyword(event.target.value)}
                placeholder="mis. renovasi dapur"
              />
              <p className="mt-1 text-[11px] text-charcoal-500">
                Satu frasa fokus. Caption yang membahas banyak topik akan ditandai.
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-charcoal-300">
                Caption terbaik sebelumnya (maksimal 3)
              </p>
              {captionPembanding.map((item, index) => (
                <input
                  key={index}
                  className={inputClass}
                  value={item}
                  onChange={(event) =>
                    setCaptionPembanding((sekarang) =>
                      sekarang.map((old, i) => (i === index ? event.target.value : old))
                    )
                  }
                  placeholder={`Caption pembanding ${index + 1}`}
                />
              ))}
              <p className="text-[11px] text-charcoal-500">
                Dipakai analyzer untuk menilai kemiripan gaya, bukan sebagai sumber caption.
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <label className="flex items-center gap-2 text-sm text-charcoal-200">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
                checked={isAiGenerated}
                onChange={(event) => {
                  const aktif = event.target.checked;
                  setIsAiGenerated(aktif);
                  // Sumber AI otomatis mengaktifkan label AI secara default.
                  if (aktif) setRequiresAiLabel(true);
                }}
              />
              Konten dibuat dengan AI
            </label>
            <label className="flex items-center gap-2 text-sm text-charcoal-200">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-white/20 bg-charcoal-800"
                checked={requiresAiLabel}
                onChange={(event) => setRequiresAiLabel(event.target.checked)}
              />
              Wajib label AI
            </label>
            {requiresAiLabel ? (
              <p className="text-xs text-charcoal-400">
                Checkbox label AI adalah metadata review, bukan penambahan teks caption.
              </p>
            ) : isAiGenerated ? (
              <p className="text-xs text-amber-300">
                Konten ditandai berasal dari AI, tetapi label AI belum dicentang — pertimbangkan
                memberi label manual sebelum diterbitkan.
              </p>
            ) : (
              <p className="text-xs text-charcoal-500">
                Centang bila caption wajib diberi label AI. Teks caption tidak diubah otomatis.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn("primary", "md")}
              onClick={() => void jalankanAnalisis()}
              disabled={menganalisis}
            >
              {menganalisis ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Menganalisis
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Analisis
                </>
              )}
            </button>
            <button type="button" className={btn("ghost", "md")} onClick={resetForm}>
              <RotateCcw size={14} /> Reset
            </button>
          </div>

          {galatAnalisis && (
            <p className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {galatAnalisis}
            </p>
          )}
        </div>
      </Panel>

      {analisis && (
        <Panel title="Hasil Analisis" description="Seluruh penilaian dihitung di server.">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-3xl font-semibold tabular-nums text-charcoal-50">
                {analisis.score}
              </span>
              <Badge
                tone={
                  analisis.grade === "baik"
                    ? "success"
                    : analisis.grade === "cukup"
                      ? "warning"
                      : "danger"
                }
              >
                {LABEL_GRADE[analisis.grade]}
              </Badge>
              <Badge tone="neutral">{LABEL_PLATFORM[analisis.platform] ?? analisis.platform}</Badge>
              {analisis.needsAiLabel && <Badge tone="warning">Wajib label AI</Badge>}
            </div>

            <ul className="space-y-2">
              {analisis.checks.map((check) => {
                const meta = STATUS_CHECK[check.status];
                return (
                  <li
                    key={check.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-charcoal-100">{check.label}</p>
                      <p className="mt-0.5 text-xs text-charcoal-400">{check.message}</p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${meta.kelas}`}
                    >
                      {check.status === "good" && <CheckCircle2 size={10} />}
                      {meta.label}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-charcoal-100">
                <BarChart3 size={14} />
                Deteksi gaya tulis AI (slop)
              </p>
              <p className="mt-1 text-xs text-charcoal-400">
                {analisis.slop.flagged
                  ? "Perlu ditulis ulang — caption terdeteksi terlalu templatif. Panel tidak menonaktifkan field dan tidak menulis ulang otomatis."
                  : "Tidak ada pola slop yang menonjol pada caption ini."}
              </p>
              {analisis.slop.findings.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-charcoal-400">
                  {analisis.slop.findings.map((temuan, index) => (
                    <li key={index}>{temuan}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panel>
      )}

      <Panel
        title="Pengukuran Traffic Search"
        description="Angka diisi manual dari analytics native platform, lalu dihitung server."
      >
        <div className="space-y-4">
          <p className="flex items-start gap-2 text-xs text-charcoal-400">
            <Info size={14} className="mt-0.5 shrink-0" />
            Hanya post milik Sanata sendiri yang dapat diukur. Post hasil scraping pihak lain
            hanya dibaca, tidak boleh diberi metrik internal.
          </p>

          <div className="max-w-md">
            <label htmlFor="sos-post" className="mb-1.5 block text-xs font-medium text-charcoal-300">
              Post milik Sanata
            </label>
            <select
              id="sos-post"
              className={selectClass}
              value={postDipilih}
              onChange={(event) => pilihPost(event.target.value)}
            >
              <option value="">— Pilih post —</option>
              {post.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.platform} · {item.url ?? item.id}
                </option>
              ))}
            </select>
          </div>

          {postDipilih && (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="sos-total-views"
                  className="mb-1.5 block text-xs font-medium text-charcoal-300"
                >
                  Total views
                </label>
                <input
                  id="sos-total-views"
                  type="number"
                  min={0}
                  step={1}
                  className={inputClass}
                  value={metrik.totalViews}
                  onChange={(event) =>
                    setMetrik((sekarang) => ({ ...sekarang, totalViews: event.target.value }))
                  }
                />
                <p className="mt-1 text-[11px] text-charcoal-500">
                  Kosong berarti belum diisi, bukan nol.
                </p>
              </div>
              <div>
                <label
                  htmlFor="sos-search-views"
                  className="mb-1.5 block text-xs font-medium text-charcoal-300"
                >
                  Search views
                </label>
                <input
                  id="sos-search-views"
                  type="number"
                  min={0}
                  step={1}
                  className={inputClass}
                  value={metrik.searchViews}
                  onChange={(event) =>
                    setMetrik((sekarang) => ({ ...sekarang, searchViews: event.target.value }))
                  }
                />
                <p className="mt-1 text-[11px] text-charcoal-500">
                  Tidak boleh melebihi total views.
                </p>
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="sos-queries"
                  className="mb-1.5 block text-xs font-medium text-charcoal-300"
                >
                  Kueri pencarian
                </label>
                <textarea
                  id="sos-queries"
                  className={textareaClass}
                  value={metrik.searchQueries}
                  onChange={(event) =>
                    setMetrik((sekarang) => ({ ...sekarang, searchQueries: event.target.value }))
                  }
                  placeholder={"satu kueri per baris\nmis. renovasi dapur jakarta"}
                />
              </div>
            </div>
          )}

          {postDipilih && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={btn("primary", "md")}
                onClick={() => void simpanMetrik()}
                disabled={menyimpan}
              >
                {menyimpan ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Menyimpan
                  </>
                ) : (
                  <>
                    <BarChart3 size={14} /> Simpan metrik
                  </>
                )}
              </button>
            </div>
          )}

          {galatMetrik && (
            <p className="flex items-start gap-2 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {galatMetrik}
            </p>
          )}

          {hasilMetrik && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-sm font-medium text-charcoal-100">Hasil pengukuran tersimpan</p>
              <div className="mt-2 grid gap-2 text-xs text-charcoal-400 sm:grid-cols-3">
                <p>
                  Total views:{" "}
                  <span className="text-charcoal-200">
                    {hasilMetrik.totalViews != null ? hasilMetrik.totalViews : "belum tersedia"}
                  </span>
                </p>
                <p>
                  Search views:{" "}
                  <span className="text-charcoal-200">
                    {hasilMetrik.searchViews != null ? hasilMetrik.searchViews : "belum tersedia"}
                  </span>
                </p>
                <p>
                  Search share:{" "}
                  <span className="text-charcoal-200">
                    {hasilMetrik.searchShare != null ? `${hasilMetrik.searchShare}%` : "belum tersedia"}
                  </span>
                </p>
              </div>
              {hasilMetrik.limitation && (
                <p className="mt-2 text-xs text-amber-300">{hasilMetrik.limitation}</p>
              )}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
