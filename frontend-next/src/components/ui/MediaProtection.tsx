"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldAlert } from "lucide-react";

/**
 * MediaProtection — proteksi media publik SANATA.
 *
 * Dipasang di (public)/layout sehingga menjangkau SEMUA gambar di situs publik,
 * termasuk gambar mentah dari CMS di dalam artikel (dangerouslySetInnerHTML)
 * yang tidak bisa dijangkau wrapper React per-per-image.
 *
 * Yang diblokir + diberi peringatan:
 * - Klik kanan pada gambar (contextmenu)
 * - Menyeret gambar keluar halaman (dragstart)
 * - Menekan lama pada gambar saat sentuh (peringatan; menu native iOS
 *   dicegah CSS -webkit-touch-callout di globals.css)
 * - Pintasan simpan/cetak: Ctrl/Cmd + S / P / U, tombol PrintScreen
 * - Ctrl/Cmd + C saat seleksi memuat gambar (copy gambar)
 *
 * CATATAN: proteksi client-side TIDAK bisa 100% mencegah screenshot,
 * DevTools, atau unduhan via curl. Ini penghalang + peringatan, bukan
 * enkripsi.
 *
 * Lapisan yang MENJAGA benar-benar ada di server (lihat
 * `backend/src/lib/mediaProtection.ts`):
 * - berkas yang DISIMPAN & ditampilkan di website/Pustaka Media tetap
 *   BERSIH (tanpa watermark) — supaya tampilannya rapi dan enak dilihat,
 * - watermark brand justru dicap ke piksel tepat saat berkas DIUNDUH,
 * - gambar diperkecil ke lebar maksimum,
 * - metadata EXIF/GPS dibuang,
 * - permintaan lintas situs ditolak (anti-hotlink),
 * - header anti-indeks mesin pencari.
 *
 * Komponen ini tetap dipertahankan sebagai lapis pertama: ia mencegah
 * pengunduhan yang tidak sengaja (klik-kanan, seret, simpan) dengan biaya
 * yang jauh lebih rendah daripada mengunduh lewat DevTools.
 */

const WARNING =
  "Konten ini dilindungi. Foto & materi situs SANATA tidak boleh disimpan atau disalin tanpa izin.";

interface ToastState {
  message: string;
  id: number;
}

export function MediaProtection() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const lastToastRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    const now = Date.now();
    // Throttle supaya tidak membanjiri layar saat pengguna nekat berulang kali.
    if (now - lastToastRef.current < 1500) return;
    lastToastRef.current = now;
    setToast({ message, id: now });
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    const isMediaTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest("img, picture, canvas, video, [data-protected-media]"));

    // 1. Klik kanan pada gambar → blokir + peringatan (teks biasa tetap boleh).
    const onContextMenu = (e: MouseEvent) => {
      if (!isMediaTarget(e.target)) return;
      e.preventDefault();
      showToast(WARNING);
    };

    // 2. Seret gambar ke luar halaman → blokir + peringatan.
    const onDragStart = (e: DragEvent) => {
      if (!isMediaTarget(e.target)) return;
      e.preventDefault();
      showToast("Menyeret foto keluar halaman tidak diizinkan. Konten SANATA dilindungi.");
    };

    // 3. Seleksi drag pada gambar → blokir.
    const onSelectStart = (e: Event) => {
      if (isMediaTarget(e.target)) e.preventDefault();
    };

    // 4. Tekan lama (sentuh) pada gambar → peringatan; menu native iOS
    //    dicegah oleh CSS -webkit-touch-callout di globals.css.
    const onTouchStart = (e: TouchEvent) => {
      if (!isMediaTarget(e.target)) return;
      if (longPressRef.current) clearTimeout(longPressRef.current);
      longPressRef.current = setTimeout(() => {
        showToast("Tekan lama untuk menyimpan foto tidak diizinkan. Konten SANATA dilindungi.");
      }, 550);
    };
    const cancelLongPress = () => {
      if (longPressRef.current) clearTimeout(longPressRef.current);
    };

    // 5. Pintasan simpan/cetak sumber halaman → blokir + peringatan.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        showToast(WARNING);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (["s", "p", "u"].includes(key)) {
        e.preventDefault();
        showToast(
          key === "p"
            ? "Mencetak halaman ini tidak diizinkan. Konten SANATA dilindungi."
            : "Menyimpan halaman ini tidak diizinkan. Konten SANATA dilindungi."
        );
        return;
      }
      // Ctrl/Cmd + C hanya diblokir bila seleksi memuat gambar; teks artikel
      // tetap boleh disalin agar aksesibel.
      if (key === "c") {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const fragment = selection.getRangeAt(0).cloneContents();
          if (fragment.querySelector("img")) {
            e.preventDefault();
            showToast("Menyalin foto tidak diizinkan. Konten SANATA dilindungi.");
          }
        }
      }
    };

    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("dragstart", onDragStart, true);
    document.addEventListener("selectstart", onSelectStart, true);
    document.addEventListener("touchstart", onTouchStart, true);
    document.addEventListener("touchend", cancelLongPress, true);
    document.addEventListener("touchmove", cancelLongPress, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("dragstart", onDragStart, true);
      document.removeEventListener("selectstart", onSelectStart, true);
      document.removeEventListener("touchstart", onTouchStart, true);
      document.removeEventListener("touchend", cancelLongPress, true);
      document.removeEventListener("touchmove", cancelLongPress, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (longPressRef.current) clearTimeout(longPressRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [showToast]);

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: -16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 400, damping: 28 }}
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-5 z-[100] w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2"
        >
          <div className="rounded-2xl border border-desert-400/40 bg-charcoal-900/95 px-4 py-3 shadow-[0_18px_50px_rgba(6,8,9,0.55)] backdrop-blur-xl">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-desert-400/30 bg-desert-500/15">
                <ShieldAlert size={16} className="text-desert-400" />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-desert-400/80">
                  Akses Dilindungi
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-200">{toast.message}</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default MediaProtection;