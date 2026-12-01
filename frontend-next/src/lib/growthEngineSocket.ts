"use client";

/**
 * Koneksi Socket.IO khusus panel Growth Engine.
 *
 * Backend memancarkan progres scraping & broadcast ke room `growth-engine`
 * (`backend/src/lib/socket.ts` mendaftarkan handler `growth-engine:join`).
 * Tanpa room ini, admin hanya melihat data diam sampai menekan "Muat ulang"
 * secara manual — padahal kampanye bisa berjalan beberapa menit.
 *
 * Berbeda dengan `SocketContext` (portal klien) yang menyambung ke host
 * halaman, koneksi ini langsung menuju origin backend (`NEXT_PUBLIC_API_URL`
 * tanpa suffix `/api`). Alasannya: Next.js hanya mem-proxy path `/api/*`,
 * sedangkan handshake Socket.IO memakai `/socket.io/*` — kalau disambungkan
 * ke host Next.js, permintaannya tidak pernah sampai ke server Socket.IO.
 */

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ACCESS_COOKIE } from "@/lib/adminAuth";

/** Room Socket.IO untuk Growth Engine. */
export const GROWTH_ENGINE_ROOM = "growth-engine";

/** Event progres yang dipancarkan worker broadcast & social radar. */
export const GROWTH_ENGINE_PROGRESS_EVENT = "growth-engine:progress";

/** Bentuk payload event progres. */
export interface GrowthEngineProgress {
  /** Tahap: `campaign_started`, `campaign_finished`, `radar_job_started`, dll. */
  phase: string;
  campaignId?: string;
  title?: string;
  channels?: string[];
  status?: string;
  sent?: number;
  failed?: number;
  processed?: number;
  total?: number;
  channel?: string;
  target?: string;
  success?: boolean;
  postUrl?: string;
  keyword?: string;
  platforms?: string[];
  message?: string;
  /** Id pantauan proyek (untuk event `project-watch-*`). */
  watchId?: string;
  /** Nama pantauan proyek (untuk event `project-watch-*`). */
  watchName?: string;
  /** Jumlah signal baru yang ditemukan (untuk event `project-watch-*`). */
  signalCount?: number;
  /** Jumlah prospek baru yang dibuat (untuk event `project-watch-*`). */
  leadCount?: number;
}

/**
 * Ambil origin backend dari env API.
 *
 * `NEXT_PUBLIC_API_URL` bernilai `http://localhost:5000/api`, sedangkan
 * Socket.IO berada di root origin (`http://localhost:5000`).
 */
function resolveSocketOrigin(): string {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}

/**
 * Hook realtime untuk Growth Engine.
 *
 * Mengembalikan status koneksi supaya panel bisa menampilkan indikator
 * "terhubung" / "terputus", karena admin perlu tahu apakah progres yang
 * tampil masih hidup atau sudah berhenti menerima pembaruan.
 */
export function useGrowthEngineSocket(
  onProgress: (payload: GrowthEngineProgress) => void
): { isConnected: boolean } {
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  // Simpan callback di ref supaya perubahan fungsi tidak memicu reconnect.
  // Penugasan dilakukan di dalam effect — React melarang menulis nilai
  // ref saat render.
  const handlerRef = useRef(onProgress);
  useEffect(() => {
    handlerRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const match = document.cookie.match(new RegExp(ACCESS_COOKIE + "=([^;]+)"));
    const token = match ? match[1] : null;
    if (!token) return;

    const socket = io(resolveSocketOrigin(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      setIsConnected(true);
      socket.emit("growth-engine:join");
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("connect_error", () => {
      setIsConnected(false);
    });

    socket.on(
      GROWTH_ENGINE_PROGRESS_EVENT,
      (payload: GrowthEngineProgress) => {
        handlerRef.current(payload);
      }
    );

    socketRef.current = socket;

    return () => {
      socket.emit("growth-engine:leave");
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, []);

  return { isConnected };
}
