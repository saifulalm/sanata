/**
 * Client Portal API Client
 * Clean API client with error handling
 */

const API_BASE = "/api";

// Types
export interface Client {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  companyName?: string | null;
  avatarUrl?: string | null;
  preferredLanguage?: string | null;
  notifyProgress: boolean;
  notifyDocuments: boolean;
  notifyMessages: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface ProjectAccess {
  accessId: string;
  accessLevel: string;
  grantedAt: string;
  expiresAt?: string | null;
  project: {
    id: string;
    number: string;
    title: string;
    clientName?: string;
    location?: string;
    status: string;
    scheduleStart?: string;
    scheduleEnd?: string;
    total: number;
    progress: number;
    totalItems: number;
    completedItems: number;
    billingCount: number;
    thumbnail?: string;
    tags?: string[];
  };
}

export interface Project {
  access: {
    canViewProgress: boolean;
    canViewDailyReports: boolean;
    canViewPhotos: boolean;
    canViewQC: boolean;
    canViewDocuments: boolean;
    canViewFinancials: boolean;
  };
  project: {
    id: string;
    number: string;
    title: string;
    clientName?: string;
    location?: string;
    status: string;
    scheduleStart?: string;
    scheduleEnd?: string;
    subtotal: number;
    discountAmount: number;
    taxAmount: number;
    total: number;
    taxPct: number;
  };
  sections: Section[];
  baseline?: { capturedAt: string; name: string } | null;
  billings?: Billing[];
}

export interface Section { id: string; name: string; items: Item[]; }
export interface Item { id: string; description: string; unit: string; volume: number; unitPrice: number; amount: number; startOffsetDays: number; durationDays: number; }
export interface Billing { id: string; number: string; status: string; periodEnd: string; currentValue: number; cumulativeValue: number; taxAmount: number; netAmount: number; }

export interface Progress {
  project: { id: string; number: string; title: string; scheduleStart?: string; status: string; totalAmount: number; };
  plannedCurve: { date: string; planned: number }[];
  actualCurve: { date: string; actual: number }[];
  currentProgress: number;
}

// Struktur data laporan harian sesuai payload backend `saveDailyReportAction`.
// Diformat rigid agar tidak ada `any` yang bocor ke komponen pemakai.
export interface WeatherLogEntry {
  hour: string;
  weather: string;
}

export interface WorkActivityEntry {
  building: string;
  activities: string[];
}

export interface DailyReport {
  id: string; date: string; weatherMorning?: string; weatherAfternoon?: string;
  weatherLog?: WeatherLogEntry[] | null;
  workforce?: Record<string, number> | null;
  equipment?: string; materials?: string; activities?: string;
  workActivities?: WorkActivityEntry[] | null;
  obstacles?: string; notes?: string; photos: Photo[];
}

export interface Photo { id: string; url: string; caption?: string; location?: string; takenAt?: string; }

export interface QCRecord {
  id: string; qcCode: string; checkDate: string; wbsStage?: string; itemDesc?: string; criteria?: string; measurement?: string;
  result: "PASS" | "FAIL" | "REWORK"; defectDesc?: string; isRework: boolean; holdPoint: boolean; isReleased: boolean;
  weather?: string; temperature?: number; latitude?: number; longitude?: number; notes?: string; photos: Photo[];
  photosCount: number; createdAt: string; worker?: { id: string; name: string };
}

export interface QCSummary {
  total: number;
  passed: number;
  failed: number;
  rework: number;
}

export interface Notification { id: string; type: string; title: string; message: string; link?: string; isRead: boolean; readAt?: string; createdAt: string; rabId?: string; }

export interface ApiError { ok: false; status: number; message: string; errors?: Record<string, string[]>; }
export interface ApiSuccess<T> { success: true; data: T; }

// ============================================================================
// EMPTY STATE TYPES - Untuk fallback ketika tidak ada data real dari backend
// Jika API gagal atau tidak ada data, tampilkan empty state dengan pesan informatif
// ============================================================================

export interface EmptyProjectStat {
  id: string;
  title: string;
  number: string;
  status: string;
  progress: number;
  totalBudget: number;
  completedBillings: number;
  totalBillings: number;
}

export interface EmptyMonthlyProgress {
  month: string;
  planned: number;
  actual: number;
}

// Union type untuk recent documents - bisa real data atau empty state
export type RecentDocumentsResult = 
  | { documents: RecentDocument[]; isEmpty: false; message?: undefined }
  | { documents: RecentDocument[]; isEmpty: true; message: string };

// Union type untuk team data
export type TeamResult = 
  | { projectManager: TeamMember | null; members: TeamMember[]; isEmpty: false; message?: undefined }
  | { projectManager: null; members: TeamMember[]; isEmpty: true; message: string };

// Union type untuk milestones
export type MilestonesResult =
  | { milestones: Milestone[]; isEmpty: false; message?: undefined }
  | { milestones: Milestone[]; isEmpty: true; message: string };

// S-Curve result dengan currentProgress
export interface SCurveResultData {
  data: SCurveDataPoint[];
  currentProgress?: number;
  isEmpty?: boolean;
  message?: string;
}

// Union type untuk S-curve
export type SCurveResult =
  | { data: SCurveDataPoint[]; isEmpty: false; currentProgress?: number; message?: string }
  | { data: SCurveDataPoint[]; isEmpty: true; message: string; currentProgress?: number };

// Union type untuk photos
export type PhotosResult =
  | { photos: Photo[]; isEmpty: false; message?: undefined }
  | { photos: Photo[]; isEmpty: true; message: string };

// Dashboard stats dengan indicator empty state
export interface DashboardStatsResult {
  stats: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    avgProgress: number;
    totalBudget: number;
  };
  trends: Record<string, { direction: string; percentage: number }>;
  projectStats: EmptyProjectStat[];
  completionData: { completed: number; inProgress: number; notStarted: number };
  monthlyProgress: EmptyMonthlyProgress[];
  isEmpty: boolean;
  message?: string;
}

