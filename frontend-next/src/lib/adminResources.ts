import "server-only";
import { adminFetch } from "@/lib/adminApi";
import type { Category, ContentItem, ProductItem, PaginatedMeta } from "@/lib/api";
import type { Region, HargaReferensi, HargaStatistics, HargaComparison } from "@/lib/hargaClient";
import type {
  Ahsp,
  PriceItem,
  Quotation,
  QuotationDefaults,
  QuotationListRow,
  DailyReport,
  ProgressBilling,
  ProgressEntry,
  Rab,
  RabListRow,
  RabSchedule,
  RabTakeoff,
  ScheduleBaseline,
  ScheduleBucket,
  ScheduleItemLine,
} from "@/lib/estimation";
import type { SiteContentItem } from "@/lib/siteContent";
import type { ExpenseBoardData } from "@/lib/expense";
import type {
  LetterBoardData,
  LetterDefaultsResponse,
  LetterType,
  LogbookBoardData,
  MemoBoardData,
  PeriodicReportData,
  ProjectLetter,
  SiteMemo,
  Submission,
} from "@/lib/projectDocs";

export interface DashboardSummary {
  cards: {
    users: number;
    content: number;
    publishedContent: number;
    products: number;
    activeProducts: number;
    categories: number;
    totalViews: number;
    newInquiries: number;
    totalInquiries: number;
    ahsp: number;
    priceItems: number;
    rabTotalValue: string;
    rabApprovedValue: string;
    rabCount: number;
  };
  contentByStatus: { status: string; count: number }[];
  inquiryByStatus: { status: string; count: number }[];
  rabByStatus: { status: string; count: number; total: string }[];
  topContent: { id: string; title: string; views: number }[];
  recentContents: { id: string; title: string; status: string; createdAt: string }[];
  recentProducts: { id: string; name: string; price: string; stock: number; createdAt: string }[];
  recentInquiries: { id: string; name: string; service: string | null; createdAt: string }[];
  recentRabs: { id: string; number: string; title: string; status: string; total: string; createdAt: string }[];
}

export async function getDashboardSummary() {
  const res = await adminFetch<{ data: DashboardSummary }>("/dashboard/summary");
  return res.data;
}

export async function getAdminContents(params: { page?: number; search?: string; status?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  const res = await adminFetch<{ data: ContentItem[]; meta: PaginatedMeta }>(`/contents?${qs.toString()}`);
  return res;
}

export async function getAdminContentById(id: string) {
  const res = await adminFetch<{ data: ContentItem }>(`/contents/${id}`);
  return res.data;
}

export async function getAdminProducts(params: { page?: number; search?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
  });
  const res = await adminFetch<{ data: ProductItem[]; meta: PaginatedMeta }>(`/products?${qs.toString()}`);
  return res;
}

export async function getAdminProductById(id: string) {
  const res = await adminFetch<{ data: ProductItem }>(`/products/${id}`);
  return res.data;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "EDITOR" | "USER";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export async function getAdminUsers(params: { page?: number; search?: string; role?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
    ...(params.role ? { role: params.role } : {}),
  });
  return adminFetch<{ data: AdminUser[]; meta: PaginatedMeta }>(`/users?${qs.toString()}`);
}

export interface AdminMedia {
  id: string;
  url: string;
  storageKey: string | null;
  filename: string;
  mimeType: string;
  size: number;
  createdAt: string;
  product: { id: string; name: string; slug: string } | null;
}

export interface AdminMediaMeta extends PaginatedMeta {
  totalFiles: number;
  totalSize: number;
}

export async function getAdminMedia(params: { page?: number; search?: string; type?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "24",
    ...(params.search ? { search: params.search } : {}),
    ...(params.type ? { type: params.type } : {}),
  });
  return adminFetch<{ data: AdminMedia[]; meta: AdminMediaMeta }>(`/media?${qs.toString()}`);
}

