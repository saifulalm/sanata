import { collection, getSiteContent, setting } from "@/lib/siteContent";
import { mediaSrc } from "@/lib/media";
import {
  WhatsAppWidget,
  type WhatsAppAgent,
  type WhatsAppWidgetConfig,
} from "@/components/layout/WhatsAppWidget";
import type { KnowledgeEntry } from "@/lib/whatsappAssistant";

/**
 * Pembungkus server untuk widget WhatsApp: membaca seluruh konfigurasi dari
 * CMS lalu menyerahkannya ke komponen klien.
 *
 * Semua yang tampil bisa diubah admin tanpa menyentuh kode — nomor, daftar
 * agen, sapaan, balasan cepat, jam layanan, dan saklar form prospek.
 */

function boolSetting(value: string, fallback: boolean): boolean {
  const normalized = value.trim().toLowerCase();
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  return fallback;
}

/** "08:30" → 510 menit. Nilai tak terbaca dikembalikan sebagai `fallback`. */
function parseClock(value: string, fallback: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return fallback;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return fallback;
  return hours * 60 + minutes;
}

function parseDays(value: string): number[] {
  const days = value
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return [...new Set(days)];
}

/** Blueprint Chat Widget configuration */
export interface BlueprintConfig {
  enabled: boolean;
  accentColor: string;
}

/**
 * Satu titik kontak WhatsApp untuk pengunjung.
 *
 * Dipakai juga oleh widget asisten AI: ketika AI aktif, hanya ada **satu**
 * tombol mengambang di pojok kanan bawah, dan dari sana pengunjung bisa
 * tetap تواصل ke tim lewat WhatsApp. Dua tombol yang saling tumpang tindih
 * membuat pengunjung ragu dan menutup keduanya.
 */
export interface WhatsAppContact {
  id: string;
  name: string;
  role: string | null;
  phone: string;
  hours: string | null;
}

/**
 * Daftar kontak WhatsApp hasil konfigurasi CMS.
 *
 * Agen dari CMS lebih diutamakan; nomor tunggal di Pengaturan Kontak menjadi
 * cadangan supaya situs yang belum mengisi daftar agen tetap punya kontak.
 */
export async function getWhatsAppContacts(): Promise<WhatsAppContact[]> {
  const content = await getSiteContent();
  const fallbackNumber = setting(content, "contact.whatsapp").replace(/\D/g, "");

  const contacts: WhatsAppContact[] = collection(content, "whatsapp_agents")
    .map((item, index) => ({
      id: item.id,
      name: item.title ?? `Tim ${index + 1}`,
      role: item.subtitle,
      phone: (item.meta?.phone ?? "").replace(/\D/g, ""),
      hours: item.meta?.hours ?? null,
    }))
    .filter((contact) => contact.phone.length >= 8);

  if (contacts.length === 0 && fallbackNumber.length >= 8) {
    contacts.push({
      id: "default",
      name: setting(content, "site.company_name", "Sanata Construction"),
      role: null,
      phone: fallbackNumber,
      hours: null,
    });
  }

  return contacts;
}

/**
 * Data widget WhatsApp yang dibaca dari CMS.
 *
 * Dipisah dari komponen supaya `PublicChatWidget` bisa memutuskan sendiri
 * mana yang tampil (asisten AI atau WhatsApp) tanpa memuat CMS dua kali.
 */
export interface WhatsAppWidgetData {
  agents: WhatsAppAgent[];
  config: WhatsAppWidgetConfig;
  knowledge: KnowledgeEntry[];
}

/**
 * Baca seluruh data widget WhatsApp dari CMS.
 *
 * Mengembalikan `null` bila widget tidak boleh tampil — saklar CMS dimatikan
 * atau tidak ada satu pun nomor WhatsApp yang sah. Tombol yang membuka
 * WhatsApp kosong lebih buruk daripada tidak ada tombol.
 */
