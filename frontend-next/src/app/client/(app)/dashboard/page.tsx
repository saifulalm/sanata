"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  getMe,
  getProjects,
  getRecentDocuments,
  getDashboardStats,
  formatCurrency,
  formatDate,
  getStatusBadge,
  type ProjectAccess,
  type Client,
  type RecentDocument,
} from "@/lib/clientPortal";
import {
  Building2,
  MapPin,
  Calendar,
  TrendingUp,
  ChevronRight,
  FileText,
  CheckCircle2,
  Clock,
  RefreshCw,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  Users,
  DollarSign,
  Target,
  Zap,
  Activity,
  Briefcase,
  FolderOpen,
  Download,
  Eye,
  ArrowUp,
  ArrowDown,
  BarChart3,
  PieChart,
  Image,
  Plus,
  Loader2,
  AlertCircle,
} from "lucide-react";
import clsx from "clsx";
import {
  ClientStatsCard,
  CompletionChart,
  ProgressChart,
} from "@/app/client/components";

// ============================================================================
// Types
// ============================================================================

interface DashboardStats {
  totalProjects: number;
  activeProjects: number;
  completedProjects: number;
  totalBudget: number;
  totalProgress: number;
  avgProgress: number;
}

interface TrendData {
  value: number;
  direction: "up" | "down" | "neutral";
  percentage: number;
}

// ============================================================================
// Utility Functions
// ============================================================================