export interface Inquiry {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  service: string | null;
  message: string;
  status: "NEW" | "CONTACTED" | "CLOSED";
  marketingConsent?: boolean;
  preferredChannel?: "EMAIL" | "TELEGRAM" | "WHATSAPP" | "INSTAGRAM" | "FACEBOOK" | null;
  createdAt: string;
}

export async function getAdminInquiries(params: { page?: number; search?: string; status?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  return adminFetch<{ data: Inquiry[]; meta: PaginatedMeta; counts: Record<string, number> }>(
    `/inquiries?${qs.toString()}`
  );
}

/**
 * Ambil satu inquiry untuk halaman detail.
 *
 * Backend menyediakan GET /api/inquiries/:id (endpoint baca; perubahan status
 * tetap lewat PATCH supaya jejak audit tak bisa dilewati).
 */
export async function getAdminInquiry(id: string): Promise<Inquiry> {
  const res = await adminFetch<{ data: Inquiry }>(`/inquiries/${id}`);
  return res.data;
}

export type BroadcastChannel =
  | "EMAIL"
  | "TELEGRAM"
  | "WHATSAPP"
  | "INSTAGRAM"
  | "FACEBOOK"
  | "THREADS";
/**
 * Provider yang tersedia.
 *
 * WhatsApp hanya punya satu provider: `WHATSAPP_OPENWA` (opensource, pairing
 * QR / kode 8 karakter). Meta Cloud API, WAHA, dan Evolution API sudah
 * dihapus supaya tidak ada jalur WhatsApp Paralel.
 *
 * Instagram & Threads punya dua jalur: token resmi Meta (`*_META`) dan modul
 * opensource (`INSTAGRAM_PRIVATE_API`, `THREADS_API`) yang memakai sesi login
 * akun sendiri.
 */
export type BroadcastProvider =
  | "EMAIL_SMTP"
  | "TELEGRAM_BOT"
  | "WHATSAPP_OPENWA"
  | "INSTAGRAM_META"
  | "INSTAGRAM_PRIVATE_API"
  | "THREADS_API"
  | "FACEBOOK_META";
export type BroadcastConnectionMode = "PRODUCTION" | "EXPERIMENTAL";
export type BroadcastConnectionStatus = "DISCONNECTED" | "CONNECTED" | "ERROR";
export type BroadcastCampaignStatus =
  | "DRAFT"
  | "SENDING"
  | "SENT"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";
export type BroadcastAudienceType = "ALL_CONTACTS" | "CONSENTED_ONLY" | "TAGGED";

export interface BroadcastConnection {
  id: string;
  channel: BroadcastChannel;
  provider: BroadcastProvider;
  mode: BroadcastConnectionMode;
  accountKey: string;
  label: string;
  senderIdentity: string | null;
  isEnabled: boolean;
  isPrimary: boolean;
  priority: number;
  weight: number;
  dailyLimit: number | null;
  hourlyLimit: number | null;
  status: BroadcastConnectionStatus;
  statusMessage: string | null;
  config: Record<string, unknown>;
  cooldownUntil: string | null;
  lastCheckedAt: string | null;
  lastUsedAt: string | null;
  updatedAt: string;
  /**
   * Akun media sosial opensource yang dipakai koneksi ini.
   *
   * Wajib untuk provider `INSTAGRAM_PRIVATE_API` dan `THREADS_API` — kedua
   * provider itu mempublikasikan post lewat sesi login akun sendiri.
   */
  socialAccountId: string | null;
  metrics: { campaigns: number; deliveries: number };
}

export type BroadcastConnectionSessionState =
  | "CONNECTED"
  | "QR_READY"
  | "PAIRING"
  | "DISCONNECTED"
  | "ERROR"
  | "UNKNOWN";

export interface BroadcastConnectionSession {
  connectionId: string;
  provider: BroadcastProvider;
  sessionKey: string;
  state: BroadcastConnectionSessionState;
  qrCodeDataUrl: string | null;
  qrCodeText: string | null;
  /** Kode 8 karakter untuk "Tautkan dengan nomor telepon". */
  pairingCode: string | null;
  phoneNumber: string | null;
  displayName: string | null;
  message: string | null;
  canScanQr: boolean;
  /** Perkiraan kedaluwarsa QR — dasar hitung mundur dan auto-refresh. */
  qrExpiresAt: string | null;
  lastSyncedAt: string;
}

export interface BroadcastContact {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  telegramChatId: string | null;
  instagramHandle: string | null;
  facebookPageScopedId: string | null;
  preferredChannel: BroadcastChannel | null;
  consent: boolean;
  consentSource: string | null;
  tags: string[];
  updatedAt: string;
  metrics: { deliveries: number };
}

/**
 * Akun media sosial opensource yang bisa ditautkan ke koneksi broadcast.
 *
 * Dipakai untuk memilih akun pada koneksi provider `INSTAGRAM_PRIVATE_API`
 * dan `THREADS_API`.
 */
export interface BroadcastSocialAccount {
  id: string;
  platform: "INSTAGRAM" | "THREADS" | "FACEBOOK";
  username: string;
  label: string | null;
  displayName: string | null;
  sessionStatus: "CONNECTED" | "DISCONNECTED" | "ERROR";
  isEnabled: boolean;
}

/**
 * Halaman Meta hasil Facebook Login.
 *
 * Token TIDAK pernah masuk tipe ini — frontend hanya butuh id + nama untuk
 * menampilkan pilihan halaman.
 */
export interface MetaPage {
  id: string;
  name: string;
  instagramUsername: string | null;
  ownerUserId: string | null;
}

export interface BroadcastCampaignRow {
  id: string;
  title: string;
  channel: BroadcastChannel;
  status: BroadcastCampaignStatus;
  audienceType: BroadcastAudienceType;
  audienceFilter: Record<string, unknown>;
  subject: string | null;
  message: string;
  /** URL gambar yang dilampirkan pada pengiriman (opsional). */
  mediaUrl: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
  connection: Pick<BroadcastConnection, "id" | "channel" | "label" | "isEnabled" | "status"> | null;
  createdBy: { id: string; name: string; email: string };
  stats: { total: number; sent: number; failed: number; skipped: number; pending: number };
}

export interface BroadcastOverview {
  summary: {
    totalContacts: number;
    consentedContacts: number;
    enabledConnections: number;
    activeChannels: number;
    draftCampaigns: number;
    sentCampaigns: number;
    partialCampaigns: number;
  };
  connections: BroadcastConnection[];
  contacts: BroadcastContact[];
  campaigns: BroadcastCampaignRow[];
}

export async function getBroadcastOverview() {
  const res = await adminFetch<{ data: BroadcastOverview }>("/broadcasts/overview");
  return res.data;
}

/** Status pengiriman (delivery) untuk satu kampanye. */
export type BroadcastDeliveryStatus =
  | "PENDING"
  | "SENT"
  | "FAILED"
  | "SKIPPED";

export interface BroadcastDeliveryRow {
  id: string;
  recipient: string;
  status: BroadcastDeliveryStatus;
  externalId: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
  contact: { id: string; name: string } | null;
  connection: { id: string; label: string; provider: string } | null;
}

export interface BroadcastCampaignDeliveries {
  campaign: {
    id: string;
    title: string;
    channel: BroadcastChannel;
    status: BroadcastCampaignStatus;
  };
  counts: Record<BroadcastDeliveryStatus, number>;
  total: number;
  deliveries: BroadcastDeliveryRow[];
}

/**
 * Ambil detail pengiriman sebuah kampanye.
 *
 * Dipisah dari `getBroadcastOverview` supaya daftar kampanye tetap ringan —
 * tabel detail hanya dimuat ketika admin membuka panel delivery.
 */
export async function getBroadcastCampaignDeliveries(
  campaignId: string,
  options: { status?: BroadcastDeliveryStatus; limit?: number } = {}
): Promise<BroadcastCampaignDeliveries> {
  const query = new URLSearchParams();
  if (options.status) query.set("status", options.status);
  if (options.limit) query.set("limit", String(options.limit));
  const suffix = query.toString() ? `?${query.toString()}` : "";

  const res = await adminFetch<{ data: BroadcastCampaignDeliveries }>(
    `/broadcasts/campaigns/${campaignId}/deliveries${suffix}`,
  );
  return res.data;
}

/**
 * Daftar akun media sosial opensource.
 *
 * Dipakai untuk menautkan koneksi broadcast provider `INSTAGRAM_PRIVATE_API`
 * dan `THREADS_API` ke akun yang sudah login di menu Media Sosial.
 */
export async function getBroadcastSocialAccounts(): Promise<BroadcastSocialAccount[]> {
  const res = await adminFetch<{
    data: Array<{
      id: string;
      platform: BroadcastSocialAccount["platform"];
      username: string;
      label: string | null;
      displayName: string | null;
      sessionStatus: BroadcastSocialAccount["sessionStatus"];
      isEnabled: boolean;
    }>;
  }>("/social/accounts?limit=50");
  return res.data;
}

/**
 * Template pesan WhatsApp.
 *
 * Satu template dipakai bersama oleh seluruh perangkat yang tertaut, jadi
 * admin cukup mengelola sekali di sini.
 */
export interface WhatsappTemplate {
  id: string;
  name: string;
  category: string | null;
  content: string;
  /** Placeholder yang terdeteksi, contoh ["{{nama}}"]. */
  variables: string[];
  isActive: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export async function getWhatsappTemplates(params?: {
  search?: string;
  category?: string;
  isActive?: boolean;
}) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.category) qs.set("category", params.category);
  if (params?.isActive !== undefined) qs.set("isActive", String(params.isActive));

  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await adminFetch<{ data: WhatsappTemplate[] }>(`/whatsapp-templates${suffix}`);
  return res.data;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  meta: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string };
}

