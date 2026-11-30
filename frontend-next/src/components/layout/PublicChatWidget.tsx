"use client";

/**
 * Satu-satunya widget chat mengambang di situs publik.
 *
 * Sebelumnya ada dua tombol di pojok kanan bawah: WhatsApp dan asisten AI.
 * Keduanya `position: fixed` di kanan bawah, jadi saling menimpa dan
 * pengunjung bisa saja menutup keduanya — tidak ada cara yang jelas untuk
 * menghubungi tim.
 *
 * Widget ini menyelesaikan masalah itu dengan satu aturan sederhana:
 *
 * - Bila asisten AI siap dipakai (CMS mengaktifkan + layanan AI di backend
 *   punya kredensial), **asisten AI yang tampil**, dan kontak WhatsApp
 *   tersedia di dalam panelnya.
 * - Bila asisten AI tidak siap, **widget WhatsApp** yang tampil sendiri.
 *
 * Dengan begitu selalu ada tepat satu cara menghubungi Sanata, dan hanya
 * satu tombol di layar.
 */

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  WhatsAppWidget,
  type WhatsAppAgent,
  type WhatsAppWidgetConfig,
} from "@/components/layout/WhatsAppWidget";
import type { KnowledgeEntry } from "@/lib/whatsappAssistant";

const BlueprintChatWidget = dynamic(
  () => import("./BlueprintChatWidget").then((mod) => mod.BlueprintChatWidget),
  {
    ssr: false,
    loading: () => null,
  }
);

/** Kontak WhatsApp yang bisa dihubungi dari panel asisten AI. */
export interface PublicChatContact {
  id: string;
  name: string;
  role: string | null;
  phone: string;
  hours: string | null;
}

export function PublicChatWidget({
  aiEnabled,
  accentColor,
  contacts = [],
  whatsapp,
}: {
  /** Saklar CMS untuk asisten AI. */
  aiEnabled: boolean;
  accentColor: string;
  /** Kontak WhatsApp tim, dipakai di dalam panel asisten. */
  contacts?: PublicChatContact[];
  /**
   * Data widget WhatsApp dari CMS.
   *
   * `null` berarti tidak ada nomor WhatsApp yang sah. Dalam kasus itu
   * widget WhatsApp tidak boleh dirender sama sekali — tombol yang membuka
   * WhatsApp kosong lebih buruk daripada tidak ada tombol.
   */
  whatsapp: {
    agents: WhatsAppAgent[];
    config: WhatsAppWidgetConfig;
    knowledge: KnowledgeEntry[];
  } | null;
}) {
  // `null` = belum diketahui; `false` = asisten tidak bisa dipakai.
  const [aiReady, setAiReady] = useState<boolean | null>(null);

  useEffect(() => {
    if (!aiEnabled) {
      // Penulisan state lewat microtask supaya tidak terjadi cascading
      // render di body effect.
      queueMicrotask(() => {
        setAiReady(false);
      });
      return;
    }

    let cancelled = false;

    const check = async () => {
      try {
        const response = await fetch("/api/ai/status");
        const data = await response.json();
        if (!cancelled) setAiReady(data?.data?.enabled === true);
      } catch {
        if (!cancelled) setAiReady(false);
      }
    };

    check();
    return () => {
      cancelled = true;
    };
  }, [aiEnabled]);

  // Tanpa WhatsApp dan tanpa AI, tidak ada kanal chat sama sekali.
  if (!aiReady && !whatsapp) return null;

  // Selagi status AI belum diketahui, pakai widget WhatsApp yang statis supaya
  // pengunjung tidak pernah melihat layar kosong di pojok kanan bawah.
  // Kalau WhatsApp tidak tersedia, tunggu status AI selesai dicek.
  if (!aiReady) {
    if (!whatsapp) return null;
    return (
      <WhatsAppWidget
        agents={whatsapp.agents}
        config={whatsapp.config}
        knowledge={whatsapp.knowledge}
      />
    );
  }

  return (
    <BlueprintChatWidget
      enabled={true}
      accentColor={accentColor}
      contacts={contacts}
    />
  );
}

export default PublicChatWidget;
