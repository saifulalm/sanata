"use client";

import { useState, useEffect, useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, MapPin, Database, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";
import { TableWrap, Th, Td, Tr, Badge, EmptyState } from "@/components/admin/ui";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  createRegion,
  createSource,
  deleteRegion,
  deleteSource,
  getRegions,
  getSources,
  updateRegion,
  updateSource,
  type Region,
  type HargaSource,
} from "@/lib/hargaClient";

type Tab = "regions" | "sources";

interface RegionForm {
  code: string;
  name: string;
  province: string;
  island: string;
}

interface SourceForm {
  name: string;
  sourceType: "MANUAL" | "EXCEL_IMPORT" | "SCRAPED";
  baseUrl: string;
  selectors: string;
}

const EMPTY_REGION: RegionForm = { code: "", name: "", province: "", island: "" };
const EMPTY_SOURCE: SourceForm = {
  name: "",
  sourceType: "MANUAL",
  baseUrl: "",
  selectors: "",
};

const SOURCE_TYPE_LABEL: Record<HargaSource["sourceType"], string> = {
  MANUAL: "Manual",
  EXCEL_IMPORT: "Import Excel",
  SCRAPED: "Scraping",
};

export function WilayahPanel({ canDelete }: { canDelete: boolean }) {
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("regions");
  const [regions, setRegions] = useState<Region[]>([]);
  const [sources, setSources] = useState<HargaSource[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // `pending` pada dialog harus mengikuti status transisi, bukan `true` statis.
  // Kalau selalu `true`, tombol konfirmasi tampil "Memproses..." dan
  // `disabled` — user tidak pernah bisa menyetujui penghapusan.
  const { ask, dialogProps } = useConfirm(isPending);

  // Form state
  const [regionForm, setRegionForm] = useState<RegionForm | null>(null);
  const [editingRegionId, setEditingRegionId] = useState<string | null>(null);
  const [sourceForm, setSourceForm] = useState<SourceForm | null>(null);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      // Minta seluruh data (aktif + nonaktif) supaya daerah/sumber yang
      // dinonaktifkan tetap terlihat dan bisa diaktifkan kembali.
      const [regionList, sourceList] = await Promise.all([
        getRegions(true),
        getSources(true),
      ]);
      setRegions(regionList);
      setSources(sourceList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data wilayah");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Muat data awal saat panel dibuka.
  //
  // Pemanggilan dibungkus `queueMicrotask` supaya penulisan state di dalam
  // `loadData` (hasil fetch server) tidak terjadi sinkron di body efek —
  // aturan `react-hooks/set-state-in-effect` melarang pemanggilan setState
  // sinkron di dalam efek karena memicu render berantai.
  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  // ---------------------------------------------------------------------
  // Region
  // ---------------------------------------------------------------------

  const handleSaveRegion = () => {
    if (!regionForm) return;
    const payload = {
      code: regionForm.code.trim().toUpperCase(),
      name: regionForm.name.trim(),
      province: regionForm.province.trim() || null,
      island: regionForm.island.trim() || null,
    };

    if (!payload.code || !payload.name) {
      setError("Kode dan nama region wajib diisi.");
      return;
    }

    setError(null);
    startTransition(async () => {
      try {
        if (editingRegionId) {
          await updateRegion(editingRegionId, payload);
        } else {
          await createRegion(payload);
        }
        setRegionForm(null);
        setEditingRegionId(null);
        await loadData();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menyimpan region");
      }
    });
  };

  const handleDeleteRegion = (region: Region) => {
    ask({
      title: `Hapus region ${region.name}?`,
      description:
        "Region yang masih dipakai harga referensi tidak bisa dihapus. Tindakan ini tidak bisa dibatalkan.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        void (async () => {
          try {
            await deleteRegion(region.id);
            await loadData();
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus region");
          }
        })();
      },
    });
  };

  const handleToggleRegion = (region: Region) => {
    startTransition(async () => {
      try {
        await updateRegion(region.id, { isActive: !region.isActive });
        await loadData();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal mengubah status daerah");
      }
    });
  };

  const handleToggleSource = (source: HargaSource) => {
    startTransition(async () => {
      try {
        await updateSource(source.id, { isActive: !source.isActive });
        await loadData();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal mengubah status sumber");
      }
    });
  };

  // ---------------------------------------------------------------------
  // Source
  // ---------------------------------------------------------------------

  const handleSaveSource = () => {
    if (!sourceForm) return;
    const payload = {
      name: sourceForm.name.trim(),
      sourceType: sourceForm.sourceType,
      baseUrl: sourceForm.baseUrl.trim() || null,
      selectors: sourceForm.selectors.trim() || null,
    };

    if (!payload.name) {
      setError("Nama sumber wajib diisi.");
      return;
    }

    setError(null);
    startTransition(async () => {
      try {
        if (editingSourceId) {
          await updateSource(editingSourceId, payload);
        } else {
          await createSource(payload);
        }
        setSourceForm(null);
        setEditingSourceId(null);
        await loadData();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal menyimpan sumber");
      }
    });
  };

  const handleDeleteSource = (source: HargaSource) => {
    ask({
      title: `Hapus sumber ${source.name}?`,
      description: "Tindakan ini tidak bisa dibatalkan.",
      confirmLabel: "Hapus",
      onConfirm: () => {
        void (async () => {
          try {
            await deleteSource(source.id);
            await loadData();
            router.refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus sumber");
          }
        })();
      },
    });
  };

  // ---------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------

  return (
    <div className="space-y-6">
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
          <h1 className="text-2xl font-bold tracking-tight text-charcoal-50">Wilayah &amp; Sumber Harga</h1>
          <p className="text-sm text-charcoal-400">
            Kelola daerah dan sumber data yang dipakai untuk estimasi biaya AHSP
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        {[
          { key: "regions" as const, label: "Daerah", icon: MapPin },
          { key: "sources" as const, label: "Sumber Harga", icon: Database },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === key
                ? "border-desert-400 text-desert-300"
                : "border-transparent text-charcoal-400 hover:text-charcoal-200"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-desert-300" />
        </div>
      ) : (
        <>
          {/* ------------------- TAB DAERAH ------------------- */}
          {tab === "regions" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <Button
                  onClick={() => {
                    setEditingRegionId(null);
                    setRegionForm({ ...EMPTY_REGION });
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Tambah Daerah
                </Button>
              </div>

              {regionForm && (
                <div className="rounded-lg border border-white/10 bg-charcoal-800/80 p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-charcoal-50">
                    {editingRegionId ? "Ubah Daerah" : "Tambah Daerah"}
                  </h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="region-code">Kode <span className="text-red-300">*</span></Label>
                      <Input
                        id="region-code"
                        value={regionForm.code}
                        onChange={(e) =>
                          setRegionForm({ ...regionForm, code: e.target.value.toUpperCase() })
                        }
                        placeholder="JKT"
                        maxLength={10}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="region-name">Nama <span className="text-red-300">*</span></Label>
                      <Input
                        id="region-name"
                        value={regionForm.name}
                        onChange={(e) => setRegionForm({ ...regionForm, name: e.target.value })}
                        placeholder="Jakarta"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="region-province">Provinsi</Label>
                      <Input
                        id="region-province"
                        value={regionForm.province}
                        onChange={(e) => setRegionForm({ ...regionForm, province: e.target.value })}
                        placeholder="DKI Jakarta"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="region-island">Pulau</Label>
                      <Input
                        id="region-island"
                        value={regionForm.island}
                        onChange={(e) => setRegionForm({ ...regionForm, island: e.target.value })}
                        placeholder="Jawa"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setRegionForm(null);
                        setEditingRegionId(null);
                      }}
                    >
                      Batal
                    </Button>
                    <Button onClick={handleSaveRegion} disabled={isPending}>
                      {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Simpan
                    </Button>
                  </div>
                </div>
              )}

              {regions.length === 0 ? (
                <EmptyState
                  title="Belum ada daerah"
                  description="Tambahkan daerah agar harga referensi bisa dikelompokkan per lokasi."
                />
              ) : (
                <TableWrap>
                  <table className="w-full min-w-[700px] text-sm">
                    <thead>
                      <tr>
                        <Th>Kode</Th>
                        <Th>Nama Daerah</Th>
                        <Th>Provinsi</Th>
                        <Th>Pulau</Th>
                        <Th>Status</Th>
                        <Th className="text-right">Aksi</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {regions.map((region) => (
                        <Tr key={region.id}>
                          <Td className="font-mono text-charcoal-400">{region.code}</Td>
                          <Td className="font-medium text-charcoal-50">{region.name}</Td>
                          <Td>{region.province ?? "—"}</Td>
                          <Td>{region.island ?? "—"}</Td>
                          <Td>
                            <Badge tone={region.isActive ? "success" : "neutral"}>
                              {region.isActive ? "Aktif" : "Nonaktif"}
                            </Badge>
                          </Td>
                          <Td>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => handleToggleRegion(region)}
                                disabled={isPending}
                                className="rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors disabled:opacity-50"
                                title={region.isActive ? "Nonaktifkan" : "Aktifkan"}
                              >
                                {region.isActive ? "Nonaktifkan" : "Aktifkan"}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingRegionId(region.id);
                                  setRegionForm({
                                    code: region.code,
                                    name: region.name,
                                    province: region.province ?? "",
                                    island: region.island ?? "",
                                  });
                                }}
                                className="flex items-center gap-1 rounded px-2 py-1 text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors"
                                title="Ubah"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  onClick={() => handleDeleteRegion(region)}
                                  className="flex items-center gap-1 rounded px-2 py-1 text-charcoal-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </div>
          )}

          {/* ------------------- TAB SUMBER ------------------- */}
          {tab === "sources" && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <Button
                  onClick={() => {
                    setEditingSourceId(null);
                    setSourceForm({ ...EMPTY_SOURCE });
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Tambah Sumber
                </Button>
              </div>

              {sourceForm && (
                <div className="rounded-lg border border-white/10 bg-charcoal-800/80 p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-charcoal-50">
                    {editingSourceId ? "Ubah Sumber" : "Tambah Sumber"}
                  </h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="source-name">Nama <span className="text-red-300">*</span></Label>
                      <Input
                        id="source-name"
                        value={sourceForm.name}
                        onChange={(e) => setSourceForm({ ...sourceForm, name: e.target.value })}
                        placeholder="SNI Jakarta 2026"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="source-type">Jenis</Label>
                      <select
                        id="source-type"
                        value={sourceForm.sourceType}
                        onChange={(e) =>
                          setSourceForm({
                            ...sourceForm,
                            sourceType: e.target.value as SourceForm["sourceType"],
                          })
                        }
                        className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3 py-2.5 text-sm focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
                      >
                        <option value="MANUAL">Manual</option>
                        <option value="EXCEL_IMPORT">Import Excel</option>
                        <option value="SCRAPED">Scraping</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="source-url">Base URL</Label>
                      <Input
                        id="source-url"
                        value={sourceForm.baseUrl}
                        onChange={(e) => setSourceForm({ ...sourceForm, baseUrl: e.target.value })}
                        placeholder="https://example.com/harga"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="source-selectors">CSS Selectors</Label>
                      <Input
                        id="source-selectors"
                        value={sourceForm.selectors}
                        onChange={(e) => setSourceForm({ ...sourceForm, selectors: e.target.value })}
                        placeholder="harga: .price, satuan: .unit"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSourceForm(null);
                        setEditingSourceId(null);
                      }}
                    >
                      Batal
                    </Button>
                    <Button onClick={handleSaveSource} disabled={isPending}>
                      {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Simpan
                    </Button>
                  </div>
                </div>
              )}

              {sources.length === 0 ? (
                <EmptyState
                  title="Belum ada sumber harga"
                  description="Tambahkan sumber data agar harga referensi bisa dilacak asalnya."
                />
              ) : (
                <TableWrap>
                  <table className="w-full min-w-[700px] text-sm">
                    <thead>
                      <tr>
                        <Th>Nama</Th>
                        <Th>Jenis</Th>
                        <Th>Base URL</Th>
                        <Th>Scraping Terakhir</Th>
                        <Th>Status</Th>
                        <Th className="text-right">Aksi</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {sources.map((source) => (
                        <Tr key={source.id}>
                          <Td className="font-medium text-charcoal-50">{source.name}</Td>
                          <Td>
                            <Badge tone="info">{SOURCE_TYPE_LABEL[source.sourceType]}</Badge>
                          </Td>
                          <Td className="max-w-xs truncate text-charcoal-400">
                            {source.baseUrl ?? "—"}
                          </Td>
                          <Td className="text-charcoal-400">
                            {source.lastScrapedAt
                              ? new Date(source.lastScrapedAt).toLocaleDateString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })
                              : "—"}
                          </Td>
                          <Td>
                            <Badge tone={source.isActive ? "success" : "neutral"}>
                              {source.isActive ? "Aktif" : "Nonaktif"}
                            </Badge>
                          </Td>
                          <Td>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => handleToggleSource(source)}
                                disabled={isPending}
                                className="rounded px-2 py-1 text-xs text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors disabled:opacity-50"
                                title={source.isActive ? "Nonaktifkan" : "Aktifkan"}
                              >
                                {source.isActive ? "Nonaktifkan" : "Aktifkan"}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingSourceId(source.id);
                                  setSourceForm({
                                    name: source.name,
                                    sourceType: source.sourceType,
                                    baseUrl: source.baseUrl ?? "",
                                    selectors: source.selectors ?? "",
                                  });
                                }}
                                className="flex items-center gap-1 rounded px-2 py-1 text-charcoal-400 hover:bg-charcoal-700/50 hover:text-desert-300 transition-colors"
                                title="Ubah"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {canDelete && (
                                <button
                                  onClick={() => handleDeleteSource(source)}
                                  className="flex items-center gap-1 rounded px-2 py-1 text-charcoal-400 hover:bg-red-500/10 hover:text-red-300 transition-colors"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </div>
          )}
        </>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