export async function getAdminAuditLogs(params: { page?: number; entity?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "15",
    ...(params.entity ? { entity: params.entity } : {}),
  });
  const res = await adminFetch<{ data: AuditLogEntry[]; meta: PaginatedMeta }>(`/audit-logs?${qs.toString()}`);
  return res;
}

// --- Project Role (unified — signatories + workforce) -----------------------
export type { ProjectRole, WorkforceRole } from "@/lib/adminSignatories";
export { PROJECT_ROLE_LABEL } from "@/lib/adminSignatories";
export type { Signatory } from "@/lib/adminSignatories";
export { getSignatories, getSignatoryById } from "@/lib/adminSignatories.server";

// --- Estimasi biaya: Harga Satuan Dasar -> AHSP -> RAB ---------------------
// Tipe & konstanta domain ada di `@/lib/estimation` agar bisa dipakai komponen klien.

export async function getPriceItems(params: {
  page?: number;
  search?: string;
  type?: string;
  /** Filter daerah acuan (id master `Region`). */
  regionId?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "15",
    ...(params.search ? { search: params.search } : {}),
    ...(params.type ? { type: params.type } : {}),
    ...(params.regionId ? { regionId: params.regionId } : {}),
  });
  return adminFetch<{ data: PriceItem[]; meta: PaginatedMeta }>(`/price-items?${qs.toString()}`);
}

