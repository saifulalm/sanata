import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader, Panel } from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
// PENTING: Server Component memakai `socialResearchApi` (server-only).
// `socialResearchClient` membaca `document.cookie` — tidak ada di server.
import { getResearchSources } from "@/lib/socialResearchApi";
import { ResearchSearchForm } from "./components/ResearchSearchForm";
import { ResearchSourceManager } from "./components/ResearchSourceManager";

/**
 * Halaman Riset Konstruksi.
 *
 * Server Component: pengambilan data memakai `socialResearchApi`
 * (server-only) — bukan `socialResearchClient` yang membaca `document.cookie`.
 */
export default async function ResearchConstructionPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // `.catch()` supaya satu endpoint bermasalah tidak menjatuhkan halaman.
  const sources = await getResearchSources().catch(() => []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Riset Topik"
        title="Riset Konstruksi"
        description="Cari topik dan posting orang-orang tentang pembangunan rumah, renovasi, dan biaya pembangunan dari sumber media terbuka."
        actions={
          <Link
            href="/admin/social-topics"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-charcoal-700/50 px-4 py-2 text-xs font-semibold text-charcoal-200 transition-all hover:border-desert-400/40 hover:text-desert-300"
          >
            <ArrowLeft size={14} />
            Kembali ke Riset Topik
          </Link>
        }
      />

      <Panel
        title="Cari Topik Konstruksi"
        description="Kata kunci otomatis diekspansi ke variasi tematik. Setiap sumber menampilkan status sendiri bila bermasalah."
      >
        <ResearchSearchForm sources={sources} />
      </Panel>

      <Panel
        title="Sumber Terkonfigurasi"
        description="Tambahkan channel Telegram, channel YouTube, feed RSS, atau tag Mastodon. Tombol 'Uji' menjalankan pengecekan nyata dan menyimpan statusnya."
      >
        <ResearchSourceManager initialSources={sources} />
      </Panel>
    </div>
  );
}
