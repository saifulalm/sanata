"use server";

/**
 * Server action untuk kredensial API.
 *
 * Semua operasi memakai `adminFetch` sehingga sesi admin (cookie HTTP-only)
 * tetap dipakai dan token tidak pernah menyentuh kode sisi klien.
 *
 * Catatan: aksi ini sengaja berbentuk `formData => hasil` (bukan
 * `useActionState` dua-argumen) supaya komponen sisi klien bisa memanggilnya
 * dari `onSubmit` biasa. Pola `useActionState` memaksa pemanggil mereset
 * state lewat `useEffect`, dan React menandai itu sebagai render berantai.
 */

import { revalidatePath } from "next/cache";
import { adminFetch, AdminApiError } from "@/lib/adminApi";
import type {
  ApiCredentialKey,
  ApiCredentialProvider,
} from "@/lib/devicesApi";

export type DeviceActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

/** Provider yang dikenal server. */
const PROVIDERS: ApiCredentialProvider[] = [
  "AI",
  "WHATSAPP_GATEWAY",
  "EMAIL",
  "META_WEBHOOK",
  "TELEGRAM_WEBHOOK",
  "OTHER",
];

/** Slot kredensial yang dikenal server. */
const CREDENTIAL_KEYS: ApiCredentialKey[] = [
  "ai.primary",
  "openwa.api_key",
  "openwa.webhook_secret",
  "smtp.password",
  "meta.app_secret",
  "meta.verify_token",
  "telegram.webhook_secret",
];

function readProvider(value: FormDataEntryValue | null): ApiCredentialProvider {
  const raw = String(value ?? "AI").trim().toUpperCase();
  return PROVIDERS.includes(raw as ApiCredentialProvider)
    ? (raw as ApiCredentialProvider)
    : "AI";
}

function readKey(value: FormDataEntryValue | null): ApiCredentialKey | null {
  const raw = String(value ?? "").trim();
  return CREDENTIAL_KEYS.includes(raw as ApiCredentialKey)
    ? (raw as ApiCredentialKey)
    : null;
}