/** Semua harga satuan aktif — dipakai untuk dropdown komponen AHSP. */
export async function getAllPriceItems() {
  const items: PriceItem[] = [];
  let page = 1;

  while (true) {
    const res = await adminFetch<{ data: PriceItem[]; meta: PaginatedMeta }>(
      `/price-items?page=${page}&pageSize=100&isActive=true`
    );
    items.push(...res.data);
    if (page >= res.meta.totalPages) break;
    page += 1;
  }

  return items;
}

export async function getAhspList(params: {
  page?: number;
  search?: string;
  category?: string;
  /** Daerah acuan — harga komponen memakai harga daerah bila tersedia. */
  regionId?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "15",
    ...(params.search ? { search: params.search } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.regionId ? { regionId: params.regionId } : {}),
  });
  return adminFetch<{ data: Ahsp[]; meta: PaginatedMeta }>(`/ahsp?${qs.toString()}`);
}

export async function getAhspById(id: string) {
  const res = await adminFetch<{ data: Ahsp }>(`/ahsp/${id}`);
  return res.data;
}

/** Semua AHSP aktif — dipakai untuk memilih item saat menyusun RAB. */
export async function getAllAhsp(regionId?: string | null) {
  const items: Ahsp[] = [];
  let page = 1;
  // `regionId` membuat harga komponen AHSP memakai harga daerah, bukan
  // harga master — dipakai RAB agar pilihan AHSP Consistent dengan acuan.
  const regionQuery = regionId ? `&regionId=${encodeURIComponent(regionId)}` : "";

  while (true) {
    const res = await adminFetch<{ data: Ahsp[]; meta: PaginatedMeta }>(
      `/ahsp?page=${page}&pageSize=100&isActive=true${regionQuery}`
    );
    items.push(...res.data);
    if (page >= res.meta.totalPages) break;
    page += 1;
  }

  return items;
}

