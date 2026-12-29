"use client";

/**
 * Panel "Akun Pengirim" (sender accounts).
 *
 * Dulu panel ini menampilkan seluruh form konfigurasi tiap koneksi sekaligus
 * — provider, mode, priority, weight, limit, cooldown, JSON mentah — sehingga
 * satu kartu jadi 40 baris dan admin kehilangan fokus.
 *
 * Sekarang tiap koneksi jadi **kartu ringkas** yang bisa diklik. Form
 * konfigurasi lengkap hanya muncul saat admin menekan "Kelola", jadi tampilan
 * default bisa dibaca dalam 3 detik.
 *
 * Jalur WhatsApp tetap khusus: tautan lewat QR/pairing, tanpa JSON.
 */

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ChevronUp,
  Facebook,
  Plug,
  Power,
  Settings2,
  Trash2,
  Unplug,
} from "lucide-react";
import { ConfirmDialog, useConfirm } from "@/components/admin/ConfirmDialog";
import {
  CONNECTION_STATUS_TONES,
  MODE_LABELS,
  PROVIDER_HINTS,
  PROVIDER_LABELS,
  formatDateTime,
} from "./broadcastMeta";
import {
  createBroadcastConnectionAction,
  deleteBroadcastConnectionAction,
  saveBroadcastConnectionAction,
  testBroadcastConnectionAction,
  type BroadcastActionState,
} from "./actions";
import { MetaConnectDialog } from "./MetaConnectDialog";
import type {
  BroadcastConnection,
  BroadcastConnectionMode,
  BroadcastProvider,
  BroadcastSocialAccount,
} from "@/lib/adminResources";

/** Provider yang memakai Meta Graph API (butuh Page ID + Page Access Token). */
const META_PROVIDERS: BroadcastProvider[] = ["INSTAGRAM_META", "FACEBOOK_META"];

const initialState: BroadcastActionState = { status: "idle" };

/** Field konfigurasi yang boleh disetel admin lewat form ringkas. */
interface ConnectionFormValues {
  label: string;
  senderIdentity: string;
  provider: BroadcastProvider;
  mode: BroadcastConnectionMode;
  priority: number;
  weight: number;
  hourlyLimit: number | null;
  dailyLimit: number | null;
  isEnabled: boolean;
  isPrimary: boolean;
}

/**
 * Ubah nilai form menjadi objek yang bisa dikirim ke server action.
 *
 * Number kosong berarti "tidak dibatasi" — dikirim `null`, bukan `0`, supaya
 * service tidak mengira admin menetapkan limit nol.
 */
function readForm(formData: FormData): ConnectionFormValues {
  const readNumber = (key: string) => {
    const raw = String(formData.get(key) ?? "").trim();
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  };

  return {
    label: String(formData.get("label") ?? "").trim(),
    senderIdentity: String(formData.get("senderIdentity") ?? "").trim(),
    provider: String(formData.get("provider") ?? "EMAIL_SMTP").trim() as BroadcastProvider,
    mode: String(formData.get("mode") ?? "PRODUCTION").trim() as BroadcastConnectionMode,
    priority: readNumber("priority") ?? 100,
    weight: readNumber("weight") ?? 1,
    hourlyLimit: readNumber("hourlyLimit"),
    dailyLimit: readNumber("dailyLimit"),
    isEnabled: formData.get("isEnabled") === "on",
    isPrimary: formData.get("isPrimary") === "on",
  };
}

/** Dropdown akun media sosial opensource — hanya akun dengan sesi aktif. */
function SocialAccountSelect({
  socialAccounts,
  platform,
  defaultValue,
  id,
}: {
  socialAccounts: BroadcastSocialAccount[];
  platform: "INSTAGRAM" | "THREADS";
  defaultValue?: string | null;
  id?: string;
}) {
  const candidates = socialAccounts.filter(
    (account) => account.platform === platform && account.isEnabled,
  );

  return (
    <select
      name="socialAccountId"
      id={id}
      defaultValue={defaultValue ?? ""}
      className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
    >
      <option value="">— Pilih akun {platform} —</option>
      {candidates.map((account) => (
        <option key={account.id} value={account.id}>
          @{account.username}
          {account.label ? ` — ${account.label}` : ""}
          {account.sessionStatus !== "CONNECTED" ? " (sesi belum aktif)" : ""}
        </option>
      ))}
    </select>
  );
}

