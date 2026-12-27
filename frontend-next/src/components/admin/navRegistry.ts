import {
  LayoutDashboard,
  FileText,
  ShoppingBag,
  Tags,
  Users,
  ShieldCheck,
  Shield,
  MessageSquare,
  Megaphone,
  Send,
  ScrollText,
  Share2,
  Calculator,
  Layers,
  Coins,
  LayoutList,
  Palette,
  FileSignature,
  Search,
  Image as ImageIcon,
  Rss,
  HardHat,
  ClipboardCheck,
  Briefcase,
  Camera,
  Star,
  Wrench,
  Lightbulb,
  FileBadge,
  Smartphone,
  Bell,
  MessagesSquare,
  Radar,
  HandCoins,
  Banknote,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Cocok persis — dipakai untuk "/" agar tak ikut aktif saat path diawali. */
  end?: boolean;
  /** Hanya untuk peran ADMIN. */
  adminOnly?: boolean;
  /** Kata bantu pencarian: istilah lain yang mungkin diketik admin. */
  keywords?: string;
}

export interface NavGroup {
  /** Kosong untuk item tanpa judul grup (mis. Dashboard). */
  label?: string;
  items: NavItem[];
}

/**
 * Menu dikelompokkan menurut pekerjaan, bukan urutan pembuatan modul.
 *
 * Ini SATU-SATUNYA sumber definisi navigasi admin. `AdminShell` (sidebar
 * desktop + drawer mobile) dan `CommandPalette` keduanya membaca dari sini,
 * supaya tidak ada lagi daftar menu yang parsesan di dua tempat.
 */