export async function getRabList(params: {
  page?: number;
  search?: string;
  status?: string;
  regionId?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  // Filter daerah acuan. String kosong berarti "RAB tanpa daerah acuan" —
  // karena itu dikirim sebagai `regionId=` (bukan key yang dihapus).
  if (params.regionId !== undefined) qs.set("regionId", params.regionId);
  return adminFetch<{ data: RabListRow[]; meta: PaginatedMeta }>(`/rab?${qs.toString()}`);
}

export async function getRabById(id: string) {
  const res = await adminFetch<{ data: Rab }>(`/rab/${id}`);
  return res.data;
}

export async function getRabTakeoff(id: string) {
  const res = await adminFetch<{ data: RabTakeoff }>(`/rab/${id}/takeoff`);
  return res.data;
}

export async function getRabSchedule(id: string) {
  const res = await adminFetch<{ data: RabSchedule }>(`/rab/${id}/schedule`);
  return res.data;
}

export async function getProgressEntries(id: string) {
  const res = await adminFetch<{ data: ProgressEntry[] }>(`/rab/${id}/progress`);
  return res.data;
}

export async function getScheduleBaselines(id: string) {
  const res = await adminFetch<{ data: ScheduleBaseline[] }>(`/rab/${id}/baselines`);
  return res.data;
}

export async function getDailyReports(id: string) {
  const res = await adminFetch<{ data: { rab: { id: string; number: string; title: string }; reports: DailyReport[] } }>(
    `/rab/${id}/daily-reports`
  );
  return res.data;
}

export interface DailyReportSummary {
  id: string;
  number: string;
  title: string;
  location: string | null;
  status: string;
  reportCount: number;
  latestReport: {
    id: string;
    date: string;
    weatherMorning: string | null;
    weatherAfternoon: string | null;
  } | null;
}

export async function getDailyReportSummary() {
  const res = await adminFetch<{ data: DailyReportSummary[] }>("/rab/daily-reports/summary");
  return res.data;
}

export async function getBillings(id: string) {
  const res = await adminFetch<{ data: ProgressBilling[] }>(`/rab/${id}/billings`);
  return res.data;
}

// --- Multi-RAB S-Curve Comparison --------------------------------------------

export interface MultiScheduleProject {
  id: string;
  number: string;
  title: string;
  subtotal: string;
  scheduleStart: string | null;
  scheduleEnd: string | null;
  totalWorkingDays: number;
  totalCalendarDays: number;
  scheduledItems: number;
  totalItems: number;
  currentProgress: number;
  status: "ahead" | "on-track" | "behind";
  deviationDays: number;
}

export interface MultiScheduleProjectData {
  meta: MultiScheduleProject;
  calendarBuckets: ScheduleBucket[];
  normalizedBuckets: Array<{
    progressPct: number;
    plannedPct: number;
    actualPct: number;
    deviationPct: number;
  }>;
}

export interface MultiScheduleResponse {
  projects: MultiScheduleProjectData[];
  comparisonXAxis: number[];
  summary: {
    totalProjects: number;
    onTrack: number;
    ahead: number;
    behind: number;
    averageProgress: number;
  };
}

export async function getMultiSchedule(rabIds: string[]) {
  if (rabIds.length === 0) {
    return {
      projects: [],
      comparisonXAxis: [],
      summary: { totalProjects: 0, onTrack: 0, ahead: 0, behind: 0, averageProgress: 0 },
    };
  }
  const idsParam = rabIds.join(",");
  const res = await adminFetch<{ data: MultiScheduleResponse }>(`/rab/multi-schedule?ids=${idsParam}`);
  return res.data;
}

// --- Dokumen proyek: pengajuan, logbook, site memo, surat-menyurat ----------

export async function getSubmissions(params: {
  page?: number;
  rabId?: string;
  type?: string;
  status?: string;
  search?: string;
}) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "15",
    ...(params.rabId ? { rabId: params.rabId } : {}),
    ...(params.type ? { type: params.type } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.search ? { search: params.search } : {}),
  });
  return adminFetch<{ data: Submission[]; meta: PaginatedMeta }>(`/submissions?${qs.toString()}`);
}