// Token helpers
interface TokenData {
  token: string;
  expiresAt: number; // Unix timestamp
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("client_access");
}

export function getAccessTokenData(): TokenData | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("client_access");
  const expiresAt = localStorage.getItem("client_access_expires");
  if (!token) return null;
  return { token, expiresAt: expiresAt ? parseInt(expiresAt) : 0 };
}

export function isAuthenticated(): boolean {
  const data = getAccessTokenData();
  if (!data) return false;
  // Check if token is not expired (with 60s buffer)
  return data.expiresAt > Date.now() / 1000 - 60;
}

export function setAccessToken(token: string, expiresIn = 3600) {
  if (typeof window !== "undefined") {
    // Decode JWT to get expiry (simple base64 decode)
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const expiresAt = payload.exp || (Date.now() / 1000 + expiresIn);
      localStorage.setItem("client_access_expires", String(expiresAt));
    } catch {
      // Fallback: set expires to now + default
      localStorage.setItem("client_access_expires", String(Date.now() / 1000 + expiresIn));
    }
    localStorage.setItem("client_access", token);
  }
}

export function clearAccessToken() {
  if (typeof window !== "undefined") {
    localStorage.removeItem("client_access");
    localStorage.removeItem("client_access_expires");
    localStorage.removeItem("client_remember_email");
  }
}

/**
 * Refresh access token memakai refresh token httpOnly cookie.
 *
 * Diekspor supaya `SocketContext` bisa memakainya saat koneksi Socket.IO
 * ditolak karena token sudah kedaluwarsa.
 */
