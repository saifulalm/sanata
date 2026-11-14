"use server";

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";

/**
 * Aksi Server untuk modul Marketing.
 *
 * Semua mutasi melewati `adminFetch` sehingga token sesi admin yang tersimpan
 * di cookie HTTP-only ikut terkirim, dan penolakan peran dari backend langsung
 * muncul sebagai pesan error yang bisa dibaca pengguna.
 */

export type MarketingActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof AdminApiError ? error.message : fallback;
}

/** Kosten ulang seluruh subtree marketing — angka dashboard ikut terbarui. */
function revalidateMarketing() {
  revalidatePath("/admin/marketing");
  revalidatePath("/admin/marketing/campaigns");
  revalidatePath("/admin/marketing/contacts");
  revalidatePath("/admin/marketing/templates");
  revalidatePath("/admin/marketing/offers");
  revalidatePath("/admin/marketing/analytics");
}

export async function createMarketingCampaignAction(
  _prev: MarketingActionState,
  formData: FormData
): Promise<MarketingActionState> {
  try {
    await adminFetch("/admin/marketing/campaigns", {
      method: "POST",
      body: JSON.stringify({
        title: String(formData.get("title") ?? "").trim(),
        description: String(formData.get("description") ?? "").trim() || null,
        channel: String(formData.get("channel") ?? "WHATSAPP").trim(),
        status: String(formData.get("status") ?? "DRAFT").trim(),
        audienceType: String(formData.get("audienceType") ?? "ALL_CONTACTS").trim(),
        subject: String(formData.get("subject") ?? "").trim() || null,
        content: String(formData.get("content") ?? "").trim(),
        templateId: String(formData.get("templateId") ?? "").trim() || null,
        scheduledAt: String(formData.get("scheduledAt") ?? "").trim() || null,
        // Akun pengirim yang dipilih admin. String kosong berarti biarkan
        // backend memakai seluruh akun aktif kanal tersebut.
        connectionId: String(formData.get("connectionId") ?? "").trim() || null,
      }),
    });
    revalidateMarketing();
    return { status: "success", message: "Kampanye dibuat" };
  } catch (error) {
    return { status: "error", message: messageFrom(error, "Gagal membuat kampanye") };
  }
}

export async function updateMarketingCampaignAction(
  id: string,
  input: Record<string, unknown>
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/campaigns/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    revalidateMarketing();
    return { ok: true, message: "Kampanye diperbarui" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal memperbarui kampanye") };
  }
}

export async function deleteMarketingCampaignAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/campaigns/${id}`, { method: "DELETE" });
    revalidateMarketing();
    return { ok: true, message: "Kampanye dihapus" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal menghapus kampanye") };
  }
}

export async function sendMarketingCampaignAction(
  id: string,
  force = false
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/campaigns/${id}/send`, {
      method: "POST",
      body: JSON.stringify({ force }),
    });
    revalidateMarketing();
    return { ok: true, message: "Kampanye dikirim" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal mengirim kampanye") };
  }
}