/** Form konfigurasi lengkap — hanya dirender saat kartu sedang dibuka. */
function ConnectionForm({
  connection,
  socialAccounts,
  onDone,
}: {
  connection: BroadcastConnection;
  socialAccounts: BroadcastSocialAccount[];
  onDone: (state: BroadcastActionState) => void;
}) {
  const [state, setState] = useState<BroadcastActionState>(initialState);
  const [isPending, startTransition] = useTransition();
  const isOpenSourceSocial =
    connection.provider === "INSTAGRAM_PRIVATE_API" ||
    connection.provider === "THREADS_API";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const values = readForm(formData);
        startTransition(async () => {
          const result = await saveBroadcastConnectionAction(connection.id, formData);
          setState(result);
          onDone(result);
        });
        // Nilai form dipakai ulang agar server yang jadi sumber kebenaran.
        void values;
      }}
      className="mt-4 space-y-4 border-t border-white/[0.07] pt-4"
    >
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Nama akun</span>
          <input
            name="label"
            defaultValue={connection.label}
            required
            minLength={2}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">
            Identitas pengirim
          </span>
          <input
            name="senderIdentity"
            defaultValue={connection.senderIdentity ?? ""}
            placeholder="nomor / username"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Provider</span>
          <select
            name="provider"
            defaultValue={connection.provider}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value={connection.provider}>
              {PROVIDER_LABELS[connection.provider]}
            </option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Mode</span>
          <select
            name="mode"
            defaultValue={connection.mode}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            {Object.entries(MODE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isOpenSourceSocial && (
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">
            Akun media sosial yang mempublikasikan
          </span>
          <SocialAccountSelect
            socialAccounts={socialAccounts}
            platform={connection.provider === "THREADS_API" ? "THREADS" : "INSTAGRAM"}
            defaultValue={connection.socialAccountId}
          />
          <p className="mt-1.5 text-[11px] text-charcoal-500">
            Akun ini yang mempublikasikan post. Hubungkan atau perbarui akunnya
            lewat menu Konektivitas.
          </p>
        </label>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Prioritas</span>
          <input
            name="priority"
            type="number"
            min={1}
            max={999}
            defaultValue={connection.priority}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Bobot</span>
          <input
            name="weight"
            type="number"
            min={1}
            max={20}
            defaultValue={connection.weight}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Limit / jam</span>
          <input
            name="hourlyLimit"
            type="number"
            min={1}
            defaultValue={connection.hourlyLimit ?? ""}
            placeholder="tak terbatas"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Limit / hari</span>
          <input
            name="dailyLimit"
            type="number"
            min={1}
            defaultValue={connection.dailyLimit ?? ""}
            placeholder="tak terbatas"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-charcoal-200">
          <input
            type="checkbox"
            name="isEnabled"
            defaultChecked={connection.isEnabled}
            className="h-4 w-4 rounded border-white/20 accent-desert-400"
          />
          Aktifkan akun ini
        </label>
        <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-charcoal-200">
          <input
            type="checkbox"
            name="isPrimary"
            defaultChecked={connection.isPrimary}
            className="h-4 w-4 rounded border-white/20 accent-desert-400"
          />
          Jadikan pengirim utama
        </label>
      </div>

      {state.status !== "idle" && state.message && (
        <p
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            state.status === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
      >
        {isPending ? "Menyimpan..." : "Simpan perubahan"}
      </button>
    </form>
  );
}

/** Kartu ringkas satu akun pengirim. */
function ConnectionCard({
  connection,
  socialAccounts,
  onLinkDevice,
  onDeleted,
}: {
  connection: BroadcastConnection;
  socialAccounts: BroadcastSocialAccount[];
  onLinkDevice: () => void;
  onDeleted: (message: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<BroadcastActionState>(initialState);
  const [isPending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMetaConnect, setShowMetaConnect] = useState(false);
  const router = useRouter();
  const { dialogProps } = useConfirm(isPending);
  const tone = CONNECTION_STATUS_TONES[connection.status];
  const isOpenwaProvider = connection.provider === "WHATSAPP_OPENWA";
  const isMetaProvider = META_PROVIDERS.includes(connection.provider);

  return (
    <div className="rounded-2xl border border-white/10 bg-charcoal-900/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-charcoal-50">
              {connection.label}
            </p>
            {connection.isPrimary && (
              <span className="rounded-full border border-desert-400/25 bg-desert-400/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-desert-200">
                Utama
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${tone.badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
              {tone.label}
            </span>
            {!connection.isEnabled && (
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-charcoal-400">
                Nonaktif
              </span>
            )}
          </div>

          <p className="mt-1 truncate text-xs text-charcoal-400">
            {PROVIDER_LABELS[connection.provider]} · {connection.accountKey}
            {connection.senderIdentity ? ` · ${connection.senderIdentity}` : ""}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-charcoal-500">
            <span>Kampanye {connection.metrics.campaigns}</span>
            <span>Terkirim {connection.metrics.deliveries}</span>
            {connection.lastCheckedAt && (
              <span>Diperiksa {formatDateTime(connection.lastCheckedAt)}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isOpenwaProvider && (
            <button
              type="button"
              onClick={onLinkDevice}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <Plug size={13} />
              QR
            </button>
          )}
          {isMetaProvider && (
            <button
              type="button"
              onClick={() => setShowMetaConnect(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-xs text-sky-200 transition hover:bg-sky-500/20"
              title="Hubungkan dengan Meta (Facebook Login)"
            >
              <Facebook size={13} />
              Hubungkan Meta
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              startTransition(async () => {
                const result = await testBroadcastConnectionAction(connection.id);
                setState(
                  result.ok
                    ? { status: "success", message: result.message }
                    : { status: "error", message: result.message },
                );
              })
            }
            disabled={isPending}
            className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"
            title="Uji koneksi"
            aria-label={`Uji koneksi ${connection.label}`}
          >
            <Power size={15} />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-white/5 hover:text-white"
            title={expanded ? "Tutup pengaturan" : "Kelola akun"}
            aria-label={`Kelola ${connection.label}`}
          >
            {expanded ? <ChevronUp size={15} /> : <Settings2 size={15} />}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={isPending}
            className="rounded-lg p-1.5 text-charcoal-400 transition hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
            title="Hapus akun"
            aria-label={`Hapus ${connection.label}`}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {state.status !== "idle" && state.message && (
        <p
          className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
            state.status === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {state.message}
        </p>
      )}

      {connection.statusMessage && connection.status !== "CONNECTED" && (
        <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-charcoal-400">
          {connection.statusMessage}
        </p>
      )}

      {expanded && (
        <ConnectionForm
          connection={connection}
          socialAccounts={socialAccounts}
          onDone={setState}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Hapus akun "${connection.label}"?`}
        description="Akun pengirim dihapus dan session gateway diputus. Riwayat campaign tetap tersimpan tanpa akun terkait."
        confirmLabel="Hapus Akun"
        pending={isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          startTransition(async () => {
            const result = await deleteBroadcastConnectionAction(connection.id);
            setConfirmDelete(false);
            onDeleted(
              result.message ?? (result.ok ? "Akun dihapus." : "Gagal menghapus."),
            );
          })
        }
      />
      <ConfirmDialog {...dialogProps} />
      {showMetaConnect && (
        <MetaConnectDialog
          connectionId={connection.id}
          onClose={() => {
            setShowMetaConnect(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/**
 * Daftar akun pengirim dikelompokkan per kanal.
 *
 * Pengelompokan ini penting: admin harus langsung tahu akun mana untuk
 * WhatsApp, mana untuk Email, dan mana untuk Instagram.
 */
export function SenderAccountsPanel({
  connections,
  socialAccounts,
  onLinkDevice,
  onNotice,
}: {
  connections: BroadcastConnection[];
  socialAccounts: BroadcastSocialAccount[];
  onLinkDevice: (connection: BroadcastConnection) => void;
  onNotice: (message: string) => void;
}) {
  const grouped = useMemo(() => {
    const map = new Map<string, BroadcastConnection[]>();
    for (const connection of connections) {
      const bucket = map.get(connection.channel) ?? [];
      bucket.push(connection);
      map.set(connection.channel, bucket);
    }
    return [...map.entries()];
  }, [connections]);

  /*
   * Auto-buka dialog Meta setelah callback dari Meta.
   *
   * Callback Meta adalah navigasi penuh (redirect 303 dari domain Meta), jadi
   * state React di browser hilang. Tanpa ini admin harus klik lagi tombol
   * "Hubungkan Meta" padahal login-nya sudah berhasil.
   *
   * `connectionId` di query menentukan koneksi mana yang jadi tujuan —
   * backend memang mengirimkannya di redirect.
   */
  const searchParams = useSearchParams();
  const router = useRouter();
  const metaResultId = searchParams.get("metaResult");
  const metaConnected = searchParams.get("metaConnected");
  const metaError = searchParams.get("metaError");
  const metaConnectionId = searchParams.get("connectionId");

  const metaTarget = useMemo(() => {
    const metaConnections = connections.filter((connection) =>
      META_PROVIDERS.includes(connection.provider),
    );
    if (metaConnections.length === 0) return null;
    if (metaConnectionId) {
      return (
        metaConnections.find((connection) => connection.id === metaConnectionId) ??
        null
      );
    }
    // Tanpa `connectionId`, pakai koneksi Meta pertama — ini kasus admin
    // yang memulai login dari tombol global.
    return metaConnections[0];
  }, [connections, metaConnectionId]);

  const shouldOpenMetaDialog =
    (metaResultId !== null || metaConnected !== null || metaError !== null) &&
    metaTarget !== null;

  // Bersihkan query param setelah dibaca supaya refresh tak memunculkan
  // dialog yang sama berulang-ulang.
  const clearMetaParams = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("metaResult");
    params.delete("metaConnected");
    params.delete("metaError");
    params.delete("connectionId");
    const query = params.toString();
    router.replace(query ? `/admin/devices?${query}` : "/admin/devices");
    router.refresh();
  };

  if (grouped.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
        <p className="text-sm font-medium text-charcoal-100">
          Belum ada akun pengirim
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs text-charcoal-400">
          Tambahkan akun WhatsApp lewat pemindaian QR, atau akun Email/Telegram
          dari bagian {"Tambah akun manual"}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {grouped.map(([channel, list]) => (
        <section key={channel}>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-charcoal-300">
              {channel}
            </h3>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-charcoal-400">
              {list.length} akun
            </span>
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            {list.map((connection) => (
              <ConnectionCard
                key={connection.id}
                connection={connection}
                socialAccounts={socialAccounts}
                onLinkDevice={() => onLinkDevice(connection)}
                onDeleted={onNotice}
              />
            ))}
          </div>
        </section>
      ))}

      {shouldOpenMetaDialog && metaTarget && (
        <MetaConnectDialog
          connectionId={metaTarget.id}
          onClose={clearMetaParams}
        />
      )}
    </div>
  );
}

/**
 * Panel "+ Akun Manual" — membuat koneksi non-WhatsApp.
 *
 * Sengaja disembunyikan di balik `<details>`: mayoría admin hanya butuh
 * WhatsApp, dan form panjang ini挡住 fokus.
 */
export function AddConnectionPanel({
  socialAccounts,
}: {
  socialAccounts: BroadcastSocialAccount[];
}) {
  const [channel, setChannel] = useState<string>("EMAIL");
  const [provider, setProvider] = useState<string>("EMAIL_SMTP");
  // Kunci akun untuk koneksi baru.
  //
  // Nilai di sini TIDAK boleh dihitung saat render karena `Date.now()` adalah
  // fungsi impurity — memanggilnya saat render membuat hasil render tidak
  // stabil. Kunci yang benar-benar dikirim ke server dibuat ulang saat
  // admin menekan tombol simpan (lihat `handleSubmit`), sehingga setiap
  // koneksi baru tetap mendapat kunci yang unik.
  const [accountKey, setAccountKey] = useState<string>("");
  const [state, setState] = useState<BroadcastActionState>(initialState);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (formData: FormData) => {
    // Kunci akun dibuat saat submit supaya setiap koneksi baru mendapat
    // kunci unik (database punya batas unik pada channel + accountKey).
    // Pembuatan dilakukan di event handler, bukan saat render, agar
    // `Date.now()` tidak dipanggil di jalur render.
    const freshAccountKey = `${channel.toLowerCase()}-${Date.now()}`;
    setAccountKey(freshAccountKey);
    formData.set("accountKey", freshAccountKey);

    startTransition(async () => {
      // Server action bisa dipanggil langsung sebagai fungsi biasa —
      // argumen pertama adalah state sebelumnya (dipakai `useActionState`),
      // di sini tidak relevan sehingga dikirim state idle.
      const result = await createBroadcastConnectionAction(initialState, formData);
      setState(result);
    });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmit(new FormData(event.currentTarget));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="channel" value={channel} />
      <input type="hidden" name="provider" value={provider} />

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Kanal</span>
          <select
            value={channel}
            onChange={(event) => {
              const next = event.target.value;
              setChannel(next);
              const options: Record<string, string> = {
                EMAIL: "EMAIL_SMTP",
                TELEGRAM: "TELEGRAM_BOT",
                WHATSAPP: "WHATSAPP_OPENWA",
                INSTAGRAM: "INSTAGRAM_PRIVATE_API",
                THREADS: "THREADS_API",
                FACEBOOK: "FACEBOOK_META",
              };
              setProvider(options[next] ?? "EMAIL_SMTP");
            }}
            className="w-full rounded-xl border border-white/10 bg-charcoal-900 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          >
            <option value="EMAIL">Email</option>
            <option value="TELEGRAM">Telegram</option>
            <option value="INSTAGRAM">Instagram</option>
            <option value="THREADS">Threads</option>
            <option value="FACEBOOK">Facebook</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">Provider</span>
          <input
            readOnly
            value={PROVIDER_LABELS[provider as BroadcastProvider] ?? provider}
            className="w-full rounded-xl border border-white/10 bg-charcoal-800/60 px-3.5 py-2.5 text-sm text-charcoal-300"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">
            Nama akun
          </span>
          <input
            name="label"
            required
            minLength={2}
            placeholder="mis. Email Promosi"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs text-charcoal-400">
            Identitas pengirim
          </span>
          <input
            name="senderIdentity"
            placeholder="nomor / username"
            className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 px-3.5 py-2.5 text-sm text-charcoal-100 focus:border-desert-400/40 focus:outline-none"
          />
        </label>
      </div>

      {provider === "INSTAGRAM_PRIVATE_API" || provider === "THREADS_API" ? (
        <label className="block max-w-md">
          <span className="mb-1.5 block text-xs text-charcoal-400">
            Akun media sosial yang mempublikasikan
          </span>
          <SocialAccountSelect
            socialAccounts={socialAccounts}
            platform={provider === "THREADS_API" ? "THREADS" : "INSTAGRAM"}
          />
        </label>
      ) : null}

      <input type="hidden" name="accountKey" value={accountKey} />

      {state.status !== "idle" && state.message && (
        <p
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            state.status === "success"
              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              : "border-red-400/25 bg-red-500/10 text-red-200"
          }`}
        >
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-desert-200 transition hover:bg-desert-400/25 disabled:opacity-50"
        >
          {isPending ? "Menyimpan..." : "Tambah akun"}
        </button>
        <p className="text-[11px] text-charcoal-500">
          {PROVIDER_HINTS[provider as BroadcastProvider]}
        </p>
      </div>
    </form>
  );
}

export { Unplug };