export async function refreshAccessToken(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/client/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data.success && data.data?.accessToken) {
      setAccessToken(data.data.accessToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Jadwalkan refresh access token secara proaktif.
 *
 * Tanpa scheduler, refresh hanya terjadi secara lazy di `authFetch()` saat
 * respons 401. Akibatnya socket yang sedang *reconnect* (network flap,
 * reload, atau saat offline/online berganti) melakukan handshake dengan
 * token yang sudah kedaluwarsa — backend menolak, dan realtime mati
 * permanen sampai halaman dimuat ulang.
 *
 * Scheduler menyegarkan token sebelum kedaluwarsa sehingga handshake
 * selalu memakai token yang valid.
 *
 * Mengembalikan fungsi untuk menghentikan jadwal.
 */
export function startAccessTokenRefreshScheduler(): () => void {
  // Interval jauh di bawah masa berlaku access token (15 menit).
  const intervalMs = 5 * 60 * 1000;
  // Refresh saat token akan kedaluwarsa dalam 5 menit ke depan.
  const thresholdSeconds = 5 * 60;

  const timer = setInterval(() => {
    const data = getAccessTokenData();
    if (!data) return;

    const secondsLeft = data.expiresAt - Date.now() / 1000;
    if (secondsLeft > thresholdSeconds) return;

    void refreshAccessToken().then((ok) => {
      if (!ok) {
        clearAccessToken();
        if (typeof window !== "undefined") {
          window.location.href = "/client/login";
        }
      }
    });
  }, intervalMs);

  return () => clearInterval(timer);
}

/**
 * Ubah error yang tertangkap (`unknown`) menjadi bentuk `ApiError` yang
 * seragam supaya pemanggil selalu punya `status` dan `message`.
 *
 * Error dari `fetchJson` sudah berbentuk objek `{ ok, status, message }`,
 * sedangkan error lain (mis. JSON parse) bisa berupa `Error` biasa.
 */
function toApiError(e: unknown): ApiError {
  if (e && typeof e === "object") {
    const candidate = e as Partial<ApiError>;
    if (typeof candidate.status === "number" && typeof candidate.message === "string") {
      return {
        ok: false,
        status: candidate.status,
        message: candidate.message,
        errors: candidate.errors,
      };
    }
  }
  return {
    ok: false,
    status: 500,
    message: e instanceof Error ? e.message : "Request failed",
  };
}

/**
 * Ambil pesan error dari `unknown` untuk ditampilkan ke pengguna.
 */
function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Request failed";
}

// Core fetch
async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...options.headers },
    credentials: "include",
  } as RequestInit);
  const data = await res.json();
  if (!res.ok) throw { ok: false, status: res.status, message: data.message || "Request failed", errors: data.errors };
  return data;
}

/**
 * Permintaan API terotorisasi untuk portal klien.
 *
 * Diekspor karena `conversationApi` memakai fungsi yang sama agar token dan
 * mekanisme refresh 401 hanya dikelola di satu tempat.
 */
export async function authFetch<T>(path: string, options: RequestInit = {}, retryOn401 = true): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    credentials: "include",
  } as RequestInit);

  // Handle 401 - try token refresh once
  if (res.status === 401 && retryOn401) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      // Retry the request with new token
      return authFetch<T>(path, options, false);
    }
    // Refresh failed - clear token and redirect to login
    clearAccessToken();
    if (typeof window !== "undefined") {
      window.location.href = "/client/login";
    }
    throw { ok: false, status: 401, message: "Sesi berakhir. Silakan login kembali." };
  }

  const data = await res.json();
  if (!res.ok) throw { ok: false, status: res.status, message: data.message || "Request failed" };
  return data;
}

