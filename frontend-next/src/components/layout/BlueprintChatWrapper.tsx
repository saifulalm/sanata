/**
 * Pembungkus Widget Chat AI
 *
 * Widget ini HANYA muncul bila dua syarat sekaligus terpenuhi:
 * 1. CMS setting "blueprint_chat_enabled" = "true"
 * 2. Layanan AI di backend sudah dikonfigurasi (kunci API terpasang)
 *
 * Bila salah satu tidak terpenuhi, komponen ini mengembalikan null sehingga
 * tidak ada tombol mengambang sama sekali.
 *
 * Widget ini juga menerima daftar kontak WhatsApp. Tujuannya: hanya ada
 * SATU tombol mengambang di pojok kanan bawah. Ketika asisten AI aktif,
 * tombol WhatsApp tidak berdiri sendiri, melainkan menjadi bagian dari
 * panel asisten.
 */

"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";

// The actual BlueprintChatWidget component - dynamically loaded
const BlueprintChatWidget = dynamic(
  () => import("./BlueprintChatWidget").then((mod) => mod.BlueprintChatWidget),
  {
    ssr: false,
    loading: () => null,
  }
);

/** Kontak WhatsApp yang bisa dihubungi dari panel asisten. */
export interface BlueprintChatContact {
  id: string;
  name: string;
  role: string | null;
  phone: string;
  hours: string | null;
}

interface BlueprintChatWrapperProps {
  enabled?: boolean;
  accentColor?: string;
  defaultOpen?: boolean;
  contacts?: BlueprintChatContact[];
}

/**
 * BlueprintChatWrapper
 *
 * Returns null if:
 * - CMS setting is false
 * - Layanan AI di backend belum dikonfigurasi
 * - API status check fails
 *
 * Returns BlueprintChatWidget only when both conditions are met
 */
export function BlueprintChatWrapper({
  enabled: cmsEnabled = false,
  accentColor = "#C9AD82",
  defaultOpen = false,
  contacts = [],
}: BlueprintChatWrapperProps) {
  // Start with null (not rendering anything)
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    // If CMS setting is false, never show
    if (!cmsEnabled) {
      queueMicrotask(() => {
        setShouldRender(false);
      });
      return;
    }

    // Pastikan layanan AI di backend siap sebelum menampilkan widget
    const checkAPI = async () => {
      try {
        const response = await fetch("/api/ai/status");
        const data = await response.json();

        const apiEnabled = data?.data?.enabled === true;

        // Only show if BOTH are true
        setShouldRender(cmsEnabled && apiEnabled);
      } catch {
        setShouldRender(false);
      }
    };

    // Pengecekan status AI dijalankan lewat microtask supaya penulisan
    // state tidak terjadi sinkron di body effect (cascading render).
    queueMicrotask(() => {
      void checkAPI();
    });
  }, [cmsEnabled]);

  // Return null = renders nothing, widget won't appear
  if (!shouldRender) {
    return null;
  }

  // Only render the actual widget when conditions are met
  return (
    <BlueprintChatWidget
      enabled={true}
      accentColor={accentColor}
      defaultOpen={defaultOpen}
      contacts={contacts}
    />
  );
}

export default BlueprintChatWrapper;
