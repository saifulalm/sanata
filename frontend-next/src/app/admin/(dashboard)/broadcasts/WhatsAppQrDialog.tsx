"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  Keyboard,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  Smartphone,
  X,
} from "lucide-react";
import {
  disconnectBroadcastConnectionSessionAction,
  getBroadcastConnectionSessionAction,
  quickConnectWhatsAppAction,
  refreshBroadcastConnectionQrAction,
  requestWhatsAppPairingCodeAction,
  startBroadcastConnectionSessionAction,
} from "./actions";
import type { BroadcastConnection, BroadcastConnectionSession } from "@/lib/adminResources";

/**
 * Jeda polling status session.
 *
 * Cukup cepat supaya admin langsung tahu QR berhasil dipindai, cukup
 * lambat supaya tidak membanjiri gateway saat dialog dibiarkan terbuka.
 */
const POLL_MS = 2500;

export type WhatsAppDialogTarget =
  | { mode: "new" }
  | { mode: "existing"; connection: BroadcastConnection };

type TabKey = "qr" | "pairing";

const STEP_HINTS = [
  "Buka WhatsApp di ponsel yang akan dipakai mengirim.",
  "Ketuk Menu (⋮) atau Pengaturan › Perangkat Tertaut.",
  "Ketuk Tautkan Perangkat, lalu arahkan kamera ke QR di layar ini.",
];

/**
 * Metadata tampilan per status session.
 *
 * Admin harus selalu tahu keadaan sebenarnya — bukan spinner yang berputar
 * tanpa penjelasan.
 */
const STATE_META: Record<string, { label: string; tone: string; hint: string }> = {
  QR_READY: {
    label: "Menunggu pemindaian",
    tone: "text-desert-200",
    hint: "Pindai QR ini dari WhatsApp di ponsel.",
  },
  PAIRING: {
    label: "Menunggu kode pairing",
    tone: "text-emerald-200",
    hint: "Masukkan kode pairing di WhatsApp › Perangkat Tertaut.",
  },
  CONNECTED: {
    label: "Terhubung",
    tone: "text-emerald-200",
    hint: "Perangkat siap dipakai untuk mengirim pesan.",
  },
  DISCONNECTED: {
    label: "Terputus",
    tone: "text-charcoal-300",
    hint: "Belum tertaut. Minta QR baru untuk menautkan.",
  },
  ERROR: {
    label: "Gagal",
    tone: "text-red-200",
    hint: "Terjadi kesalahan. Coba lagi atau periksa log gateway.",
  },
  UNKNOWN: {
    label: "Belum diketahui",
    tone: "text-charcoal-300",
    hint: "Status session belum tersedia.",
  },
};

function secondsLeft(expiresAt: string | null, now: number) {
  if (!expiresAt) return null;
  const diff = Math.round((new Date(expiresAt).getTime() - now) / 1000);
  return diff > 0 ? diff : 0;
}