// Auth
export async function login(email: string, password: string): Promise<{ success: true; client: Client } | ApiError> {
  try {
    const res = await fetchJson<{ success: boolean; data: { accessToken: string; client: Client } }>(`${API_BASE}/client/login`, {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.success && res.data) {
      setAccessToken(res.data.accessToken);
      return { success: true, client: res.data.client };
    }
    return { ok: false, status: 500, message: "Invalid response" };
  } catch (e) { return toApiError(e); }
}

export async function register(data: { email: string; password: string; name: string; phone?: string; companyName?: string; }): Promise<{ success: true; client: Client } | ApiError> {
  try {
    const res = await fetchJson<{ success: boolean; data: { accessToken: string; client: Client } }>(`${API_BASE}/client/register`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (res.success && res.data) {
      setAccessToken(res.data.accessToken);
      return { success: true, client: res.data.client };
    }
    return { ok: false, status: 500, message: "Invalid response" };
  } catch (e) { return toApiError(e); }
}

export async function logout(): Promise<void> {
  try { await fetch(`${API_BASE}/client/logout`, { method: "POST" }); } catch {}
  clearAccessToken();
}

// Password Reset
export async function requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetchJson<{ success: boolean; message: string }>(`${API_BASE}/client/password/reset/request`, {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    return res;
  } catch (e) { return { success: false, message: errorMessage(e) }; }
}

export async function confirmPasswordReset(token: string, password: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await fetchJson<{ success: boolean; message: string }>(`${API_BASE}/client/password/reset/confirm`, {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
    return res;
  } catch (e) { return { success: false, message: errorMessage(e) }; }
}

// Profile
export async function getMe(): Promise<Client | null> {
  try { const res = await authFetch<{ success: boolean; data: Client }>("/client/me"); return res.success ? res.data : null; } catch { return null; }
}

export async function updateProfile(data: Partial<Client>): Promise<Client | null> {
  try { const res = await authFetch<{ success: boolean; data: Client }>("/client/me", { method: "PATCH", body: JSON.stringify(data) }); return res.success ? res.data : null; } catch { return null; }
}

// Projects
export async function getProjects(): Promise<ProjectAccess[]> {
  try { const res = await authFetch<{ success: boolean; data: ProjectAccess[] }>("/client/projects"); return res.success ? res.data : []; } catch { return []; }
}

export async function getProject(id: string): Promise<Project | null> {
  try { const res = await authFetch<{ success: boolean; data: Project }>(`/client/projects/${id}`); return res.success ? res.data : null; } catch { return null; }
}

export async function getProgress(id: string): Promise<Progress | null> {
  try { const res = await authFetch<{ success: boolean; data: Progress }>(`/client/projects/${id}/progress`); return res.success ? res.data : null; } catch { return null; }
}

// Reports
export async function getDailyReports(id: string, options?: { limit?: number; offset?: number }): Promise<{ reports: DailyReport[]; total: number }> {
  try {
    const params = new URLSearchParams();
    if (options?.limit) params.set("limit", String(options.limit));
    if (options?.offset) params.set("offset", String(options.offset));
    const res = await authFetch<{ success: boolean; data: { reports: DailyReport[]; total: number } }>(`/client/projects/${id}/daily-reports?${params}`);
    return res.success ? res.data : { reports: [], total: 0 };
  } catch { return { reports: [], total: 0 }; }
}

// S-Curve Section Data (per-section breakdown)
export interface SCurveSection {
  sectionId: string;
  sectionName: string;
  color: string;
  totalWeight: number;
  currentProgress: number;
  plannedCurve: Array<{ date: string; cumulativePlanned: number }>;
  actualCurve: Array<{ date: string; cumulativeActual: number }>;
}

export interface SCurveSectionsPayload {
  project?: { id: string; number: string; title: string };
  sections?: SCurveSection[];
  combined?: Array<{ date: string; planned: number; actual: number }>;
}

export async function getSCurveSections(rabId: string): Promise<SCurveSectionsPayload | null> {
  try {
    const res = await authFetch<{ success: boolean; data: SCurveSectionsPayload }>(`/client/projects/${rabId}/s-curve/sections`);
    return res.success ? res.data : null;
  } catch { return null; }
}

// QC
export async function getQCRecords(id: string, options?: { limit?: number }): Promise<{ records: QCRecord[]; total: number; summary: { total: number; passed: number; failed: number; rework: number } | null }> {
  try {
    const params = new URLSearchParams();
    if (options?.limit) params.set("limit", String(options.limit));
    const res = await authFetch<{ success: boolean; data: { records: QCRecord[]; total: number; summary: QCSummary } }>(`/client/projects/${id}/qc?${params}`);
    if (res.success) return { records: res.data.records, total: res.data.total, summary: res.data.summary };
  } catch {}
  return { records: [], total: 0, summary: null };
}

// Documents
export interface ProjectLetterSummary {
  id: string;
  number: string;
  type: string;
  status: string;
  subject: string;
  letterDate: string;
  issuedAt?: string | null;
  signedAt?: string | null;
  amount?: number;
}

export interface ProjectSubmissionSummary {
  id: string;
  number: string;
  type: string;
  status: string;
  title: string;
  submittedAt: string;
  clientNote?: string | null;
}

export interface ProjectDocumentsPayload {
  letters: ProjectLetterSummary[];
  submissions: ProjectSubmissionSummary[];
}

export async function getDocuments(id: string): Promise<ProjectDocumentsPayload | null> {
  try { const res = await authFetch<{ success: boolean; data: ProjectDocumentsPayload }>(`/client/projects/${id}/documents`); return res.success ? res.data : null; } catch { return null; }
}

// Notifications
export async function getNotifications(unreadOnly = false): Promise<{ notifications: Notification[]; unreadCount: number }> {
  try { const res = await authFetch<{ success: boolean; data: { notifications: Notification[]; unreadCount: number } }>(`/client/notifications${unreadOnly ? "?unreadOnly=true" : ""}`); return res.success ? res.data : { notifications: [], unreadCount: 0 }; } catch { return { notifications: [], unreadCount: 0 }; }
}

export async function markRead(id: string): Promise<void> { try { await authFetch(`/client/notifications/${id}/read`, { method: "PATCH" }); } catch {} }
export async function markAllRead(): Promise<void> { try { await authFetch("/client/notifications/read-all", { method: "POST" }); } catch {} }

// Helpers
export function formatCurrency(amount: number, compact = false): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", notation: compact ? "compact" : "standard", maximumFractionDigits: 0 }).format(amount);
}

export function formatDate(date: string | Date, style: "long" | "short" = "long"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: style, year: "numeric" });
}

