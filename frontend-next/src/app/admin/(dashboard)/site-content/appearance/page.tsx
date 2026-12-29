import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Palette } from "lucide-react";
import { requireAdminRole } from "@/lib/adminApi";
import { getSiteSettings } from "@/lib/adminResources";
import { SettingsForm } from "../SettingsForm";
import { PageHeader, Panel } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Tampilan & Latar" };

/**
 * Halaman "Tampilan & Latar".
 *
 * Berbeda dari `/admin/site-content` (semua pengaturan dalam satu form) dan
 * dari `/admin/site-content/[collection]` (editor daftar), halaman ini
 *KHUSUS untuk pengaturan presentasi: warna permukaan, pola latar, radius
 * sudut, dan tema bawaan.
 *
 * Why route statis (bukan collection):
 *   Pengaturan ini berupa NILAI TUNGGAL, bukan daftar item berulang —
 *   persis bentuk yang `SiteSetting` punya (key/value + group). Model
 *   collection bawaan `title`/`subtitle`/`body`/`imageUrl` tak punya tempat
 *   untuk "hex warna" atau "0.06", dan memaksanya akan menghasilkan data
 *   setengah jadi.
 *
 * Route statis ini juga menang atas `[collection]`, jadi `/appearance`
 * tak pernah jatuh ke editor koleksi dan 404.
 */

/** Group pengaturan yang ditampilkan di halaman ini. */
const APPEARANCE_GROUPS = ["Tampilan & Latar", "Brand", "Brand RUMAMESRA"];

export default async function SiteAppearancePage() {
  await requireAdminRole("ADMIN", "EDITOR");
  const settings = await getSiteSettings();

  // Hanya group yang relevan. `Brand` ikut ditampilkan karena warna aksen
  // menentukan warna tinta pola latar — jadi keduanya tak bisa dilepas
  // dari konteks yang sama.
  const visible = settings.filter((setting) =>
    APPEARANCE_GROUPS.includes(setting.group)
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Situs & Konten"
        title="Tampilan & Latar"
        description="Atur warna latar, pola, radius sudut, dan tema bawaan situs publik."
      />

      <Link
        href="/admin/site-content"
        className="inline-flex items-center gap-1.5 text-xs text-charcoal-400 transition hover:text-desert-300"
      >
        <ArrowLeft size={13} />
        Kembali ke Konten Situs
      </Link>

      {visible.length === 0 ? (
        <Panel
          title="Belum ada pengaturan tampilan"
          description="Jalankan migrasi basis data agar pengaturan tampilan terdaftar."
        >
          <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <Palette size={16} className="mt-0.5 shrink-0 text-charcoal-400" />
            <p className="text-xs leading-relaxed text-charcoal-400">
              Pengaturan ini terdaftar di backend sebagai
              <code className="mx-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-charcoal-300">
                SITE_SETTING_DEFAULTS
              </code>
              dan otomatis ditambahkan ke basis data saat backend berjalan.
              Muat ulang halaman ini beberapa saat lagi.
            </p>
          </div>
        </Panel>
      ) : (
        <SettingsForm
          settings={visible}
          title="Tampilan & Latar"
          description="Perubahan langsung terlihat di situs publik."
        />
      )}
    </div>
  );
}