export async function getSubmissionById(id: string) {
  const res = await adminFetch<{ data: Submission }>(`/submissions/${id}`);
  return res.data;
}

export async function getLogbook(rabId: string, params: { category?: string; unresolved?: string } = {}) {
  const qs = new URLSearchParams({
    ...(params.category ? { category: params.category } : {}),
    ...(params.unresolved ? { unresolved: params.unresolved } : {}),
  });
  const res = await adminFetch<{ data: LogbookBoardData }>(`/rab/${rabId}/logbook?${qs.toString()}`);
  return res.data;
}

/**
 * Catatan pengeluaran satu proyek.
 *
 * Filter kategori diteruskan ke server, bukan disaring di peramban — rekap
 * total dan per kategori dihitung server, jadi menyaring di sisi peramban
 * akan membuat angka rekap tak cocok dengan isi tabel.
 */
export async function getExpense(rabId: string, params: { category?: string } = {}) {
  const qs = new URLSearchParams({
    ...(params.category ? { category: params.category } : {}),
  });
  const res = await adminFetch<{ data: ExpenseBoardData }>(`/rab/${rabId}/expenses?${qs.toString()}`);
  return res.data;
}

export async function getMemos(rabId: string, params: { direction?: string; status?: string } = {}) {
  const qs = new URLSearchParams({
    ...(params.direction ? { direction: params.direction } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  const res = await adminFetch<{ data: MemoBoardData }>(`/rab/${rabId}/memos?${qs.toString()}`);
  return res.data;
}

export async function getMemoById(memoId: string) {
  const res = await adminFetch<{ data: SiteMemo }>(`/site-memos/${memoId}`);
  return res.data;
}

export async function getLetters(rabId: string, params: { type?: string; status?: string } = {}) {
  const qs = new URLSearchParams({
    ...(params.type ? { type: params.type } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  const res = await adminFetch<{ data: LetterBoardData }>(`/rab/${rabId}/letters?${qs.toString()}`);
  return res.data;
}

export async function getLetterById(letterId: string) {
  const res = await adminFetch<{ data: ProjectLetter }>(`/letters/${letterId}`);
  return res.data;
}

export async function getLetterDefaults(rabId: string, type: LetterType, billingId?: string) {
  const qs = new URLSearchParams({ rabId, type, ...(billingId ? { billingId } : {}) });
  const res = await adminFetch<{ data: LetterDefaultsResponse }>(`/letters/defaults?${qs.toString()}`);
  return res.data;
}

export async function getWeeklyReports(rabId: string) {
  const res = await adminFetch<{ data: PeriodicReportData }>(`/rab/${rabId}/reports/weekly`);
  return res.data;
}

export async function getMonthlyReports(rabId: string) {
  const res = await adminFetch<{ data: PeriodicReportData }>(`/rab/${rabId}/reports/monthly`);
  return res.data;
}

// --- SEO --------------------------------------------------------------------

export type SeoCheckStatus = "good" | "warning" | "bad";

export interface SeoCheck {
  id: string;
  label: string;
  status: SeoCheckStatus;
  message: string;
}

export interface SeoAnalysis {
  score: number;
  grade: "baik" | "cukup" | "kurang";
  checks: SeoCheck[];
}

export interface SeoOverviewRow {
  id: string;
  title: string;
  slug: string;
  type?: "PAGE" | "POST";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  metaTitle?: string | null;
  metaDescription?: string | null;
  focusKeyword: string | null;
  noIndex: boolean;
  updatedAt: string;
  score: number;
  grade: "baik" | "cukup" | "kurang";
  issues: number;
  /** Sumber baris: artikel (konten) atau layanan (katalog). */
  kind?: "artikel" | "layanan";
}

export interface SeoSummary {
  total: number;
  indexable: number;
  noIndex: number;
  averageScore: number;
  needsWork: number;
}

export interface SeoOverview {
  items: SeoOverviewRow[];
  summary: SeoSummary;
  /** Ringkasan per jenis — hanya ada pada ringkasan gabungan. */
  breakdown?: { artikel: SeoSummary; layanan: SeoSummary };
}

export async function getSeoOverview() {
  const res = await adminFetch<{ data: SeoOverview }>("/contents/seo/overview");
  return res.data;
}

/**
 * Ringkasan SEO gabungan: artikel + layanan/proyek.
 *
 * Dipakai menu SEO supaya seluruh halaman yang bisa diindeks — bukan hanya
 * artikel — punya skor on-page yang bisa dipantau dari satu tempat.
 */
export async function getSeoOverviewAll() {
  const res = await adminFetch<{ data: SeoOverview }>("/contents/seo/overview-all");
  return res.data;
}

// --- Surat Penawaran Harga --------------------------------------------------

export async function getQuotations(params: { page?: number; search?: string; status?: string }) {
  const qs = new URLSearchParams({
    page: String(params.page ?? 1),
    pageSize: "10",
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
  });
  return adminFetch<{ data: QuotationListRow[]; meta: PaginatedMeta }>(`/quotations?${qs.toString()}`);
}

export async function getQuotationById(id: string) {
  const res = await adminFetch<{ data: Quotation }>(`/quotations/${id}`);
  return res.data;
}

export async function getQuotationDefaults(rabId: string) {
  const res = await adminFetch<{ data: QuotationDefaults }>(`/quotations/defaults?rabId=${rabId}`);
  return res.data;
}

// --- CMS konten situs -------------------------------------------------------

export type ChoiceKey = "variant" | "accent";
export type NumberKey = "heightM" | "widthM" | "depthM" | "startWeek" | "durationWeeks";
export type TextKey = "phone" | "hours" | "keywords";

/** Field teks pendek, juga disimpan di `meta`. */
export interface TextDef {
  label: string;
  placeholder?: string;
  maxLength?: number;
}

/** Field pilihan yang disimpan di kolom `meta`, bukan kolom tetap. */
export interface ChoiceDef {
  label: string;
  options: { value: string; label: string }[];
}

/** Field angka, juga disimpan di `meta`. */
export interface NumberDef {
  label: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
  suffix?: string;
}

export interface CollectionDef {
  label: string;
  page: string;
  description: string;
  fields: Partial<Record<"title" | "subtitle" | "body" | "icon" | "imageUrl" | "href", string>>;
  choices?: Partial<Record<ChoiceKey, ChoiceDef>>;
  numbers?: Partial<Record<NumberKey, NumberDef>>;
  texts?: Partial<Record<TextKey, TextDef>>;
}

export interface AdminSiteSetting {
  key: string;
  value: string;
  group: string;
  label: string;
  type: string;
  order: number;
}

export async function getSiteCollections() {
  const res = await adminFetch<{ data: Record<string, CollectionDef> }>("/site-content/collections");
  return res.data;
}

export async function getSiteCollectionItems(collection: string) {
  const res = await adminFetch<{ data: SiteContentItem[] }>(`/site-content/items/${collection}`);
  return res.data;
}

export async function getSiteSettings() {
  const res = await adminFetch<{ data: AdminSiteSetting[] }>("/site-content/settings");
  return res.data;
}

// ── Project Roles & Workforce Roles ─────────────────────────────────────────

export async function getWorkforceRoles() {
  const res = await adminFetch<{ data: import("@/lib/adminSignatories").WorkforceRole[] }>("/workforce-roles");
  return res.data;
}

// ── Harga Referensi ─────────────────────────────────────────────────────────

export async function getHargaReferensi(params: {
  page?: number;
  search?: string;
  regionId?: string;
  sourceType?: string;
}) {
  const searchParams = new URLSearchParams();
  if (params.page) searchParams.set("page", String(params.page));
  if (params.search) searchParams.set("search", params.search);
  if (params.regionId) searchParams.set("regionId", params.regionId);
  // Filter jenis sumber sudah didukung backend (pencocokan awalan teks
  // pada kolom `source`). Tanpa diteruskan ke query string, filter di UI
  // tidak pernah sampai ke server.
  if (params.sourceType) searchParams.set("sourceType", params.sourceType);

  const res = await adminFetch<{ data: HargaReferensi[]; meta: PaginatedMeta }>(
    `/harga-referensi?${searchParams}`
  );
  return res;
}

export async function getHargaReferensiById(id: string) {
  const res = await adminFetch<{ data: HargaReferensi }>(`/harga-referensi/${id}`);
  return res.data;
}

export async function getHargaStatistics() {
  const res = await adminFetch<{ data: HargaStatistics }>("/harga-referensi/statistics");
  return res.data;
}

export async function compareHarga(itemName: string, regionIds?: string[]) {
  const searchParams = new URLSearchParams({ itemName });
  if (regionIds && regionIds.length > 0) {
    searchParams.set("regionIds", regionIds.join(","));
  }
  const res = await adminFetch<{ data: HargaComparison }>(
    `/harga-referensi/compare?${searchParams}`
  );
  return res.data;
}

export async function getAllRegions() {
  const res = await adminFetch<{ data: Region[] }>("/harga-referensi/regions/list");
  return res.data;
}

export async function createHargaReferensi(data: {
  itemName: string;
  itemCode?: string;
  unit: string;
  price: number;
  regionId: string;
  source?: string;
  sourceUrl?: string;
  currency?: string;
  validFrom?: string;
  validUntil?: string;
  notes?: string;
}) {
  const res = await adminFetch<{ data: HargaReferensi }>("/harga-referensi", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

export async function updateHargaReferensi(id: string, data: Partial<{
  itemName: string;
  itemCode: string;
  unit: string;
  price: number;
  regionId: string;
  source: string;
}>) {
  const res = await adminFetch<{ data: HargaReferensi }>(`/harga-referensi/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res.data;
}

export async function deleteHargaReferensi(id: string) {
  await adminFetch(`/harga-referensi/${id}`, { method: "DELETE" });
}

export async function createRegion(data: {
  code: string;
  name: string;
  province?: string;
  island?: string;
}) {
  const res = await adminFetch<{ data: Region }>("/harga-referensi/regions", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.data;
}

export type { Category };
