import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, LayoutList } from "lucide-react";
import { requireAdminRole } from "@/lib/adminApi";
import { getSiteCollections, getSiteSettings } from "@/lib/adminResources";
import { SettingsForm } from "./SettingsForm";
import { PageHeader, Panel } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Konten Situs" };

export default async function SiteContentPage() {
  await requireAdminRole("ADMIN", "EDITOR");
  const [collections, settings] = await Promise.all([getSiteCollections(), getSiteSettings()]);

  const byPage = new Map<string, { key: string; label: string; description: string }[]>();
  for (const [key, def] of Object.entries(collections)) {
    const list = byPage.get(def.page) ?? [];
    list.push({ key, label: def.label, description: def.description });
    byPage.set(def.page, list);
  }

  return (
    <div className="space-y-8">

      <PageHeader
        eyebrow="Situs & Konten"
        title="Konten Situs"
        description="Ubah teks dan daftar yang tampil di beranda serta halaman publik lainnya."
      />

      {/*
       * Kartu koleksi (termasuk kelompok "Halaman Legal") dirender sebagai
       * `children` dari `SettingsForm`, bukan sebagai saudara terpisah.
       *
       * Alasannya: `SettingsForm` membungkus isinya dengan satu `<form>`,
       * dan bilah simpan lengket menempel selama masih di dalam form itu.
       * Kalau kartu Legal diletakkan DI LUAR form, form berakhir jauh lebih
       * tinggi daripada halaman — sehingga begitu admin menggulir ke
       * bagian paling bawah, bilah simpan terlepas dan tombol "Simpan"
       * justru tidak lagi terlihat tepat di tempat yang paling butuh
       * tombol itu.
       */}
      <SettingsForm settings={settings}>
        <div className="space-y-6">
          {[...byPage.entries()].map(([page, items]) => (
            <section key={page}>
              <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-charcoal-500">
                {page}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((item) => (
                  <Link
                    key={item.key}
                    href={`/admin/site-content/${item.key}`}
                    className="group flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:border-desert-400/30 hover:bg-white/[0.05]"
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-charcoal-400">
                      <LayoutList size={16} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-medium text-charcoal-200">{item.label}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-charcoal-500">
                        {item.description}
                      </span>
                    </span>
                    <ChevronRight
                      size={16}
                      className="mt-1 shrink-0 text-charcoal-600 transition-colors group-hover:text-desert-400"
                    />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </SettingsForm>
    </div>
  );
}