function getDaysRemaining(endDate?: string): number | null {
  if (!endDate) return null;
  const end = new Date(endDate);
  const now = new Date();
  const diff = Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

function getProgressBg(percent: number): string {
  if (percent >= 90) return "bg-gradient-to-r from-emerald-500 to-green-500";
  if (percent >= 50) return "bg-gradient-to-r from-blue-500 to-indigo-500";
  if (percent >= 25) return "bg-gradient-to-r from-amber-500 to-orange-500";
  return "bg-gradient-to-r from-slate-400 to-slate-500";
}

// ============================================================================
// Logo Component
// ============================================================================

function ClientLogo({ className = "w-10 h-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="SANATA logo">
      <circle cx="16" cy="20" r="8" fill="#C9AD82" opacity="0.3" />
      <circle cx="16" cy="20" r="8" fill="none" stroke="#C9AD82" strokeWidth="2" />
      <circle cx="26" cy="16" r="6" fill="#C9AD82" opacity="0.3" />
      <circle cx="26" cy="16" r="6" fill="none" stroke="#C9AD82" strokeWidth="1.5" />
      <circle cx="22" cy="26" r="5" fill="#C9AD82" opacity="0.3" />
      <circle cx="22" cy="26" r="5" fill="none" stroke="#C9AD82" strokeWidth="1.5" />
      <line x1="16" y1="20" x2="26" y2="16" stroke="#C9AD82" strokeWidth="1" opacity="0.5" />
      <line x1="16" y1="20" x2="22" y2="26" stroke="#C9AD82" strokeWidth="1" opacity="0.5" />
      <line x1="26" y1="16" x2="22" y2="26" stroke="#C9AD82" strokeWidth="1" opacity="0.5" />
    </svg>
  );
}

// ============================================================================
// Activity Item Component
// ============================================================================

interface ActivityItemProps {
  icon: typeof Activity;
  title: string;
  description: string;
  time: string;
  color: string;
}

function ActivityItem({ icon: Icon, title, description, time, color }: ActivityItemProps) {
  return (
    <div className="flex gap-4">
      <div className={clsx("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", color)}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-charcoal-100">{title}</p>
        <p className="text-sm text-charcoal-400 mt-0.5">{description}</p>
        <p className="text-xs text-charcoal-500 mt-1">{time}</p>
      </div>
    </div>
  );
}

// ============================================================================
// Project Card Component
// ============================================================================

interface ProjectCardProps {
  access: ProjectAccess;
  index: number;
}

function ProjectCard({ access, index }: ProjectCardProps) {
  const { project } = access;
  const badge = getStatusBadge(project.status);
  const progressColor = getProgressBg(project.progress);
  const daysLeft = getDaysRemaining(project.scheduleEnd);

  return (
    <Link
      href={`/client/project/${project.id}`}
      className="group block rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-5 transition-all duration-300 hover:shadow-xl hover:shadow-charcoal-900/50 hover:border-desert-400/30 hover:-translate-y-1"
      style={{ animationDelay: `${index * 100}ms` }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="text-xs font-bold text-desert-400 bg-desert-400/10 px-2.5 py-1 rounded-lg">
              {project.number}
            </span>
            <span className={clsx("text-xs font-medium px-2.5 py-1 rounded-lg", badge.bg, badge.text)}>
              {badge.label}
            </span>
          </div>
          <h3 className="font-semibold text-charcoal-100 group-hover:text-desert-400 transition-colors truncate">
            {project.title}
          </h3>
          {project.location && (
            <div className="flex items-center gap-1.5 mt-2 text-sm text-charcoal-400">
              <MapPin className="w-3.5 h-3.5" />
              <span className="truncate">{project.location}</span>
            </div>
          )}
        </div>
        <div className="p-2 rounded-xl bg-charcoal-700/50 group-hover:bg-desert-400/10 transition-colors">
          <ChevronRight className="w-5 h-5 text-charcoal-500 group-hover:text-desert-400 transition-colors" />
        </div>
      </div>

      {/* Progress */}
      <div className="mb-4">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-charcoal-400">Progress</span>
          <span className="font-bold text-charcoal-100">{project.progress}%</span>
        </div>
        <div className="h-2.5 bg-charcoal-700 rounded-full overflow-hidden">
          <div
            className={clsx("h-full rounded-full transition-all duration-500", progressColor)}
            style={{ width: `${project.progress}%` }}
          />
        </div>
      </div>

      {/* Meta */}
      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-4">
          {daysLeft !== null && (
            <div className={clsx(
              "flex items-center gap-1.5",
              daysLeft <= 7 ? "text-amber-400" : "text-charcoal-400"
            )}>
              <Clock className="w-3.5 h-3.5" />
              <span>{daysLeft === 0 ? "Hari ini" : `${daysLeft} hari`}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-charcoal-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{project.completedItems}/{project.totalItems}</span>
          </div>
        </div>
        <span className="font-semibold text-desert-300">
          {formatCurrency(project.total, true)}
        </span>
      </div>
    </Link>
  );
}

// ============================================================================
// Recent Documents Preview Component
// ============================================================================

function RecentDocumentsPreview({ documents }: { documents: RecentDocument[] }) {
  const getDocIcon = (type: string) => {
    switch (type) {
      case "drawing": return FileText;
      case "report": return BarChart3;
      case "contract": return FolderOpen;
      case "photo": return Image;
      default: return FileText;
    }
  };

  const getDocColor = (type: string) => {
    switch (type) {
      case "drawing": return "bg-desert-400/20 text-desert-400";
      case "report": return "bg-amber-400/20 text-amber-400";
      case "contract": return "bg-purple-400/20 text-purple-400";
      case "photo": return "bg-pink-400/20 text-pink-400";
      default: return "bg-charcoal-600/50 text-charcoal-400";
    }
  };

  return (
    <div className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-6 transition-all hover:shadow-lg">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-desert-400 to-desert-500 flex items-center justify-center shadow-lg">
            <FolderOpen className="w-6 h-6 text-charcoal-900" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-charcoal-100">Dokumen Terbaru</h3>
            <p className="text-sm text-charcoal-400">Dokumen dari semua proyek</p>
          </div>
        </div>
        <Link href="/client/documents" className="text-sm font-medium text-desert-400 hover:underline flex items-center gap-1">
          Lihat Semua <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      {documents.length === 0 ? (
        <div className="text-center py-12 text-charcoal-500">
          <FolderOpen className="w-12 h-12 mx-auto mb-3 text-charcoal-600" />
          <p>Belum ada dokumen</p>
        </div>
      ) : (
        <div className="space-y-3">
          {documents.slice(0, 5).map((doc) => {
            const Icon = getDocIcon(doc.type);
            return (
              <div
                key={doc.id}
                className="flex items-center gap-4 p-3 rounded-xl hover:bg-charcoal-700/50 transition-colors group"
              >
                <Link
                  href={`/client/project/${doc.projectId}`}
                  className="flex items-center gap-4 flex-1 min-w-0"
                >
                  <div className={clsx("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", getDocColor(doc.type))}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-charcoal-100 truncate">{doc.name}</p>
                    <p className="text-xs text-charcoal-500">{doc.projectName} • {formatDate(doc.uploadDate, "short")}</p>
                  </div>
                </Link>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <a href={doc.url} download className="p-2 rounded-lg text-charcoal-500 hover:text-emerald-400 hover:bg-emerald-400/10 transition-colors">
                    <Download className="w-4 h-4" />
                  </a>
                  <a href={doc.url} target="_blank" rel="noopener noreferrer" className="p-2 rounded-lg text-charcoal-500 hover:text-desert-400 hover:bg-desert-400/10 transition-colors">
                    <Eye className="w-4 h-4" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Main Dashboard Component
// ============================================================================

export default function ClientDashboard() {
  const [projects, setProjects] = useState<ProjectAccess[]>([]);
  const [recentDocs, setRecentDocs] = useState<RecentDocument[]>([]);
  const [user, setUser] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboardStats, setDashboardStats] = useState<any>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [userData, projectData, docsData, statsData] = await Promise.all([
        getMe().catch(() => null),
        getProjects().catch(() => []),
        getRecentDocuments(5).catch(() => ({ documents: [], isEmpty: true, message: "Tidak dapat memuat dokumen" })),
        getDashboardStats().catch(() => null),
      ]);
      setUser(userData);
      setProjects(projectData);
      // Extract documents array from RecentDocumentsResult
      setRecentDocs(docsData.documents);
      setDashboardStats(statsData);
    } catch {
      setError("Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Calculate stats
  const stats = useMemo<DashboardStats>(() => {
    const total = projects.length;
    const completed = projects.filter(p => p.project.progress >= 100 || p.project.status === "COMPLETED").length;
    const active = projects.filter(p => p.project.status !== "COMPLETED" && p.project.progress < 100).length;
    const totalProgress = projects.reduce((sum, p) => sum + p.project.progress, 0);
    const avgProgress = total > 0 ? Math.round(totalProgress / total) : 0;
    return {
      totalProjects: total,
      activeProjects: active,
      completedProjects: completed,
      totalBudget: projects.reduce((sum, p) => sum + p.project.total, 0),
      totalProgress,
      avgProgress,
    };
  }, [projects]);

  // Mock activities
  const activities = [
    { icon: Target, title: "Progress Update", description: "Proyek Rukan会所 mencapai 75%", time: "2 jam lalu", color: "bg-emerald-100 text-emerald-600" },
    { icon: FileText, title: "Dokumen Baru", description: "Laporan mingguan berhasil diupload", time: "5 jam lalu", color: "bg-blue-100 text-blue-600" },
    { icon: CheckCircle2, title: "QC Passed", description: "Pekerjaan struktur lantai 2 lulus QC", time: "1 hari lalu", color: "bg-purple-100 text-purple-600" },
    { icon: Users, title: "Tim Baru", description: "2 anggota tim ditambahkan ke proyek", time: "2 hari lalu", color: "bg-amber-100 text-amber-600" },
  ];

  // Mock trends
  const mockTrends: Record<string, TrendData> = {
    projects: { value: 12, direction: "up", percentage: 12 },
    active: { value: 8, direction: "up", percentage: 8 },
    completed: { value: 4, direction: "up", percentage: 20 },
    budget: { value: 5, direction: "up", percentage: 5 },
  };

  // Get greeting
  const getGreeting = useCallback(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Selamat Pagi";
    if (hour < 15) return "Selamat Siang";
    if (hour < 18) return "Selamat Sore";
    return "Selamat Malam";
  }, []);

  if (loading) {
    return (
      <div className="space-y-8">
        {/* Header Skeleton */}
        <div className="animate-pulse">
          <div className="h-10 w-64 bg-charcoal-700 rounded-xl mb-3" />
          <div className="h-5 w-96 bg-charcoal-800 rounded-lg" />
        </div>

        {/* Stats Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-36 bg-charcoal-800/50 rounded-2xl animate-pulse" />
          ))}
        </div>

        {/* Projects Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2].map(i => (
            <div key={i} className="h-48 bg-charcoal-800/50 rounded-2xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-20 h-20 rounded-2xl bg-red-500/10 flex items-center justify-center mb-6">
          <AlertCircle className="w-10 h-10 text-red-400" />
        </div>
        <h3 className="text-xl font-semibold text-charcoal-100 mb-2">Terjadi Kesalahan</h3>
        <p className="text-charcoal-400 mb-6">{error}</p>
        <button
          onClick={loadData}
          className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-desert-400 to-desert-500 text-charcoal-900 font-medium rounded-xl hover:shadow-lg hover:shadow-desert-400/25 transition-all"
        >
          <RefreshCw className="w-4 h-4" />
          Coba Lagi
        </button>
      </div>
    );
  }

  // Use dashboard stats from API or fallback to calculated stats
  const completionData = dashboardStats?.completionData || {
    completed: stats.completedProjects,
    inProgress: stats.activeProjects,
    notStarted: stats.totalProjects > 0 ? Math.max(0, stats.totalProjects - stats.completedProjects - stats.activeProjects) : 0,
  };

  const monthlyProgress = dashboardStats?.monthlyProgress || [
    { month: "Jan", planned: 20, actual: 18 },
    { month: "Feb", planned: 35, actual: 32 },
    { month: "Mar", planned: 50, actual: 48 },
    { month: "Apr", planned: 65, actual: 58 },
    { month: "Mei", planned: 80, actual: 72 },
    { month: "Jun", planned: 95, actual: 85 },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-charcoal-800 via-charcoal-900 to-charcoal-950 p-8 text-white border border-desert-400/20">
        {/* Background Pattern */}
        <div className="absolute inset-0 opacity-5">
          <div className="absolute top-0 right-0 w-96 h-96 bg-desert-400 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-desert-500 rounded-full translate-y-1/2 -translate-x-1/2 blur-2xl" />
        </div>

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Building2 className="w-5 h-5 text-desert-400" />
              <span className="text-desert-400 text-sm font-medium">Dashboard</span>
            </div>
            <h1 className="text-3xl font-bold mb-2 text-charcoal-50">{getGreeting()}, {user?.name?.split(" ")[0] || "Klien"}! 👋</h1>
            <p className="text-charcoal-300 max-w-lg">
              Pantau progress proyek konstruksi Anda secara real-time. Lihat detail, unduh dokumen, dan berkomunikasi dengan tim proyek.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/client/projects"
              className="flex items-center gap-2 px-5 py-3 bg-desert-400/10 hover:bg-desert-400/20 backdrop-blur-sm rounded-xl transition-colors font-medium text-desert-300 border border-desert-400/20"
            >
              <Briefcase className="w-5 h-5" />
              Lihat Semua Proyek
            </Link>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <ClientStatsCard
          label="Total Proyek"
          value={stats.totalProjects}
          description="proyek aktif"
          icon={Building2}
          trend="up"
          trendValue={`+${mockTrends.projects.percentage}%`}
          iconBg="bg-desert-400/20"
          iconColor="text-desert-400"
        />
        <ClientStatsCard
          label="Sedang Berjalan"
          value={stats.activeProjects}
          description="proyek dalam progress"
          icon={Activity}
          trend="up"
          trendValue={`+${mockTrends.active.percentage}%`}
          iconBg="bg-amber-400/20"
          iconColor="text-amber-400"
        />
        <ClientStatsCard
          label="Telah Selesai"
          value={stats.completedProjects}
          description="proyek completed"
          icon={CheckCircle2}
          trend="up"
          trendValue={`+${mockTrends.completed.percentage}%`}
          iconBg="bg-emerald-400/20"
          iconColor="text-emerald-400"
        />
        <ClientStatsCard
          label="Rata-rata Progress"
          value={`${stats.avgProgress}%`}
          description="progress keseluruhan"
          icon={TrendingUp}
          showTrend={false}
          iconBg="bg-purple-400/20"
          iconColor="text-purple-400"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Completion Chart */}
        <div className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-6 transition-all hover:shadow-lg">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-green-500 flex items-center justify-center shadow-lg">
              <PieChart className="w-6 h-6 text-charcoal-900" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-charcoal-100">Tingkat Penyelesaian</h3>
              <p className="text-sm text-charcoal-400">Ringkasan semua proyek</p>
            </div>
          </div>
          <CompletionChart
            completed={completionData.completed}
            inProgress={completionData.inProgress}
            notStarted={completionData.notStarted}
          />
        </div>

        {/* Progress Chart */}
        <div className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-6 transition-all hover:shadow-lg">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-desert-400 to-desert-500 flex items-center justify-center shadow-lg">
              <TrendingUp className="w-6 h-6 text-charcoal-900" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-charcoal-100">Progress Bulanan</h3>
              <p className="text-sm text-charcoal-400">Rencana vs Aktual</p>
            </div>
          </div>
          <ProgressChart data={monthlyProgress} />
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Projects List */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-charcoal-100">Proyek Terbaru</h2>
            <Link
              href="/client/projects"
              className="flex items-center gap-1.5 text-sm font-medium text-desert-400 hover:underline"
            >
              Lihat Semua
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 rounded-2xl bg-charcoal-800/50 border border-desert-400/15">
              <div className="w-20 h-20 rounded-2xl bg-charcoal-700 flex items-center justify-center mb-4">
                <Building2 className="w-10 h-10 text-charcoal-500" />
              </div>
              <h3 className="text-lg font-semibold text-charcoal-200 mb-2">Belum Ada Proyek</h3>
              <p className="text-charcoal-400 text-center max-w-md">
                Proyek Anda akan muncul di sini setelah admin memberikan akses.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {projects.slice(0, 4).map((access, index) => (
                <ProjectCard key={access.accessId} access={access} index={index} />
              ))}
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <div className="space-y-6">
          {/* Activity Feed */}
          <div className="rounded-2xl bg-charcoal-800/90 backdrop-blur-sm border border-desert-400/15 p-5">
            <h2 className="text-lg font-bold text-charcoal-100 mb-4">Aktivitas Terbaru</h2>
            <div className="space-y-6">
              {activities.map((activity, index) => (
                <ActivityItem key={index} {...activity} />
              ))}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="rounded-2xl bg-gradient-to-br from-charcoal-800 to-charcoal-900 p-5 text-white border border-desert-400/20">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-desert-400/20 flex items-center justify-center">
                <Zap className="w-5 h-5 text-desert-400" />
              </div>
              <div>
                <h3 className="font-semibold text-charcoal-100">Aksi Cepat</h3>
                <p className="text-sm text-charcoal-400">Akses fitur penting</p>
              </div>
            </div>
            <div className="space-y-2">
              <Link
                href="/client/notifications"
                className="flex items-center gap-3 px-4 py-3 rounded-xl bg-desert-400/10 hover:bg-desert-400/20 transition-colors text-sm font-medium text-charcoal-200"
              >
                <Target className="w-4 h-4 text-desert-400" />
                Lihat Notifikasi
              </Link>
              <Link
                href="/client/settings"
                className="flex items-center gap-3 px-4 py-3 rounded-xl bg-desert-400/10 hover:bg-desert-400/20 transition-colors text-sm font-medium text-charcoal-200"
              >
                <Users className="w-4 h-4 text-desert-400" />
                Pengaturan Akun
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Documents Preview */}
      <div className="lg:hidden">
        <RecentDocumentsPreview documents={recentDocs} />
      </div>
    </div>
  );
}