export function WhatsAppQrDialog({
  target,
  onClose,
}: {
  target: WhatsAppDialogTarget;
  onClose: () => void;
}) {
  const isExisting = target.mode === "existing";
  const [connectionId, setConnectionId] = useState<string | null>(
    isExisting ? target.connection.id : null
  );
  const [session, setSession] = useState<BroadcastConnectionSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pairingPhone, setPairingPhone] = useState("");
  const [tab, setTab] = useState<TabKey>("qr");
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  // Mencegah beberapa permintaan refresh berjalan bersamaan saat QR kedaluwarsa.
  const refreshingRef = useRef(false);

  const connected = session?.state === "CONNECTED";
  const remaining = secondsLeft(session?.qrExpiresAt ?? null, now);
  const stateMeta = useMemo(() => {
    // Saat tab pairing aktif dan kode sudah terbit, tampilkan status pairing
    // — bukan "menunggu pemindaian". Admin harus tahu langkah mana yang
    // sedang diaunggu darinya.
    if (tab === "pairing" && session?.pairingCode) {
      return STATE_META.PAIRING;
    }
    return STATE_META[session?.state ?? "UNKNOWN"] ?? STATE_META.UNKNOWN;
  }, [session?.state, session?.pairingCode, tab]);

  const loadStatus = useCallback(async (id: string) => {
    const result = await getBroadcastConnectionSessionAction(id);
    if (!result.data) {
      if (result.message) setError(result.message);
      return;
    }

    const next = result.data;

    // Backend menyalakan engine OpenWA di latar. Selama sesi belum ada
    // di gateway, status masih "terputus" — itu bukan kegagalan, cuma belum
    // siap. Jangan turunkan status yang sedang "menyiapkan" jadi "terputus",
    // cukup tunggu sampai QR benar-benar terbit.
    const preparing =
      next.state === "DISCONNECTED" &&
      !next.qrCodeDataUrl &&
      !next.pairingCode &&
      session?.state === "QR_READY" &&
      !session?.qrCodeDataUrl;

    if (preparing) return;

    setSession(next);
  }, [session?.state, session?.qrCodeDataUrl]);

  const refreshQr = useCallback(async (id: string) => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    try {
      const result = await refreshBroadcastConnectionQrAction(id);
      if (result.data) setSession(result.data);
      if (!result.ok && result.message) setError(result.message);
      else setError(null);
    } finally {
      refreshingRef.current = false;
    }
  }, []);

  // Akun yang sudah ada: langsung minta session supaya QR muncul tanpa klik lagi.
  useEffect(() => {
    if (!isExisting) return;
    const id = target.connection.id;
    startTransition(async () => {
      const result = await startBroadcastConnectionSessionAction(id);
      if (result.data) setSession(result.data);
      else if (result.message) setError(result.message);
    });
  }, [isExisting, target]);

  // Polling status + jam untuk hitung mundur QR.
  useEffect(() => {
    if (!connectionId || connected) return;

    // Poll pertama langsung jalan supaya QR tidak perlu menunggu 2,5 detik
    // penuh setelah perangkat dibuat.
    //
    // Pemanggilan dibungkus IIFE async supaya penulisan state (`setSession`)
    // terjadi di microtask, bukan langsung di body efek. Menulis state
    // secara sinkron di dalam efek memicu render berantai.
    void (async () => {
      await loadStatus(connectionId);
    })();

    const poll = setInterval(() => void loadStatus(connectionId), POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [connectionId, connected, loadStatus]);

  // QR tidak perlu di-refresh manual dari sisi peramban.
  //
  // OpenWA sudah merotasi QR-nya sendiri (tiap ±20 detik) dan gateway pun
  // menyambung ulang engine ketika ref QR habis. Kalau peramban ikut
  // memanggil endpoint refresh, sesi bisa dibutakan ulang di tengah admin
  // sedang memindai — jadi frontend hanya mem-TAMPILKAN QR terbaru dari
  // polling.
  //
  // `remaining` sengaja tidak dipakai sebagai pemicu aksi: nilai itu hanya
  // panduan tampilan hitung mundur.

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function handleCreate(formData: FormData) {
    const label = String(formData.get("label") ?? "").trim();
    if (label.length < 2) {
      setError("Nama perangkat minimal 2 karakter.");
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await quickConnectWhatsAppAction({
        label,
        senderIdentity: String(formData.get("senderIdentity") ?? ""),
        isPrimary: formData.get("isPrimary") === "on",
      });

      if (!result.ok) {
        setError(result.message ?? "Gagal membuat perangkat WhatsApp.");
        return;
      }

      setConnectionId(result.connectionId ?? null);

      if (result.data) {
        setSession(result.data);
      } else {
        // Backend menyalakan engine OpenWA di latar supaya request cepat.
        // QR belum terbit — tampilkan status "menyiapkan" dan biarkan
        // polling mengambil QR begitu OpenWA menerbitkannya.
        setSession({
          connectionId: result.connectionId ?? "",
          provider: "WHATSAPP_OPENWA",
          sessionKey: result.connectionId ?? "",
          state: "QR_READY",
          qrCodeDataUrl: null,
          qrCodeText: null,
          pairingCode: null,
          phoneNumber: null,
          displayName: null,
          message: "Menyiapkan sesi WhatsApp. Tunggu sebentar...",
          canScanQr: false,
          qrExpiresAt: null,
          lastSyncedAt: new Date().toISOString(),
        });
      }

      setNotice(result.message ?? null);
    });
  }

  function handlePairingCode() {
    if (!connectionId) return;
    const phone = pairingPhone.replace(/\D/g, "");
    if (phone.length < 8) {
      setError("Isi nomor WhatsApp lengkap, contoh 6281234567890.");
      return;
    }

    setError(null);
    setTab("pairing");
    startTransition(async () => {
      const result = await requestWhatsAppPairingCodeAction(connectionId, phone);
      if (result.data) setSession(result.data);
      if (!result.ok) setError(result.message ?? "Gagal meminta kode pairing.");
    });
  }

  /** Salin kode pairing ke clipboard — admin sering butuh menyalin manual. */
  async function handleCopyPairing() {
    const code = session?.pairingCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Browser menolak akses clipboard. Catat manual kode di layar.");
    }
  }

  /** Unduh QR sebagai PNG — berguna saat admin mau memindai dari laptop lain. */
  function handleDownloadQr() {
    const src = session?.qrCodeDataUrl;
    if (!src) return;
    const link = document.createElement("a");
    link.href = src;
    link.download = `whatsapp-qr-${session.sessionKey}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /** Putuskan perangkat dari WhatsApp tanpa menghapus koneksinya. */
  function handleDisconnect() {
    if (!connectionId) return;
    startTransition(async () => {
      const result = await disconnectBroadcastConnectionSessionAction(connectionId);
      if (result.data) setSession(result.data);
      if (!result.ok) setError(result.message ?? "Gagal memutus perangkat.");
      else setNotice("Perangkat diputus dari WhatsApp.");
    });
  }

  const heading = isExisting
    ? `Tautkan ulang ${target.connection.label}`
    : "Hubungkan WhatsApp";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#020617]/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[1.9rem] border border-white/10 bg-[#081421]/95 p-6 shadow-[0_40px_120px_rgba(0,0,0,0.45)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-3 text-emerald-200">
              <Smartphone size={20} />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white">{heading}</h2>
              <p className="text-sm text-charcoal-400">
                Beri nama perangkat, lalu pindai QR atau pakai kode pairing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-charcoal-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <p className="mt-4 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </p>
        )}
        {notice && !error && (
          <p className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </p>
        )}

        {!connectionId ? (
          <form
            action={handleCreate}
            className="mt-6 space-y-4"
          >
            <label className="block">
              <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
                Nama Perangkat
              </span>
              <input
                name="label"
                required
                autoFocus
                placeholder="contoh: WA Marketing 1"
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white focus:border-desert-400/40 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs uppercase tracking-[0.16em] text-charcoal-500">
                Nomor WhatsApp (opsional)
              </span>
              <input
                name="senderIdentity"
                inputMode="numeric"
                placeholder="6281234567890"
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-white focus:border-desert-400/40 focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-charcoal-200">
              <input type="checkbox" name="isPrimary" className="h-4 w-4 rounded border-white/20 bg-transparent" />
              Jadikan pengirim WhatsApp utama
            </label>

            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <p className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
                Cara kerja
              </p>
              <p className="mt-1.5 text-sm text-charcoal-300">
                Gateway WhatsApp berjalan di dalam server ini. Tidak ada URL
                gateway atau API key yang perlu diisi — cukup beri nama
                perangkat, lalu pindai QR yang muncul.
              </p>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-6 py-3 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-100 disabled:opacity-60"
            >
              {isPending ? <Loader2 size={15} className="animate-spin" /> : <QrCode size={15} />}
              {isPending ? "Menyiapkan..." : "Tampilkan QR"}
            </button>
          </form>
        ) : connected ? (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-[1.6rem] border border-emerald-300/20 bg-emerald-400/[0.06] px-6 py-10 text-center">
            <CheckCircle2 size={44} className="text-emerald-300" />
            <p className="text-lg font-semibold text-white">WhatsApp tertaut</p>
            <p className="text-sm text-charcoal-300">
              {session?.displayName ?? "Perangkat"} · {session?.phoneNumber ?? "nomor tersembunyi"}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-300 hover:text-white disabled:opacity-60"
              >
                {isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <LogOut size={14} />
                )}
                Putuskan Perangkat
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-6 py-2.5 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-100"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,280px),1fr]">
            <div>
              {/* Tab: pindai QR atau pakai kode pairing 8 karakter. */}
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
                <button
                  type="button"
                  onClick={() => setTab("qr")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                    tab === "qr"
                      ? "bg-desert-400/20 text-desert-100"
                      : "text-charcoal-400 hover:text-white"
                  }`}
                >
                  <QrCode size={13} />
                  Pindai QR
                </button>
                <button
                  type="button"
                  onClick={() => setTab("pairing")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold uppercase tracking-[0.14em] transition ${
                    tab === "pairing"
                      ? "bg-desert-400/20 text-desert-100"
                      : "text-charcoal-400 hover:text-white"
                  }`}
                >
                  <Keyboard size={13} />
                  Kode Pairing
                </button>
              </div>

              {tab === "qr" ? (
                <>
                  {session?.qrCodeDataUrl ? (
                    <div className="rounded-[1.5rem] border border-white/10 bg-white p-3">
                      {/* QR wajib berlatar putih agar modul pemindai bisa membacanya.
                          Sumbernya data URL dari server, jadi <img> biasa dipakai
                          (next/image tidak memoptimasi data URL). */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={session.qrCodeDataUrl}
                        alt="QR pairing WhatsApp"
                        width={512}
                        height={512}
                        className="mx-auto h-[236px] w-[236px] object-contain"
                      />
                    </div>
                  ) : (
                    <div className="flex h-[260px] flex-col items-center justify-center gap-3 rounded-[1.5rem] border border-dashed border-white/12 bg-white/[0.03] px-6 text-center text-xs text-charcoal-400">
                      <Loader2 size={22} className="animate-spin text-desert-200" />
                      Menunggu QR dari gateway...
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-charcoal-400">
                    <span>
                      {remaining !== null && remaining > 0
                        ? `QR berlaku ${remaining} detik`
                        : "Menunggu QR baru dari gateway..."}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!session?.qrCodeDataUrl}
                        onClick={handleDownloadQr}
                        aria-label="Unduh QR"
                        title="Unduh QR sebagai PNG"
                        className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-charcoal-300 hover:text-white disabled:opacity-40"
                      >
                        <Download size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => connectionId && void refreshQr(connectionId)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-semibold uppercase tracking-[0.16em] text-white disabled:opacity-60"
                      >
                        <RefreshCw size={12} />
                        QR baru
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.03] p-4">
                  {session?.pairingCode ? (
                    <>
                      <p className="text-center text-[11px] uppercase tracking-[0.18em] text-charcoal-500">
                        Kode pairing Anda
                      </p>
                      <p className="mt-2 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-3 text-center font-mono text-2xl tracking-[0.28em] text-emerald-100">
                        {session.pairingCode}
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyPairing}
                        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-white hover:bg-white/[0.08]"
                      >
                        {copied ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                        {copied ? "Tersalin" : "Salin kode"}
                      </button>
                      <p className="mt-3 text-[11px] leading-relaxed text-charcoal-400">
                        Di WhatsApp: Perangkat Tertaut › Tautkan dengan nomor
                        telepon › masukkan kode di atas.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
                        Nomor WhatsApp
                      </p>
                      <input
                        value={pairingPhone}
                        onChange={(event) => setPairingPhone(event.target.value)}
                        inputMode="numeric"
                        placeholder="6281234567890"
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white focus:border-desert-400/40 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handlePairingCode}
                        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-desert-400/30 bg-desert-400/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-desert-200 disabled:opacity-60"
                      >
                        {isPending ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Keyboard size={13} />
                        )}
                        Minta kode pairing
                      </button>
                      <p className="mt-3 text-[11px] leading-relaxed text-charcoal-400">
                        Cara ini paling mudah kalau panel admin dibuka di ponsel
                        yang sama dengan WhatsApp.
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-5">
              {/* Status session — selalu terlihat supaya admin tahu keadaan sebenarnya. */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs uppercase tracking-[0.16em] text-charcoal-500">
                    Status perangkat
                  </p>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ${stateMeta.tone}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        connected
                          ? "bg-emerald-400"
                          : session?.state === "ERROR"
                            ? "bg-red-400"
                            : "bg-desert-300"
                      }`}
                    />
                    {stateMeta.label}
                  </span>
                </div>
                <p className="mt-2 text-sm text-charcoal-300">{stateMeta.hint}</p>
                {session?.message && (
                  <p className="mt-1 text-[11px] text-charcoal-500">{session.message}</p>
                )}
                {session?.phoneNumber && (
                  <p className="mt-1 text-[11px] text-charcoal-500">
                    Nomor: {session.phoneNumber}
                    {session.displayName ? ` · ${session.displayName}` : ""}
                  </p>
                )}
              </div>

              <ol className="space-y-2.5">
                {STEP_HINTS.map((hint, index) => (
                  <li key={hint} className="flex gap-3 text-sm text-charcoal-300">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-desert-400/25 bg-desert-400/10 text-[11px] font-semibold text-desert-200">
                      {index + 1}
                    </span>
                    {hint}
                  </li>
                ))}
              </ol>

              <div className="flex flex-wrap items-center gap-2 text-xs text-charcoal-500">
                <Loader2 size={13} className="animate-spin text-desert-200" />
                Memantau status setiap {POLL_MS / 1000} detik · status sekarang:{" "}
                <span className="text-charcoal-300">
                  {session?.state.replaceAll("_", " ") ?? "MEMUAT"}
                </span>
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-400 hover:text-white disabled:opacity-50"
              >
                <LogOut size={13} />
                Putuskan Perangkat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