/** Simpan kredensial API (baru atau ubah) dari isi form. */
export async function saveApiCredentialAction(
  formData: FormData
): Promise<DeviceActionState> {
  try {
    const id = String(formData.get("id") ?? "").trim();
    const secret = String(formData.get("secret") ?? "").trim();
    const key = readKey(formData.get("key"));

    const payload: Record<string, unknown> = {
      // Kategori penyedia TIDAK dikIRM dari sini bila slot dipilih —
      // server menurunkannya sendiri dari slot. Ini，杜绝 kombinasi yang
      // tak masuk akal (mis. slot Meta tapi kategori AI) dan membuat
      // frontend tak perlu punya tabel pemetaan slot → kategori.
      provider: readProvider(formData.get("provider")),
      key,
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

/**
 * Server action untuk perangkat WhatsApp.
 *
 * Modul broadcast (halaman /admin/broadcasts) punya CRUD koneksi generik
 * yang mengharuskan admin memahami istilah teknis (provider, mode, config
 * JSON). Halaman "Perangkat Tertaut" ditujukan untuk admin operasional — jadi di sini
 * field teknis disembunyikan dan hanya menyisakan yang relevan: nama
 * perangkat, nomor pengirim, dan penanda pengirim utama.
 */

/** Ubah perangkat WhatsApp (nama, nomor, status aktif, pengirim utama). */
export async function updateWhatsappDeviceAction(
  id: string,
  input: {
    label: string;
    senderIdentity?: string | null;
    isEnabled?: boolean;
    isPrimary?: boolean;
  }
): Promise<{ ok: boolean; message?: string }> {
  try {
    const label = input.label.trim();
    if (label.length < 2) {
      return { ok: false, message: "Nama perangkat minimal 2 karakter." };
    }

    await adminFetch(`/broadcasts/connections/${id}`, {
      method: "PATCH",
      body: JSON.stringify({
        label,
        senderIdentity: input.senderIdentity?.trim() || null,
        isEnabled: input.isEnabled ?? true,
        isPrimary: input.isPrimary ?? false,
      }),
    });
    revalidatePath("/admin/devices");
    revalidatePath("/admin/broadcasts");
    return { ok: true, message: "Perangkat WhatsApp diperbarui." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal memperbarui perangkat WhatsApp.",
    };
  }
}

/**
 * Hapus perangkat WhatsApp.
 *
 * Backend ikut memutus sesi OpenWA dan menghapus berkas kredensial, jadi
 * perangkat benar-benar lepas dari WhatsApp dan tidak bisa di-toggle
 * dari ponsel.
 */
export async function deleteWhatsappDeviceAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/broadcasts/connections/${id}`, { method: "DELETE" });
    revalidatePath("/admin/devices");
    revalidatePath("/admin/broadcasts");
    return { ok: true, message: "Perangkat WhatsApp dihapus." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menghapus perangkat WhatsApp.",
    };
  }
}

/** Uji koneksi perangkat — mengembalikan status gateway terbaru. */
export async function testWhatsappDeviceAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    const result = await adminFetch<{ data: { status: string; statusMessage: string | null } }>(
      `/broadcasts/connections/${id}/test`,
      { method: "POST", body: JSON.stringify({}) }
    );
    revalidatePath("/admin/devices");
    return {
      ok: true,
      message:
        result.data.status === "CONNECTED"
          ? "Perangkat siap dipakai."
          : result.data.statusMessage ?? "Perangkat belum siap.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError ? error.message : "Gagal menguji perangkat.",
    };
  }
}

/** Buat akun media sosial baru. */
export async function createSocialAccountAction(
  input: {
    platform: string;
    username: string;
    password?: string | null;
    label?: string | null;
    isEnabled?: boolean;
  }
): Promise<{ ok: boolean; message?: string }> {
  try {
    const username = input.username.trim().replace(/^@/, "");
    if (username.length < 2) {
      return { ok: false, message: "Username minimal 2 karakter." };
    }

    await adminFetch("/social/accounts", {
      method: "POST",
      body: JSON.stringify({
        platform: input.platform,
        username,
        password: input.password?.trim() || null,
        label: input.label?.trim() || null,
        isEnabled: input.isEnabled ?? true,
      }),
    });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Akun media sosial ditambahkan." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menambahkan akun media sosial.",
    };
  }
}

/**
 * Ubah akun media sosial.
 *
 * Password tidak pernah di-prefill — nilai penuhnya hanya ada di server.
 * Field kosong berarti "jangan diubah".
 */
export async function updateSocialAccountAction(
  id: string,
  input: {
    label?: string | null;
    password?: string | null;
    isEnabled?: boolean;
    relogin?: boolean;
  }
): Promise<{ ok: boolean; message?: string }> {
  try {
    const payload: Record<string, unknown> = {};
    if (input.label !== undefined) payload.label = input.label?.trim() || null;
    if (input.password) payload.password = input.password;
    if (input.isEnabled !== undefined) payload.isEnabled = input.isEnabled;
    if (input.relogin) payload.relogin = true;

    if (Object.keys(payload).length === 0) {
      return { ok: false, message: "Tidak ada perubahan yang dikirim." };
    }

    await adminFetch(`/social/accounts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Akun media sosial diperbarui." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal memperbarui akun media sosial.",
    };
  }
}

/** Hapus akun media sosial beserta post yang terkait. */
export async function deleteSocialAccountAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/social/accounts/${id}`, { method: "DELETE" });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Akun media sosial dihapus." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menghapus akun media sosial.",
    };
  }
}

/** Jalankan proses login untuk platform yang butuh sesi. */
export async function loginSocialAccountAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/social/accounts/${id}/login`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Login selesai." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal melakukan login akun media sosial.",
    };
  }
}

/** Sinkronkan post terbaru dari platform ke database. */
export async function syncSocialAccountAction(
  id: string,
  limit = 20
): Promise<{ ok: boolean; message?: string }> {
  try {
    const result = await adminFetch<{
      data: { created: number; updated: number; total: number };
    }>(`/social/accounts/${id}/sync`, {
      method: "POST",
      body: JSON.stringify({ limit }),
    });
    revalidatePath("/admin/devices");
    revalidatePath("/admin/social-media");
    const created = result.data.created;
    const updated = result.data.updated;
    return {
      ok: true,
      message:
        created === 0 && updated === 0
          ? "Tidak ada post baru dari platform ini."
          : `Sinkron selesai: ${created} post baru, ${updated} diperbarui.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menyinkronkan akun media sosial.",
    };
  }
}

/** Keluar dari sesi platform yang sedang tersambung. */
export async function logoutSocialAccountAction(
  id: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    await adminFetch(`/social/accounts/${id}/logout`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    revalidatePath("/admin/devices");
    return { ok: true, message: "Sesi media sosial ditutup." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof AdminApiError
          ? error.message
          : "Gagal menutup sesi media sosial.",
    };
  }
}

