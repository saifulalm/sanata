"use client";

/**
 * Manajemen Akun Growth Engine.
 *
 * Akun Growth Engine menyimpan kredensial scraping/publish (cookie privat,
 * token API resmi, atau sesi WhatsApp). Kredensial dienkripsi di server dan
 * TIDAK PERNAH dikembalikan ke browser — panel hanya melihat ringkasan
 * "ada/tidak" lewat `hasCookie` / `hasAccessToken` / `hasCredentials`.
 *
 * Karena itu formulir ubah TIDAK mem-prefill nilai kredensial lama. Admin
 * cukup mengisi field kredensial bila ingin menggantinya; field kosong
 * berarti "pertahankan yang lama".
 */

import { useState, useTransition } from "react";
import {
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  Badge,
  EmptyState,
  Panel,
  TableWrap,
  Td,
  Th,
  Tr,
  btn,
  inputClass,
  selectClass,
  textareaClass,
} from "@/components/admin/ui";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { formatAdminError } from "@/lib/adminApi.client";
import {
  createAutomationAccount,
  deleteAutomationAccount,
  getAutomationAccounts,
  updateAutomationAccount,
} from "@/lib/growthEngineClient";
import {
  ACCOUNT_STATUS_LABELS,
  AUTH_TYPE_LABELS,
  PLATFORM_LABELS,
  type AutomationAccount,
} from "@/lib/growthEngineResources";

/** Platform yang bisa didaftarkan. */
const PLATFORMS = ["THREADS", "FACEBOOK", "INSTAGRAM", "WHATSAPP"] as const;

/** Cara autentikasi yang bisa dipilih. */
const AUTH_TYPES = ["OFFICIAL_API", "PRIVATE_COOKIE", "WA_SESSION"] as const;

/** Bentuk formulir (string kosong = tidak diubah). */
interface AccountFormState {
  platform: string;
  username: string;
  label: string;
  authType: string;
  cookie: string;
  fbDtsg: string;
  lsd: string;
  igAppId: string;
  userAgent: string;
  proxyUrl: string;
  accessToken: string;
  appSecret: string;
  waSessionKey: string;
}

/** Formulir kosong untuk mode "tambah". */
const EMPTY_FORM: AccountFormState = {
  platform: "THREADS",
  username: "",
  label: "",
  authType: "PRIVATE_COOKIE",
  cookie: "",
  fbDtsg: "",
  lsd: "",
  igAppId: "",
  userAgent: "",
  proxyUrl: "",
  accessToken: "",
  appSecret: "",
  waSessionKey: "",
};

