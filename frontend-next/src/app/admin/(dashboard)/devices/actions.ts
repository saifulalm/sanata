"use server";

/**
 * Server action untuk kredensial API.
 *
 * Semua operasi memakai `adminFetch` sehingga sesi admin (cookie HTTP-only)
 * tetap dipakai dan token tidak pernah menyentuh kode sisi klien.
 */

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type { ApiCredentialProvider } from "@/lib/devicesApi";

export type DeviceActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

function readProvider(value: FormDataEntryValue | null): ApiCredentialProvider {
  const raw = String(value ?? "AI").trim().toUpperCase();
  if (raw === "WHATSAPP_GATEWAY" || raw === "EMAIL" || raw === "OTHER") return raw;
  return "AI";
}

export async function saveApiCredentialAction(
  _prev: DeviceActionState,
  formData: FormData
): Promise<DeviceActionState> {
  try {
    const id = String(formData.get("id") ?? "").trim();
    const secret = String(formData.get("secret") ?? "").trim();

    const payload: Record<string, unknown> = {
      provider: readProvider(formData.get("provider")),
      label: String(formData.get("label") ?? "").trim(),
      baseUrl: String(formData.get("baseUrl") ?? "").trim() || null,
      model: String(formData.get("model") ?? "").trim() || null,
      notes: String(formData.get("notes") ?? "").trim() || null,
      isEnabled: formData.get("isEnabled") === "on",
    };

    // Rahasia hanya dikirim kalau admin mengisinya ulang. Kalau tidak, nilai
    // lama di server tetap dipakai — kolom secret tidak pernah dikosongkan
    // diam-diam karena form tidak menyentuhnya.
    if (secret) payload.secret = secret;

    if (id) {
      await adminFetch(`/api-credentials/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      revalidatePath("/admin/devices");
      return { status: "success", message: "Kredensial diperbarui" };
    }

    if (!secret) {
      return { status: "error", message: "API key wajib diisi untuk kredensial baru." };
    }
    payload.secret = secret;

    await adminFetch("/api-credentials", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    revalidatePath("/admin/devices");
    return { status: "success", message: "Kredensial disimpan" };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menyimpan kredensial",
    };
  }
}

export async function deleteApiCredentialAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/api-credentials/${id}`, { method: "DELETE" });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Kredensial dihapus" };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError ? error.message : "Gagal menghapus kredensial",
    };
  }
}