export async function getWhatsAppWidgetData(): Promise<WhatsAppWidgetData | null> {
  const content = await getSiteContent();

  const enabled = boolSetting(setting(content, "contact.whatsapp_float", "true"), true);
  if (!enabled) return null;

  const fallbackNumber = setting(content, "contact.whatsapp").replace(/\D/g, "");

  // Agen dari CMS lebih diutamakan; nomor tunggal di Pengaturan Kontak menjadi
  // cadangan supaya situs yang belum mengisi daftar agen tetap punya widget.
  const agents: WhatsAppAgent[] = collection(content, "whatsapp_agents")
    .map((item, index) => ({
      id: item.id,
      name: item.title ?? `Tim ${index + 1}`,
      role: item.subtitle,
      note: item.body,
      avatarUrl: item.imageUrl?.trim() ? mediaSrc(item.imageUrl.trim()) : null,
      phone: (item.meta?.phone ?? "").replace(/\D/g, ""),
      hours: item.meta?.hours ?? null,
      keywords: item.meta?.keywords ?? null,
    }))
    .filter((agent) => agent.phone.length >= 8);

  if (agents.length === 0 && fallbackNumber.length >= 8) {
    agents.push({
      id: "default",
      name: setting(content, "site.company_name", "Sanata Construction"),
      role: null,
      note: null,
      avatarUrl: null,
      phone: fallbackNumber,
      hours: null,
      keywords: null,
    });
  }

  // Tanpa satu pun nomor yang sah, widget tidak ditampilkan sama sekali.
  if (agents.length === 0) return null;

  const config: WhatsAppWidgetConfig = {
    label: setting(content, "contact.whatsapp_label", "Chat WhatsApp"),
    panelTitle: setting(content, "contact.whatsapp_panel_title", "Sanata Construction"),
    panelSubtitle: setting(
      content,
      "contact.whatsapp_panel_subtitle",
      "Biasanya membalas dalam beberapa menit"
    ),
    greeting: setting(
      content,
      "contact.whatsapp_greeting",
      "Halo! Ada yang bisa kami bantu soal rencana bangun atau renovasi Anda?"
    ),
    quickReplies: setting(content, "contact.whatsapp_quick_replies", "")
      .split("|")
      .map((reply) => reply.trim())
      .filter(Boolean),
    offlineNote: setting(
      content,
      "contact.whatsapp_offline_note",
      "Di luar jam kerja. Tinggalkan pesan — tim kami membalas pada hari kerja berikutnya."
    ),
    captureLead: boolSetting(setting(content, "contact.whatsapp_capture_lead", "true"), true),
    assistantEnabled: boolSetting(setting(content, "contact.whatsapp_assistant", "true"), true),
    assistantIntro: setting(
      content,
      "contact.whatsapp_assistant_intro",
      "Ketik pertanyaan Anda — saya coba jawab dari daftar pertanyaan umum lebih dulu."
    ),
    assistantMiss: setting(
      content,
      "contact.whatsapp_assistant_miss",
      "Saya belum punya jawaban untuk itu. Lanjutkan ke tim kami lewat WhatsApp, ya."
    ),
    openMinute: parseClock(setting(content, "contact.whatsapp_hours_start", "08:00"), 8 * 60),
    closeMinute: parseClock(setting(content, "contact.whatsapp_hours_end", "17:00"), 17 * 60),
    workDays: parseDays(setting(content, "contact.whatsapp_hours_days", "1,2,3,4,5")),
    utcOffsetHours: Number(setting(content, "contact.whatsapp_timezone_offset", "7")) || 7,
    defaultMessage: setting(
      content,
      "contact.whatsapp_message",
      "Halo Sanata Construction, saya ingin konsultasi proyek."
    ),
  };

  // Basis pengetahuan asisten memakai koleksi FAQ yang sudah dikelola admin,
  // jadi menambah jawaban baru cukup lewat menu FAQ — tidak perlu menyentuh
  // kode maupun mengelola prompt terpisah.
  const knowledge: KnowledgeEntry[] = collection(content, "faq")
    .filter((item) => item.title?.trim() && item.body?.trim())
    .map((item) => ({ id: item.id, question: item.title!, answer: item.body! }));

  return { agents, config, knowledge };
}

export async function WhatsAppFloat() {
  const data = await getWhatsAppWidgetData();
  if (!data) return null;

  return (
    <WhatsAppWidget
      agents={data.agents}
      config={data.config}
      knowledge={data.knowledge}
    />
  );
}

/**
 * Blueprint Chat Widget Configuration
 * Membaca pengaturan AI chatbot dari CMS
 * 
 * Default: disabled (WhatsApp is the primary widget)
 * Enable via CMS setting: blueprint_chat_enabled = "true"
 */
export async function getBlueprintConfig(): Promise<BlueprintConfig> {
  const content = await getSiteContent();
  
  return {
    enabled: boolSetting(setting(content, "blueprint_chat_enabled", "false"), false),
    accentColor: setting(content, "blueprint_chat_accent_color", "#67e8f9"),
  };
}