export function AccountManager({
  initialAccounts,
  onChanged,
}: {
  initialAccounts: AutomationAccount[];
  /** Dipanggil setiap kali daftar akun berubah agar statistik induk ikut sinkron. */
  onChanged?: () => void;
}) {
  const [accounts, setAccounts] = useState<AutomationAccount[]>(initialAccounts);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<AutomationAccount | null>(null);
  const [form, setForm] = useState<AccountFormState>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<AutomationAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isRefreshing, startRefresh] = useTransition();

  // Data awal bisa berubah lewat tombol "Muat ulang" di halaman induk.
  //
  // Penyesuaian dilakukan saat render (pola "adjust state saat prop berubah"
  // dari dokumentasi React) dan bukan di dalam efek: menulis state di efek
  // memicu render berantai, sedangkan pola ini hanya merender ulang satu
  // kali ketika prop-nya benar-benar berubah.
  const [lastInitialAccounts, setLastInitialAccounts] =
    useState<AutomationAccount[]>(initialAccounts);
  if (lastInitialAccounts !== initialAccounts) {
    setLastInitialAccounts(initialAccounts);
    setAccounts(initialAccounts);
  }

  /** Menyalin nilai satu field formulir. */
  const setField = (field: keyof AccountFormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  /** Membuka formulir tambah. */
  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditTarget(null);
    setError(null);
    setShowForm(true);
  };

  /** Membuka formulir ubah — kredensial sengaja dikosongkan. */
  const openEdit = (account: AutomationAccount) => {
    setForm({
      ...EMPTY_FORM,
      platform: account.platform,
      username: account.username,
      label: account.label ?? "",
      authType: account.authType,
      waSessionKey: account.waSessionKey ?? "",
    });
    setEditTarget(account);
    setError(null);
    setShowForm(true);
  };

  /** Menutup formulir. */
  const closeForm = () => {
    setShowForm(false);
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setError(null);
  };

  /** Memuat ulang daftar akun dari server. */
  const reload = () => {
    startRefresh(async () => {
      try {
        const data = await getAutomationAccounts();
        setAccounts(data);
      } catch (err) {
        setError(formatAdminError(err, "Gagal memuat daftar akun."));
      }
    });
  };

  /** Menyimpan akun (tambah atau ubah). */
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    // Kredensial hanya ikut kalau diisi — field kosong berarti "pertahankan".
    const credentials: Record<string, string> = {};
    if (form.cookie.trim()) credentials.cookie = form.cookie.trim();
    if (form.fbDtsg.trim()) credentials.fbDtsg = form.fbDtsg.trim();
    if (form.lsd.trim()) credentials.lsd = form.lsd.trim();
    if (form.igAppId.trim()) credentials.igAppId = form.igAppId.trim();
    if (form.userAgent.trim()) credentials.userAgent = form.userAgent.trim();
    if (form.proxyUrl.trim()) credentials.proxyUrl = form.proxyUrl.trim();
    if (form.accessToken.trim()) credentials.accessToken = form.accessToken.trim();
    if (form.appSecret.trim()) credentials.appSecret = form.appSecret.trim();

    const hasCredential = Object.keys(credentials).length > 0;

    startTransition(async () => {
      try {
        if (editTarget) {
          const updated = await updateAutomationAccount(editTarget.id, {
            label: form.label.trim() || null,
            waSessionKey: form.waSessionKey.trim() || null,
            ...(hasCredential ? { credentials } : {}),
          });
          setAccounts((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          setSuccess(`Akun @${updated.username} diperbarui.`);
          onChanged?.();
        } else {
          const created = await createAutomationAccount({
            platform: form.platform,
            username: form.username.trim(),
            label: form.label.trim() || null,
            authType: form.authType,
            credentials: hasCredential ? credentials : null,
            waSessionKey: form.waSessionKey.trim() || null,
          });
          setAccounts((prev) => [created, ...prev]);
          setSuccess(`Akun @${created.username} didaftarkan.`);
          onChanged?.();
        }
        closeForm();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menyimpan akun."));
      }
    });
  };

  /** Menghapus akun. */
  const handleDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    startTransition(async () => {
      try {
        await deleteAutomationAccount(target.id);
        setAccounts((prev) => prev.filter((item) => item.id !== target.id));
        setSuccess(`Akun @${target.username} dihapus.`);
        onChanged?.();
      } catch (err) {
        setError(formatAdminError(err, "Gagal menghapus akun."));
      }
    });
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Tutup pesan">
            <X size={14} />
          </button>
        </div>
      )}
      {success && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <span>{success}</span>
          <button type="button" onClick={() => setSuccess(null)} aria-label="Tutup pesan">
            <X size={14} />
          </button>
        </div>
      )}

      <Panel
        title="Akun Growth Engine"
        description="Kredensial disimpan terenkripsi di server dan tidak pernah ditampilkan kembali."
        padded={false}
        actions={
          <>
            <button
              type="button"
              onClick={reload}
              disabled={isRefreshing}
              className={btn("ghost", "sm")}
            >
              <RefreshCw
                size={13}
                className={isRefreshing ? "animate-spin" : undefined}
              />
              Muat ulang
            </button>
            <button type="button" onClick={openCreate} className={btn("primary", "sm")}>
              <Plus size={13} />
              Tambah akun
            </button>
          </>
        }
      >
        {accounts.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<KeyRound size={20} />}
              title="Belum ada akun Growth Engine"
              description="Daftarkan cookie privat atau token API agar Social Radar bisa menemukan tren dan prospek."
            />
          </div>
        ) : (
          <TableWrap>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr>
                  <Th>Platform</Th>
                  <Th>Username</Th>
                  <Th>Autentikasi</Th>
                  <Th>Status</Th>
                  <Th>Kredensial</Th>
                  <Th>Terakhir Dipakai</Th>
                  <Th>Aksi</Th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <Tr key={account.id}>
                    <Td>
                      <Badge tone="info">
                        {PLATFORM_LABELS[account.platform] ?? account.platform}
                      </Badge>
                    </Td>
                    <Td>
                      <span className="font-medium text-charcoal-100">
                        @{account.username}
                      </span>
                      {account.label && (
                        <p className="mt-0.5 text-xs text-charcoal-500">
                          {account.label}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-300">
                        {AUTH_TYPE_LABELS[account.authType] ?? account.authType}
                      </span>
                    </Td>
                    <Td>
                      <Badge
                        tone={
                          account.status === "ACTIVE"
                            ? "success"
                            : account.status === "RATE_LIMITED"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {ACCOUNT_STATUS_LABELS[account.status] ?? account.status}
                      </Badge>
                      {account.statusMessage && (
                        <p className="mt-1 max-w-[220px] text-[11px] text-charcoal-500">
                          {account.statusMessage}
                        </p>
                      )}
                    </Td>
                    <Td>
                      <span className="flex flex-wrap gap-1">
                        {account.hasCookie && <Badge tone="neutral">Cookie</Badge>}
                        {account.hasAccessToken && (
                          <Badge tone="neutral">Token</Badge>
                        )}
                        {!account.hasCredentials && (
                          <span className="text-xs text-charcoal-500">—</span>
                        )}
                      </span>
                    </Td>
                    <Td>
                      <span className="text-xs text-charcoal-400">
                        {account.lastUsedAt
                          ? new Date(account.lastUsedAt).toLocaleString("id-ID")
                          : "—"}
                      </span>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(account)}
                          className={btn("ghost", "sm")}
                        >
                          <Pencil size={12} />
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(account)}
                          className={btn("danger", "sm")}
                        >
                          <Trash2 size={12} />
                          Hapus
                        </button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Panel>

      {showForm && (
        <Panel
          title={editTarget ? `Ubah akun @${editTarget.username}` : "Tambah akun"}
          description={
            editTarget
              ? "Isi hanya field yang ingin diganti. Kredensial yang dikosongkan akan dipertahankan."
              : "Isi kredensial sesuai jenis autentikasinya. Data disimpan terenkripsi."
          }
          actions={
            <button type="button" onClick={closeForm} className={btn("ghost", "sm")}>
              <X size={13} />
              Tutup
            </button>
          }
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  Platform
                </label>
                <select
                  className={selectClass}
                  value={form.platform}
                  disabled={Boolean(editTarget)}
                  onChange={(event) => setField("platform", event.target.value)}
                >
                  {PLATFORMS.map((platform) => (
                    <option key={platform} value={platform}>
                      {PLATFORM_LABELS[platform] ?? platform}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  Username
                </label>
                <input
                  className={inputClass}
                  value={form.username}
                  disabled={Boolean(editTarget)}
                  onChange={(event) => setField("username", event.target.value)}
                  placeholder="sanata.construction"
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  Label
                </label>
                <input
                  className={inputClass}
                  value={form.label}
                  onChange={(event) => setField("label", event.target.value)}
                  placeholder="Akun utama"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  Jenis autentikasi
                </label>
                <select
                  className={selectClass}
                  value={form.authType}
                  disabled={Boolean(editTarget)}
                  onChange={(event) => setField("authType", event.target.value)}
                >
                  {AUTH_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {AUTH_TYPE_LABELS[type] ?? type}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {form.authType === "PRIVATE_COOKIE" && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                    Header cookie Meta
                  </label>
                  <textarea
                    className={textareaClass}
                    value={form.cookie}
                    onChange={(event) => setField("cookie", event.target.value)}
                    placeholder="sessionid=...; csrftoken=...; c_user=...; xs=..."
                    rows={3}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                      Token fb_dtsg
                    </label>
                    <input
                      className={inputClass}
                      value={form.fbDtsg}
                      onChange={(event) => setField("fbDtsg", event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                      Token LSD
                    </label>
                    <input
                      className={inputClass}
                      value={form.lsd}
                      onChange={(event) => setField("lsd", event.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                      x-ig-app-id
                    </label>
                    <input
                      className={inputClass}
                      value={form.igAppId}
                      onChange={(event) => setField("igAppId", event.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {form.authType === "OFFICIAL_API" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                    Access token
                  </label>
                  <textarea
                    className={textareaClass}
                    value={form.accessToken}
                    onChange={(event) => setField("accessToken", event.target.value)}
                    rows={2}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                    App secret
                  </label>
                  <input
                    className={inputClass}
                    value={form.appSecret}
                    onChange={(event) => setField("appSecret", event.target.value)}
                  />
                </div>
              </div>
            )}

            {form.authType === "WA_SESSION" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  Kunci sesi gateway (waSessionKey)
                </label>
                <input
                  className={inputClass}
                  value={form.waSessionKey}
                  onChange={(event) => setField("waSessionKey", event.target.value)}
                  placeholder="wa-session-xxx"
                />
                <p className="mt-1 text-[11px] text-charcoal-500">
                  Kunci ini menunjuk ke sesi WhatsApp pada gateway OpenWA yang sudah
                  terhubung.
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  User agent (opsional)
                </label>
                <input
                  className={inputClass}
                  value={form.userAgent}
                  onChange={(event) => setField("userAgent", event.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-charcoal-300">
                  URL proxy (opsional)
                </label>
                <input
                  className={inputClass}
                  value={form.proxyUrl}
                  onChange={(event) => setField("proxyUrl", event.target.value)}
                  placeholder="http://proxy:8080"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button type="submit" disabled={isPending} className={btn("primary", "md")}>
                {isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <KeyRound size={14} />
                )}
                {isPending
                  ? "Menyimpan…"
                  : editTarget
                    ? "Simpan Perubahan"
                    : "Daftarkan Akun"}
              </button>
              <button type="button" onClick={closeForm} className={btn("secondary", "md")}>
                Batal
              </button>
            </div>
          </form>
        </Panel>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus akun Growth Engine?"
        description={
          deleteTarget
            ? `Akun @${deleteTarget.username} akan dihapus permanen. Kredensialnya tidak bisa dipulihkan.`
            : undefined
        }
        confirmLabel="Hapus"
        pending={isPending}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