export const navGroups: NavGroup[] = [
  {
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        icon: LayoutDashboard,
        end: true,
        keywords: "beranda ringkasan utama",
      },
    ],
  },
  {
    label: "Proyek",
    items: [
      {
        href: "/admin/rab",
        label: "Proyek & RAB",
        icon: Calculator,
        keywords: "rab anggaran biaya takeoff proyek",
      },
      // Dokumen proyek melekat pada satu proyek, jadi pintu masuknya lewat
      // proyeknya. Yang perlu tautan tersendiri hanyalah pengajuan: atasan
      // memeriksanya lintas proyek, bukan satu per satu.
      {
        href: "/admin/submissions",
        label: "Pengajuan",
        icon: Send,
        keywords: "submission pengajuan izin persetujuan",
      },
      {
        href: "/admin/cash-advances",
        label: "Cash Advance (DBM)",
        icon: Banknote,
        keywords: "cash advance dbm uang muka muka advance termin",
      },
      {
        // Koreksi uang muka punya kotak masuknya sendiri karena atasan
        // memeriksa proposalnya lintas proyek, terpisah dari DBM biasa.
        href: "/admin/cash-advances/adjustments",
        label: "Penyesuaian DBM",
        icon: Banknote,
        keywords: "penyesuaian koreksi advance dbm uang muka",
      },
      {
        href: "/admin/quotations",
        label: "Surat Penawaran",
        icon: FileSignature,
        keywords: "penawaran quotation sq offer",
      },
    ],
  },
  {
    label: "SANTRA",
    items: [
      {
        href: "/admin/workforce",
        label: "Workforce Dashboard",
        icon: HardHat,
        keywords: "santra tenaga kerja dashboard",
      },
      {
        href: "/admin/workforce/workers",
        label: "Database Worker",
        icon: Users,
        keywords: "pekerja karyawan tukang database worker",
      },
      {
        href: "/admin/workforce/assessments",
        label: "Assessment",
        icon: ClipboardCheck,
        keywords: "asesmen penilaian kompetensi assessment",
      },
      {
        href: "/admin/workforce/assignments",
        label: "Penugasan",
        icon: Briefcase,
        keywords: "assignment tugas kerja penugasan",
      },
      {
        href: "/admin/workforce/executions",
        label: "Execution",
        icon: Camera,
        keywords: "pelaksanaan lapangan dokumentasi execution",
      },
      {
        href: "/admin/workforce/qc",
        label: "Quality Control",
        icon: ShieldCheck,
        keywords: "qc mutu kontrol kualitas quality control",
      },
      {
        href: "/admin/workforce/method-statements",
        label: "Method Statements",
        icon: FileBadge,
        keywords: "metode kerja sop method statement",
      },
      {
        href: "/admin/workforce/qc-templates",
        label: "QC Templates",
        icon: ClipboardCheck,
        keywords: "templat mutu checklist template qc",
      },
      {
        href: "/admin/workforce/lesson-learned",
        label: "Lesson Learned",
        icon: Lightbulb,
        keywords: "pembelajaran lesson-learned refleksi",
      },
      {
        href: "/admin/workforce/kpi",
        label: "KPI Performance",
        icon: Star,
        keywords: "kpi indikator kinerja performance",
      },
      {
        href: "/admin/workforce/tools",
        label: "Tools & Inventory",
        icon: Wrench,
        keywords: "alat equipment persediaan inventaris tools",
      },
      // Peminjaman alat dulunya hanya terjangkau lewat tautan di dalam
      // modul lain, jadi tak ketemu dari sidebar maupun command palette.
      {
        href: "/admin/workforce/loans",
        label: "Peminjaman Alat",
        icon: HandCoins,
        keywords: "peminjaman loans alat pinjam barang kembali",
      },
    ],
  },
  {
    label: "Pelaporan",
    items: [
      {
        href: "/admin/daily-reports",
        label: "Laporan Harian",
        icon: ScrollText,
        keywords: "daily report harian laporan laporan-harian",
      },
      {
        href: "/admin/audit-log",
        label: "Audit Log",
        icon: ScrollText,
        adminOnly: true,
        keywords: "audit jejak riwayat log aktivitas",
      },
    ],
  },
  {
    label: "Sistem",
    items: [
      {
        href: "/admin/users",
        label: "Pengguna",
        icon: Users,
        adminOnly: true,
        keywords: "user akun login pengguna",
      },
      {
        href: "/admin/roles",
        label: "Jabatan & Penanda Tangan",
        icon: Shield,
        adminOnly: true,
        keywords: "role jabatan ttd stempel tanda tangan",
      },
      {
        href: "/admin/security",
        label: "Keamanan",
        icon: ShieldCheck,
        keywords: "security password keamanan login",
      },
      // Satu pintu untuk semua kanal, akun sosial, radar, dan kredensial.
      {
        href: "/admin/devices",
        label: "Konektivitas",
        icon: Smartphone,
        keywords: "konektivitas koneksi device qr qrcode whatsapp media sosial radar scraping registry kredensial api key",
      },
    ],
  },
  {
    label: "Estimasi Biaya",
    items: [
      {
        href: "/admin/ahsp",
        label: "AHSP",
        icon: Layers,
        keywords: "ahsp analyses harga satuan pekerjaan Analisa",
      },
      {
        href: "/admin/price-items",
        label: "Harga Satuan",
        icon: Coins,
        keywords: "price item harga satuan material master harga",
      },
      {
        href: "/admin/referensi-harga",
        label: "Referensi Harga",
        icon: Coins,
        keywords: "referensi harga scraping daerah wilayah sumber harga",
      },
    ],
  },
  {
    label: "Situs & Konten",
    items: [
      {
        href: "/admin/site-content",
        label: "Konten Situs",
        icon: LayoutList,
        keywords: "site content landing homepage situs",
      },
      {
        href: "/admin/site-content/appearance",
        label: "Tampilan & Latar",
        icon: Palette,
        keywords: "tampilan latar background warna pattern navigasi menu tema",
      },
      {
        href: "/admin/contents",
        label: "Artikel & Halaman",
        icon: FileText,
        keywords: "artikel journal halaman post blog konten",
      },
      {
        href: "/admin/scraper",
        label: "Article Scraper",
        icon: Rss,
        keywords: "scrape artikel ambil konten scraping",
      },
      {
        href: "/admin/media",
        label: "Pustaka Media",
        icon: ImageIcon,
        keywords: "media galeri gambar unggah pustaka",
      },
      {
        href: "/admin/seo",
        label: "SEO",
        icon: Search,
        keywords: "seo meta sitemap robots optimasi",
      },
      {
        href: "/admin/products",
        label: "Layanan",
        icon: ShoppingBag,
        keywords: "produk layanan jasa produk",
      },
      {
        href: "/admin/categories",
        label: "Kategori",
        icon: Tags,
        keywords: "kategori produk kategori",
      },
    ],
  },
  {
    label: "Marketing",
    items: [
      {
        href: "/admin/marketing",
        label: "Marketing Dashboard",
        icon: Megaphone,
        keywords: "marketing ringkasan overview",
      },
      {
        href: "/admin/marketing/chat",
        label: "Percakapan WhatsApp",
        icon: MessagesSquare,
        keywords: "chat percakapan whatsapp realtime balasan",
      },
      {
        href: "/admin/marketing/campaigns",
        label: "Campaigns",
        icon: Send,
        keywords: "kampanye campaign marketing kampanye",
      },
      {
        href: "/admin/marketing/contacts",
        label: "Contacts",
        icon: Users,
        keywords: "kontak contact lead kontak",
      },
      {
        href: "/admin/marketing/templates",
        label: "Templates",
        icon: FileText,
        keywords: "template marketing templat pesan",
      },
      {
        href: "/admin/marketing/offers",
        label: "Offers",
        icon: Star,
        keywords: "penawaran promo diskon offer",
      },
      {
        href: "/admin/marketing/analytics",
        label: "Analytics",
        icon: Star,
        keywords: "analitik statistik data analytics",
      },
    ],
  },
  {
    label: "Prospek",
    items: [
      {
        href: "/admin/inquiries",
        label: "Pesan Masuk",
        icon: MessageSquare,
        keywords: "pesan masuk inquiry kontak pertanyaan",
      },
      {
        href: "/admin/broadcasts",
        label: "Broadcast",
        icon: Megaphone,
        keywords: "broadcast whatsapp blast kampanye blast",
      },
      {
        href: "/admin/social-media",
        label: "Publikasi Sosial",
        icon: Share2,
        keywords: "instagram threads facebook medsos media sosial publish publikasi sosial konten post",
      },
      {
        href: "/admin/growth-engine",
        label: "Growth Engine",
        icon: Radar,
        keywords: "growth engine radar lead prospecting target",
      },
      {
        href: "/admin/social-topics",
        label: "Riset Topik",
        icon: Rss,
        keywords: "topik riset berita hashtag topik",
      },
      {
        href: "/admin/conversations",
        label: "Percakapan Klien",
        icon: MessagesSquare,
        keywords: "chat percakapan klien client portal",
      },
      {
        href: "/admin/admin-notifications",
        label: "Notifikasi Admin",
        icon: Bell,
        keywords: "notifikasi pengingat alert admin",
      },
    ],
  },
];

/** Mencari item menu berdasarkan href persis. */
export function findNavHref(href: string): NavItem | undefined {
  for (const group of navGroups) {
    const found = group.items.find((item) => item.href === href);
    if (found) return found;
  }
  return undefined;
}

/**
 * Mencari item menu berdasarkan query admin.
 *
 * Pencarian bersifat longgar: cocok pada label, keywords, dan href.
 * Query kosong mengembalikan seluruh item (dipakai drawer yang menampilkan
 * semua menu sebelum diketik).
 */
export function searchNav(query: string): NavItem[] {
  const all = navGroups.flatMap((group) => group.items);
  const needle = query.trim().toLowerCase();
  if (!needle) return all;
  return all.filter((item) => {
    const haystack = [item.label, item.href, item.keywords ?? ""].join(" ").toLowerCase();
    return haystack.includes(needle);
  });
}