export async function createMarketingContactAction(
  _prev: MarketingActionState,
  formData: FormData
): Promise<MarketingActionState> {
  try {
    await adminFetch("/admin/marketing/contacts", {
      method: "POST",
      body: JSON.stringify({
        name: String(formData.get("name") ?? "").trim(),
        email: String(formData.get("email") ?? "").trim() || null,
        phone: String(formData.get("phone") ?? "").trim() || null,
        instagram: String(formData.get("instagram") ?? "").trim() || null,
        telegram: String(formData.get("telegram") ?? "").trim() || null,
        preferredChannel: String(formData.get("preferredChannel") ?? "").trim() || null,
        tags: String(formData.get("tags") ?? "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        source: String(formData.get("source") ?? "").trim() || null,
        isSubscribed: formData.get("isSubscribed") === "on",
      }),
    });
    revalidateMarketing();
    return { status: "success", message: "Kontak ditambahkan" };
  } catch (error) {
    return { status: "error", message: messageFrom(error, "Gagal menambah kontak") };
  }
}

export async function updateMarketingContactAction(
  id: string,
  input: Record<string, unknown>
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/contacts/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    revalidateMarketing();
    return { ok: true, message: "Kontak diperbarui" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal memperbarui kontak") };
  }
}

export async function deleteMarketingContactAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/contacts/${id}`, { method: "DELETE" });
    revalidateMarketing();
    return { ok: true, message: "Kontak dinonaktifkan" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal menonaktifkan kontak") };
  }
}

export async function importMarketingContactsAction(
  _prev: MarketingActionState,
  formData: FormData
): Promise<MarketingActionState> {
  try {
    const raw = String(formData.get("payload") ?? "").trim();
    if (!raw) {
      return { status: "error", message: "Data kontak masih kosong." };
    }
    const parsed = JSON.parse(raw) as {
      contacts?: Array<Record<string, unknown>>;
      duplicateHandling?: string;
    };
    await adminFetch("/admin/marketing/contacts/import", {
      method: "POST",
      body: JSON.stringify({
        contacts: parsed.contacts ?? [],
        duplicateHandling: parsed.duplicateHandling ?? "SKIP",
        tags: String(formData.get("tags") ?? "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      }),
    });
    revalidateMarketing();
    return { status: "success", message: "Kontak diimpor" };
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { status: "error", message: "Format data kontak tidak valid." };
    }
    return { status: "error", message: messageFrom(error, "Gagal mengimpor kontak") };
  }
}

export async function createMarketingTemplateAction(
  _prev: MarketingActionState,
  formData: FormData
): Promise<MarketingActionState> {
  try {
    await adminFetch("/admin/marketing/templates", {
      method: "POST",
      body: JSON.stringify({
        name: String(formData.get("name") ?? "").trim(),
        type: String(formData.get("type") ?? "WHATSAPP").trim(),
        subject: String(formData.get("subject") ?? "").trim() || null,
        content: String(formData.get("content") ?? "").trim(),
        category: String(formData.get("category") ?? "").trim() || null,
      }),
    });
    revalidateMarketing();
    return { status: "success", message: "Template dibuat" };
  } catch (error) {
    return { status: "error", message: messageFrom(error, "Gagal membuat template") };
  }
}

export async function deleteMarketingTemplateAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/templates/${id}`, { method: "DELETE" });
    revalidateMarketing();
    return { ok: true, message: "Template dihapus" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal menghapus template") };
  }
}

export async function createMarketingOfferAction(
  _prev: MarketingActionState,
  formData: FormData
): Promise<MarketingActionState> {
  try {
    // Backend memvalidasi tanggal sebagai ISO datetime. Input `date` dari
    // browser hanya berisi tanggal, jadi dikonversi lebih dulu.
    const toIso = (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const parsed = new Date(trimmed);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    };

    await adminFetch("/admin/marketing/offers", {
      method: "POST",
      body: JSON.stringify({
        title: String(formData.get("title") ?? "").trim(),
        description: String(formData.get("description") ?? "").trim(),
        type: String(formData.get("type") ?? "DISCOUNT").trim(),
        status: String(formData.get("status") ?? "ACTIVE").trim(),
        code: String(formData.get("code") ?? "").trim() || null,
        discountType: String(formData.get("discountType") ?? "PERCENTAGE").trim(),
        discountValue: Number(formData.get("discountValue") ?? 0),
        minPurchase: Number(formData.get("minPurchase") ?? 0) || null,
        startDate: toIso(String(formData.get("startDate") ?? "")),
        endDate: toIso(String(formData.get("endDate") ?? "")),
        usageLimit: Number(formData.get("usageLimit") ?? 0) || null,
        terms: String(formData.get("terms") ?? "").trim() || null,
        // `imageUrl` harus berupa URL sah; string kosong ditolak zod.
        imageUrl: String(formData.get("imageUrl") ?? "").trim() || null,
        targetAudience: "ALL",
      }),
    });
    revalidateMarketing();
    return { status: "success", message: "Penawaran dibuat" };
  } catch (error) {
    return { status: "error", message: messageFrom(error, "Gagal membuat penawaran") };
  }
}

export async function deleteMarketingOfferAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/admin/marketing/offers/${id}`, { method: "DELETE" });
    revalidateMarketing();
    return { ok: true, message: "Penawaran dihapus" };
  } catch (error) {
    return { ok: false, message: messageFrom(error, "Gagal menghapus penawaran") };
  }
}