export function formatTime(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export function getProgressColor(percent: number): string {
  // Nada Desert sesuai brand guideline (Charcoal + Desert saja)
  if (percent >= 90) return "text-desert-300";
  if (percent >= 70) return "text-desert-400";
  if (percent >= 50) return "text-desert-500";
  return "text-charcoal-400";
}

export function getProgressBg(percent: number): string {
  if (percent >= 90) return "bg-desert-300";
  if (percent >= 70) return "bg-desert-400";
  if (percent >= 50) return "bg-desert-500";
  return "bg-charcoal-400";
}

export function getStatusBadge(status: string): { bg: string; text: string; label: string } {
  switch (status) {
    case "APPROVED": case "PAID": return { bg: "bg-emerald-100", text: "text-emerald-700", label: "✓ " + status };
    case "IN_PROGRESS": return { bg: "bg-blue-100", text: "text-blue-700", label: "● " + status };
    case "PENDING": case "DRAFT": return { bg: "bg-amber-100", text: "text-amber-700", label: "○ " + status };
    case "REJECTED": case "FAIL": return { bg: "bg-red-100", text: "text-red-700", label: "✗ " + status };
    default: return { bg: "bg-gray-100", text: "text-gray-700", label: status };
  }
}

export function getResultBadge(result: string): { bg: string; text: string } {
  switch (result) {
    case "PASS": return { bg: "bg-emerald-100", text: "text-emerald-700" };
    case "FAIL": return { bg: "bg-red-100", text: "text-red-700" };
    case "REWORK": return { bg: "bg-amber-100", text: "text-amber-700" };
    default: return { bg: "bg-gray-100", text: "text-gray-600" };
  }
}

// ============================================================================
// Additional Types for Enhanced Features
// ============================================================================

export interface Document {
  id: string;
  name: string;
  type: "drawing" | "contract" | "report" | "photo" | "invoice" | "other";
  category: string;
  size: string;
  uploadDate: string;
  url: string;
  thumbnailUrl?: string;
  description?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  avatar?: string;
  phone?: string;
  email?: string;
  department?: string;
  isProjectManager?: boolean;
}

export interface Milestone {
  id: string;
  name: string;
  date: string;
  progress: number;
  status: "complete" | "in_progress" | "upcoming" | "pending";
  description?: string;
  deliverable?: string;
}

export interface SCurveDataPoint {
  date: string;
  planned: number;
  actual: number;
  cumulativePlanned: number;
  cumulativeActual: number;
}

export interface Photo {
  id: string;
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  location?: string;
  takenAt?: string;
}

export interface NotificationPreference {
  type: string;
  label: string;
  emailEnabled: boolean;
  pushEnabled: boolean;
  inAppEnabled: boolean;
}

export interface RecentDocument {
  id: string;
  name: string;
  type: string;
  projectName: string;
  projectId: string;
  uploadDate: string;
  url: string;
}

export interface SecuritySettings {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

// ============================================================================
// Enhanced API Functions
// ============================================================================

// Get dashboard stats (all projects summary)
export async function getDashboardStats(): Promise<DashboardStatsResult> {
  try {
    const res = await authFetch<{
      success: boolean;
      data: {
        stats: { totalProjects: number; activeProjects: number; completedProjects: number; avgProgress: number; totalBudget: number };
        trends: Record<string, { direction: string; percentage: number }>;
        projectStats: EmptyProjectStat[];
        completionData: { completed: number; inProgress: number; notStarted: number };
        monthlyProgress: EmptyMonthlyProgress[];
      };
    }>("/client/stats");
    
    if (res.success && res.data) {
      return {
        ...res.data,
        isEmpty: res.data.stats.totalProjects === 0,
        message: res.data.stats.totalProjects === 0 ? "Belum ada proyek yang terhubung dengan akun Anda. Hubungi tim kami untuk mendapatkan akses." : undefined,
      };
    }
    
    // Jika response tidak success, return empty state
    return getEmptyDashboardStats();
  } catch {
    // Jika error (backend down / network), return empty state dengan pesan error
    return {
      ...getEmptyDashboardStats(),
      message: "Tidak dapat memuat data dashboard. Pastikan server backend berjalan.",
    };
  }
}

// Get recent documents across all projects
export async function getRecentDocuments(limit = 5): Promise<RecentDocumentsResult> {
  try {
    const res = await authFetch<{ success: boolean; data: RecentDocument[] }>(`/client/documents/recent?limit=${limit}`);
    
    if (res.success && res.data && res.data.length > 0) {
      return { documents: res.data, isEmpty: false };
    }
    
    return {
      documents: [],
      isEmpty: true,
      message: "Belum ada dokumen yang tersedia untuk proyek Anda.",
    };
  } catch {
    return {
      documents: [],
      isEmpty: true,
      message: "Tidak dapat memuat dokumen. Pastikan server backend berjalan.",
    };
  }
}

// Get project search results
export async function searchProjects(query: string): Promise<ProjectAccess[]> {
  try {
    const res = await authFetch<{ success: boolean; data: ProjectAccess[] }>(`/client/projects/search?q=${encodeURIComponent(query)}`);
    return res.success ? res.data : [];
  } catch {
    return [];
  }
}

// Download document with proper headers
export async function downloadDocument(documentId: string, filename: string): Promise<boolean> {
  try {
    const token = getAccessToken();
    const response = await fetch(`/api/client/documents/${documentId}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) return false;

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

// Get team members for a project
export async function getProjectTeam(projectId: string): Promise<TeamResult> {
  try {
    const res = await authFetch<{ success: boolean; data: { projectManager: TeamMember | null; members: TeamMember[] } }>(`/client/projects/${projectId}/team`);
    
    if (res.success && res.data) {
      return {
        projectManager: res.data.projectManager,
        members: res.data.members,
        isEmpty: false,
      };
    }
    
    return getEmptyTeam();
  } catch {
    return {
      projectManager: null,
      members: [],
      isEmpty: true,
      message: "Tidak dapat memuat data tim proyek.",
    };
  }
}

// Get milestones for a project
export async function getProjectMilestones(projectId: string): Promise<MilestonesResult> {
  try {
    const res = await authFetch<{ success: boolean; data: Milestone[] }>(`/client/projects/${projectId}/milestones`);
    
    if (res.success && res.data && res.data.length > 0) {
      return { milestones: res.data, isEmpty: false };
    }
    
    return {
      milestones: [],
      isEmpty: true,
      message: "Data milestone proyek belum tersedia.",
    };
  } catch {
    return {
      milestones: [],
      isEmpty: true,
      message: "Tidak dapat memuat milestone proyek.",
    };
  }
}

// Get S-curve data for a project
// Returns { plannedCurve[], actualCurve[], currentProgress, totalAmount }
export async function getSCurveData(projectId: string): Promise<SCurveResult> {
  try {
    const res = await authFetch<{ success: boolean; data: {
      plannedCurve: Array<{ date: string; planned: number; cumulativePlanned: number }>;
      actualCurve: Array<{ date: string; actual: number; cumulativeActual: number }>;
      currentProgress: number;
      totalAmount: number;
    } }>(`/client/projects/${projectId}/s-curve`);

    if (res.success && res.data) {
      // Transform service shape to frontend shape
      const data: SCurveDataPoint[] = res.data.plannedCurve.map((p, i) => ({
        date: p.date,
        planned: p.planned,
        actual: res.data!.actualCurve[i]?.actual ?? 0,
        cumulativePlanned: p.cumulativePlanned,
        cumulativeActual: res.data!.actualCurve[i]?.cumulativeActual ?? 0,
      }));
      // Explicit union branches so TypeScript can narrow correctly
      if (data.length === 0) {
        return { data, isEmpty: true, message: "Data kurva S proyek belum tersedia.", currentProgress: res.data.currentProgress };
      }
      return { data, isEmpty: false, currentProgress: res.data.currentProgress };
    }

    return {
      data: [],
      isEmpty: true,
      message: "Data kurva S proyek belum tersedia.",
      currentProgress: 0,
    };
  } catch {
    return {
      data: [],
      isEmpty: true,
      message: "Tidak dapat memuat kurva S.",
      currentProgress: 0,
    };
  }
}

// Get photos for a project
export async function getProjectPhotos(projectId: string, limit = 20): Promise<PhotosResult> {
  try {
    const res = await authFetch<{ success: boolean; data: Photo[] }>(`/client/projects/${projectId}/photos?limit=${limit}`);
    
    if (res.success && res.data && res.data.length > 0) {
      return { photos: res.data, isEmpty: false };
    }
    
    return {
      photos: [],
      isEmpty: true,
      message: "Belum ada foto proyek yang tersedia.",
    };
  } catch {
    return {
      photos: [],
      isEmpty: true,
      message: "Tidak dapat memuat foto proyek.",
    };
  }
}

// Update notification preferences
export async function updateNotificationPreferences(preferences: NotificationPreference[]): Promise<boolean> {
  try {
    const res = await authFetch<{ success: boolean }>("/client/notifications/preferences", {
      method: "PUT",
      body: JSON.stringify({ preferences }),
    });
    return res.success;
  } catch {
    return false;
  }
}

// Get notification preferences
export async function getNotificationPreferences(): Promise<NotificationPreference[]> {
  try {
    const res = await authFetch<{ success: boolean; data: NotificationPreference[] }>("/client/notifications/preferences");
    return res.success ? res.data : getDefaultNotificationPreferences();
  } catch {
    return getDefaultNotificationPreferences();
  }
}

// Change password
export async function changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
  try {
    const res = await authFetch<{ success: boolean; message: string }>("/client/password/change", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return res;
  } catch {
    return { success: false, message: "Gagal mengubah password" };
  }
}

// ============================================================================
// EMPTY STATE FACTORY FUNCTIONS
// Semua data berasal dari backend database (REAL DATA)
// Jika tidak ada data, tampilkan empty state bukan fake data
// ============================================================================

/**
 * Empty state untuk dashboard stats ketika tidak ada proyek
 */
function getEmptyDashboardStats(): {
  stats: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    avgProgress: number;
    totalBudget: number;
  };
  trends: Record<string, { direction: string; percentage: number }>;
  projectStats: EmptyProjectStat[];
  completionData: { completed: number; inProgress: number; notStarted: number };
  monthlyProgress: EmptyMonthlyProgress[];
  isEmpty: boolean;
  message: string;
} {
  return {
    stats: {
      totalProjects: 0,
      activeProjects: 0,
      completedProjects: 0,
      avgProgress: 0,
      totalBudget: 0,
    },
    trends: {
      projects: { direction: "neutral", percentage: 0 },
      active: { direction: "neutral", percentage: 0 },
      completed: { direction: "neutral", percentage: 0 },
      budget: { direction: "neutral", percentage: 0 },
    },
    projectStats: [],
    completionData: { completed: 0, inProgress: 0, notStarted: 0 },
    monthlyProgress: [],
    isEmpty: true,
    message: "Belum ada proyek yang terhubung dengan akun Anda. Hubungi tim kami untuk mendapatkan akses.",
  };
}

/**
 * Empty state untuk team data ketika tidak ada data
 */
function getEmptyTeam(): TeamResult {
  return {
    projectManager: null,
    members: [],
    isEmpty: true,
    message: "Data tim proyek belum tersedia.",
  };
}

/**
 * Default notification preferences (fallback untuk preferensi saja, bukan data proyek)
 */
function getDefaultNotificationPreferences(): NotificationPreference[] {
  return [
    { type: "progress", label: "Update Progress Proyek", emailEnabled: true, pushEnabled: true, inAppEnabled: true },
    { type: "document", label: "Dokumen Baru", emailEnabled: true, pushEnabled: true, inAppEnabled: true },
    { type: "qc", label: "Hasil QC", emailEnabled: false, pushEnabled: true, inAppEnabled: true },
    { type: "billing", label: "Tagihan & Pembayaran", emailEnabled: true, pushEnabled: false, inAppEnabled: true },
    { type: "message", label: "Pesan dari Tim Proyek", emailEnabled: true, pushEnabled: true, inAppEnabled: true },
    { type: "milestone", label: "Milestone Pencapaian", emailEnabled: false, pushEnabled: true, inAppEnabled: true },
    { type: "photo", label: "Foto Site Baru", emailEnabled: false, pushEnabled: false, inAppEnabled: true },
  ];
}
