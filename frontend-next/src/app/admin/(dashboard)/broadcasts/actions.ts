"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type {
  BroadcastCampaignDeliveries,
  BroadcastChannel,
  BroadcastConnectionSession,
  BroadcastConnectionMode,
  BroadcastDeliveryStatus,
  BroadcastProvider,
  MetaPage,
} from "@/lib/adminResources";

export type BroadcastActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

function parseJsonConfig(raw: string) {
  if (!raw.trim()) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function parseNumber(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error("Nilai angka tidak valid.");
  }
  return parsed;
}

function readConnectionForm(formData: FormData) {
  return {
    channel: String(formData.get("channel") ?? "").trim() as BroadcastChannel,
    provider: String(formData.get("provider") ?? "").trim() as BroadcastProvider,
    mode: String(formData.get("mode") ?? "PRODUCTION").trim() as BroadcastConnectionMode,
    accountKey: String(formData.get("accountKey") ?? "").trim(),
    label: String(formData.get("label") ?? "").trim(),
    senderIdentity: String(formData.get("senderIdentity") ?? "").trim() || null,
    isEnabled: formData.get("isEnabled") === "on",
    isPrimary: formData.get("isPrimary") === "on",
    priority: parseNumber(formData.get("priority")),
    weight: parseNumber(formData.get("weight")),
    dailyLimit: parseNumber(formData.get("dailyLimit")),
    hourlyLimit: parseNumber(formData.get("hourlyLimit")),
    cooldownUntil: String(formData.get("cooldownUntil") ?? "").trim() || null,
    config: parseJsonConfig(String(formData.get("config") ?? "{}")),
    // Akun media sosial opensource — wajib untuk provider INSTAGRAM_PRIVATE_API
    // dan THREADS_API.
    socialAccountId: String(formData.get("socialAccountId") ?? "").trim() || null,
  };
}

export async function createBroadcastConnectionAction(
  _prev: BroadcastActionState,
  formData: FormData
): Promise<BroadcastActionState> {
  try {
    await adminFetch("/broadcasts/connections", {
      method: "POST",
      body: JSON.stringify(readConnectionForm(formData)),
    });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin/devices");
    return { status: "success", message: "Akun broadcast ditambahkan" };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { status: "error", message: "Format JSON konfigurasi tidak valid." };
    }
    return {
      status: "error",
      message: error instanceof AdminApiError ? error.message : "Gagal menambah akun broadcast",
    };
  }
}

export type WhatsAppConnectResult = {
  ok: boolean;
  connectionId?: string;
  data?: BroadcastConnectionSession;
  message?: string;
};

/**
 * Jalur cepat: buat akun WhatsApp OpenWA hanya dari nama perangkat, lalu
 * langsung kembalikan session (biasanya sudah berisi QR) untuk dipindai.
 *
 * Tidak ada URL gateway atau API key di sini — gateway OpenWA berdiri sendiri
 * proses backend.
 */
export async function quickConnectWhatsAppAction(
  input: { label: string; senderIdentity?: string; isPrimary?: boolean }
): Promise<WhatsAppConnectResult> {
  try {
    const result = await adminFetch<{
      data: { connection: { id: string }; session: BroadcastConnectionSession | null };
    }>("/broadcasts/connections/whatsapp/quick-connect", {
      method: "POST",
      body: JSON.stringify({
        label: input.label,
        senderIdentity: input.senderIdentity?.trim() || null,
        isPrimary: input.isPrimary ?? false,
      }),
    });
    revalidatePath("/admin/broadcasts");
    return {
      ok: true,
      connectionId: result.data.connection.id,
      data: result.data.session ?? undefined,
      message: "Perangkat WhatsApp dibuat. Pindai QR untuk menautkan.",
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal membuat perangkat WhatsApp",
    };
  }
}

export async function requestWhatsAppPairingCodeAction(
  id: string,
  phoneNumber: string
): Promise<{ ok: boolean; data?: BroadcastConnectionSession; message?: string }> {
  try {
    const result = await adminFetch<{ data: BroadcastConnectionSession }>(
      `/broadcasts/connections/${id}/session/pair`,
      { method: "POST", body: JSON.stringify({ phoneNumber }) }
    );
    revalidatePath("/admin/broadcasts");
    return { ok: true, data: result.data, message: "Kode pairing dibuat" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal meminta kode pairing",
    };
  }
}

export async function deleteBroadcastConnectionAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/connections/${id}`, { method: "DELETE" });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin/devices");
    return { ok: true, message: "Akun pengirim dihapus" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal menghapus akun pengirim",
    };
  }
}

/**
 * Mulai login Meta (Facebook Login) untuk satu koneksi pengirim.
 *
 * Mengembalikan URL Meta yang harus dibuka browser admin. Setelah admin
 * selesai masuk, Meta mengarahkan balik ke callback backend yang menyimpan
 * Page ID + Page Access Token — jadi admin tak perlu lagi menyalin token
 * dari Graph API Explorer secara manual.
 */
export async function startMetaOAuthAction(
  connectionId: string
): Promise<{ ok: boolean; url?: string; message?: string }> {
  try {
    const result = await adminFetch<{ data: { url: string } }>(
      `/social/meta/oauth/start?connectionId=${encodeURIComponent(connectionId)}`,
      { method: "GET" }
    );
    return { ok: true, url: result.data.url };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal membuka login Meta. Periksa App ID / App Secret di panel Kredensial.",
    };
  }
}

/**
 * Ambil daftar halaman hasil login Meta.
 *
 * Token TIDAK ikut dikembalikan — frontend hanya butuh id + nama halaman
 * supaya admin bisa memilih.
 */
export async function readMetaOAuthResultAction(
  resultId: string
): Promise<{ ok: boolean; pages?: MetaPage[]; message?: string }> {
  try {
    const result = await adminFetch<{ data: { pages: MetaPage[] } }>(
      `/social/meta/oauth/result/${encodeURIComponent(resultId)}`,
      { method: "GET" }
    );
    return { ok: true, pages: result.data.pages };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError ? error.message : "Gagal membaca hasil login Meta.",
    };
  }
}

/**
 * Tempelkan token hasil login Meta ke koneksi pengirim.
 */
export async function attachMetaOAuthAction(
  connectionId: string,
  resultId: string,
  pageId: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch("/social/meta/oauth/attach", {
      method: "POST",
      body: JSON.stringify({ connectionId, resultId, pageId }),
    });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin/devices");
    return { ok: true, message: "Token Meta tersimpan. Uji koneksi untuk memastikan." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError ? error.message : "Gagal menyimpan token Meta.",
    };
  }
}

export async function saveBroadcastConnectionAction(
  id: string,
  formData: FormData
): Promise<BroadcastActionState> {
  try {
    const payload = readConnectionForm(formData);
    await adminFetch(`/broadcasts/connections/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        provider: payload.provider,
        mode: payload.mode,
        label: payload.label,
        senderIdentity: payload.senderIdentity,
        isEnabled: payload.isEnabled,
        isPrimary: payload.isPrimary,
        priority: payload.priority,
        weight: payload.weight,
        dailyLimit: payload.dailyLimit,
        hourlyLimit: payload.hourlyLimit,
        cooldownUntil: payload.cooldownUntil,
        config: payload.config,
        socialAccountId: payload.socialAccountId,
      }),
    });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin/devices");
    return { status: "success", message: "Akun broadcast diperbarui" };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { status: "error", message: "Format JSON konfigurasi tidak valid." };
    }
    return {
      status: "error",
      message: error instanceof AdminApiError ? error.message : "Gagal menyimpan akun broadcast",
    };
  }
}

export async function testBroadcastConnectionAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/connections/${id}/test`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin/devices");
    return { ok: true, message: "Tes koneksi selesai" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Tes koneksi gagal",
    };
  }
}

export async function getBroadcastConnectionSessionAction(
  id: string
): Promise<{ ok: boolean; data?: BroadcastConnectionSession; message?: string }> {
  try {
    const result = await adminFetch<{ data: BroadcastConnectionSession }>(`/broadcasts/connections/${id}/session`);
    return { ok: true, data: result.data };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Status session gagal diambil",
    };
  }
}

export async function startBroadcastConnectionSessionAction(
  id: string
): Promise<{ ok: boolean; data?: BroadcastConnectionSession; message?: string }> {
  try {
    const result = await adminFetch<{ data: BroadcastConnectionSession }>(`/broadcasts/connections/${id}/session`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    revalidatePath("/admin/broadcasts");
    return { ok: true, data: result.data, message: "Session OpenWA diproses" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal memulai session OpenWA",
    };
  }
}

export async function refreshBroadcastConnectionQrAction(
  id: string
): Promise<{ ok: boolean; data?: BroadcastConnectionSession; message?: string }> {
  try {
    const result = await adminFetch<{ data: BroadcastConnectionSession }>(
      `/broadcasts/connections/${id}/session/refresh`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
    revalidatePath("/admin/broadcasts");
    return { ok: true, data: result.data, message: "QR session diperbarui" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal refresh QR session",
    };
  }
}

export async function disconnectBroadcastConnectionSessionAction(
  id: string
): Promise<{ ok: boolean; data?: BroadcastConnectionSession; message?: string }> {
  try {
    const result = await adminFetch<{ data: BroadcastConnectionSession }>(`/broadcasts/connections/${id}/session`, {
      method: "DELETE",
    });
    revalidatePath("/admin/broadcasts");
    return { ok: true, data: result.data, message: "Session OpenWA diputus" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal memutus session OpenWA",
    };
  }
}

/**
 * Template pesan WhatsApp — dipakai bersama oleh seluruh perangkat tertaut.
 * Placeholder ditulis `{{nama}}`; bila daftar variabel dikosongkan, server
 * mendeteksinya sendiri.
 *
 * Satu action menangani create dan update. Pembedaan dilakukan lewat field
 * tersembunyi `id`: form action harus berupa referensi server action langsung
 * — membungkusnya dalam fungsi inline membuat React tidak pernah mengirim
 * request ke server.
 */
export async function saveWhatsappTemplateAction(
  _prev: BroadcastActionState,
  formData: FormData
): Promise<BroadcastActionState> {
  try {
    const id = String(formData.get("id") ?? "").trim();
    const variables = String(formData.get("variables") ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      name: String(formData.get("name") ?? "").trim(),
      category: String(formData.get("category") ?? "").trim() || null,
      content: String(formData.get("content") ?? "").trim(),
      ...(variables.length > 0 ? { variables } : {}),
      isActive: formData.get("isActive") === "on",
    };

    if (id) {
      await adminFetch(`/whatsapp-templates/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      revalidatePath("/admin/broadcasts");
      return { status: "success", message: "Template WhatsApp diperbarui" };
    }

    await adminFetch("/whatsapp-templates", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidatePath("/admin/broadcasts");
    return { status: "success", message: "Template WhatsApp disimpan" };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof AdminApiError ? error.message : "Gagal menyimpan template WhatsApp",
    };
  }
}

export async function deleteWhatsappTemplateAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/whatsapp-templates/${id}`, { method: "DELETE" });
    revalidatePath("/admin/broadcasts");
    return { ok: true, message: "Template dihapus" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal menghapus template",
    };
  }
}

function readCampaignForm(formData: FormData) {
  const connectionId = String(formData.get("connectionId") ?? "").trim();
  const templateId = String(formData.get("templateId") ?? "").trim();
  return {
    title: String(formData.get("title") ?? "").trim(),
    channel: String(formData.get("channel") ?? "").trim(),
    connectionId: connectionId || null,
    audienceType: String(formData.get("audienceType") ?? "CONSENTED_ONLY"),
    tags: String(formData.get("tags") ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    subject: String(formData.get("subject") ?? "").trim() || null,
    message: String(formData.get("message") ?? "").trim(),
    templateId: templateId || null,
    // Gambar lampiran. Wajib untuk kanal Instagram opensource.
    mediaUrl: String(formData.get("mediaUrl") ?? "").trim() || null,
  };
}

export async function createBroadcastCampaignAction(
  _prev: BroadcastActionState,
  formData: FormData
): Promise<BroadcastActionState> {
  try {
    await adminFetch("/broadcasts/campaigns", {
      method: "POST",
      body: JSON.stringify(readCampaignForm(formData)),
    });
    revalidatePath("/admin/broadcasts");
    return { status: "success", message: "Draft broadcast dibuat" };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof AdminApiError ? error.message : "Gagal membuat draft",
    };
  }
}

export async function sendBroadcastCampaignAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/campaigns/${id}/send`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    revalidatePath("/admin/broadcasts");
    revalidatePath("/admin");
    return { ok: true, message: "Broadcast diproses" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal mengirim broadcast",
    };
  }
}

export async function deleteBroadcastCampaignAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/campaigns/${id}`, { method: "DELETE" });
    revalidatePath("/admin/broadcasts");
    return { ok: true, message: "Campaign dihapus" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal menghapus campaign",
    };
  }
}

/** Kontak manual — mis. daftar klien lama yang tidak lewat form publik. */
export async function createBroadcastContactAction(
  _prev: BroadcastActionState,
  formData: FormData
): Promise<BroadcastActionState> {
  const channel = String(formData.get("preferredChannel") ?? "").trim();

  try {
    await adminFetch("/broadcasts/contacts", {
      method: "POST",
      body: JSON.stringify({
        name: String(formData.get("name") ?? "").trim(),
        email: String(formData.get("email") ?? "").trim() || null,
        phone: String(formData.get("phone") ?? "").trim() || null,
        telegramChatId: String(formData.get("telegramChatId") ?? "").trim() || null,
        preferredChannel: channel || null,
        consent: formData.get("consent") === "on",
        notes: String(formData.get("notes") ?? "").trim() || null,
        tags: String(formData.get("tags") ?? "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      }),
    });
    revalidatePath("/admin/broadcasts");
    return { status: "success", message: "Kontak ditambahkan" };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof AdminApiError ? error.message : "Gagal menambah kontak",
    };
  }
}

export async function deleteBroadcastContactAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/contacts/${id}`, { method: "DELETE" });
    revalidatePath("/admin/broadcasts");
    return { ok: true, message: "Kontak dinonaktifkan" };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof AdminApiError ? error.message : "Gagal menonaktifkan kontak",
    };
  }
}

/**
 * Ambil detail pengiriman (delivery) sebuah kampanye.
 *
 * Server action — bukan fetch dari browser — supaya sesi admin (cookie
 * HTTP-only) tetap dipakai dan tidak ada token yang menyentuh kode klien.
 */
export async function getBroadcastCampaignDeliveriesAction(
  campaignId: string,
  status?: BroadcastDeliveryStatus
): Promise<{ ok: boolean; data?: BroadcastCampaignDeliveries; message?: string }> {
  try {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    query.set("limit", "200");
    const suffix = `?${query.toString()}`;

    const result = await adminFetch<{ data: BroadcastCampaignDeliveries }>(
      `/broadcasts/campaigns/${campaignId}/deliveries${suffix}`,
    );
    return { ok: true, data: result.data };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal memuat detail pengiriman",
    };
  }
}
