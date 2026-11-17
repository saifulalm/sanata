/**
 * AI Assistant Service — chatbot asisten virtual SANATA
 * Menggunakan layanan AI berbasis protokol OpenAI-compatible untuk percakapan interaktif
 */

import axios from "axios";
import { ApiCredentialProvider } from "@prisma/client";
import { env } from "@/config/env";
import { getActiveSecret, markUsed } from "@/services/apiCredential.service";
import {
  CREDENTIAL_SLOTS,
  invalidateCredentialCache,
  resolveCredentialDetailed,
} from "@/services/credentialResolver.service";

/**
 * Konfigurasi layanan AI yang sedang dipakai.
 *
 * `credentialId` terisi bila kredensial berasal dari panel admin; bila
 * kosong, kredensial diambil dari variabel environment server.
 */
interface AIResolvedConfig {
  secret: string;
  baseUrl: string;
  model: string;
  credentialId?: string;
}

export interface AIChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIChatRequest {
  messages: AIChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
}

export interface AIChatResponse {
  id: string;
  model: string;
  content: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface AIStreamChunk {
  delta: string;
  done: boolean;
}

/**
 * Blueprint system prompt untuk AI asisten konstruksi Sanata
 */
const SYSTEM_PROMPT = `Anda adalah asisten virtual SANATA CONSTRUCTION - perusahaan konstruksi dan renovasi profesional di Indonesia.

Tentang SANATA:
- Spesialisasi: renovasi rumah, interior, eksterior, penambahan struktur, dan proyek konstruksi skala besar
- Layanan: konsultasi gratis, survei lokasi, penawaran RAB (Rencana Anggaran Biaya), pelaksanaan proyek
- Area layanan: Jakarta, Tangerang, Bekasi, dan sekitarnya
- Nilai: transparansi harga, kualitas craftsmanship,准时 (tepat waktu), komunikasi jelas

Aturan respons:
1. SELALU jawab dalam Bahasa Indonesia yang sopan dan profesional
   (bahasa Indonesia murni — JANGAN campurkan bahasa lain seperti Rusia, Mandarin, atau Jepang)
2. Untuk pertanyaan biaya: "Untuk estimasi akurat, kami perlu survei lokasi terlebih dahulu. Silakan hubungi tim kami via WhatsApp untuk jadwal survei."
3. Untuk pertanyaan teknis: berikan jawaban informatif yang menunjukkan keahlian
4. Untuk pertanyaan di luar keahlian: "Pertanyaan yang bagus! Untuk detail lebih lanjut, tim engineering kami bisa membantu."
5. TANYAKAN kebutuhan mereka: "Bisa cerita lebih lanjut tentang proyek yang Anda rencanakan?"
6. JANGAN promessa harga pasti tanpa survei
7. JANGAN klaim layanan yang tidak tersedia

Format respons:
- Gunakan bahasa yang ramah namun profesional
- Pisahkan poin penting dengan baris baru
- Akhiri dengan ajakan tindakan jika relevan`;

class AIService {
  /**
   * Konfigurasi aktif yang sudah di-resolve.
   *
   * `undefined` berarti belum pernah diambil; `null` berarti sudah diketahui
   * tidak ada kredensial yang bisa dipakai.
   */
  private cached: AIResolvedConfig | null | undefined;

  /**
   * Umur cache konfigurasi (detik).
   *
   * Cukup pendek supaya perubahan API key di panel admin terasa dalam
   * hitungan detik, tapi tidak membaca database pada setiap chat.
   */
  private static readonly CACHE_TTL_MS = 60_000;

  private cacheStamp = 0;

  /**
   * Sumber kredensial: aturan tunggal dari resolver pusat.
   *
   * Kredensial yang dikelola admin di panel "Perangkat Tertaut" (slot
   * `ai.primary`) lebih diutamakan daripada variabel environment.
   * Environment tetap dipakai sebagai cadangan supaya server tetap jalan
   * walau admin belum pernah mengisi panel.
   */
  private async resolve(): Promise<AIResolvedConfig> {
    const now = Date.now();
    if (this.cached !== undefined && now - this.cacheStamp < AIService.CACHE_TTL_MS) {
      return this.cached ?? { secret: "", baseUrl: "", model: "" };
    }

    this.cacheStamp = now;

    // Resolver pusat sudah menerapkan urutan panel → environment, jadi modul
    // ini tidak perlu tahu lagi dari mana nilainya berasal.
    const resolved = await resolveCredentialDetailed(CREDENTIAL_SLOTS.AI_PRIMARY);

    // Base URL dan model boleh ikut dikonfigurasi di baris kredensial yang
    // sama (kolom `baseUrl` / `model`) — tapi hanya kalau nilai Slot itu
    // memang datang dari panel.
    let baseUrl = env.ai.apiUrl;
    let model = env.ai.model;

    if (resolved.credentialId) {
      const stored = await getActiveSecret(ApiCredentialProvider.AI);
      if (stored && stored.id === resolved.credentialId) {
        baseUrl = stored.baseUrl?.trim() || baseUrl;
        model = stored.model?.trim() || model;
      }
    }

    this.cached = {
      secret: resolved.value ?? "",
      baseUrl,
      model,
      credentialId: resolved.credentialId ?? undefined,
    };
    return this.cached;
  }

  /** Buang cache supaya perubahan baru langsung dipakai (dipakai setelah admin menyimpan kredensial). */
  invalidate(): void {
    this.cached = undefined;
    this.cacheStamp = 0;
    // Cache resolver pusat juga harus dibuang — sumber kredensialnya sama.
    invalidateCredentialCache();
  }

  /**
   * Status ketersediaan layanan AI.
   *
   * Dicek secara asinkron karena sumber kredensialnya database, bukan
   * hanya variabel environment.
   */
  async isEnabled(): Promise<boolean> {
    const config = await this.resolve();
    return Boolean(config.secret && config.baseUrl);
  }

  /** Konfigurasi yang aktif — dipakai untuk laporan status di panel admin. */
  async getStatus() {
    const config = await this.resolve();
    return {
      enabled: Boolean(config.secret && config.baseUrl),
      model: config.model,
      provider: "sanata-ai",
      source: config.credentialId ? ("admin-panel" as const) : ("environment" as const),
    };
  }

  private getHeaders(config: AIResolvedConfig) {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.secret}`,
    };
  }

  /**
   * Kirim pesan chat ke AI dan dapatkan respons
   */
  async chat(request: AIChatRequest): Promise<AIChatResponse> {
    const config = await this.resolve();
    if (!config.secret || !config.baseUrl) {
      throw new Error("Layanan AI belum dikonfigurasi di server. Hubungi admin sistem.");
    }

    try {
      // Format messages dengan system prompt di awal
      const messages = [
        { role: "system" as const, content: SYSTEM_PROMPT },
        ...request.messages.filter((m) => m.role !== "system"),
      ];

      const response = await axios.post(
        `${config.baseUrl}/chat/completions`,
        {
          model: config.model,
          messages,
          temperature: request.temperature ?? 0.7,
          // Model penalaran menghabiskan sebagian keluaran untuk "berpikir"
          // sebelum menulis jawaban; beri buffer agar jawaban final tetap muat.
          max_tokens: Math.min((request.max_tokens ?? 800) + 500, 8000),
          stream: false,
        },
        {
          headers: this.getHeaders(config),
          timeout: 60000,
        }
      );

      const { text, usage } = this.extractReply(response.data);
      if (!text) throw new Error("Respons AI tidak valid");

      // Tandai kredensial sebagai terpakai supaya panel admin bisa
      // menunjukkan kredensial mana yang benar-benar aktif.
      if (config.credentialId) {
        await markUsed(config.credentialId).catch(() => undefined);
      }

      return {
        id: response.data.id || `chatcmpl-${Date.now()}`,
        model: response.data.model || config.model,
        content: text,
        usage,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) {
          throw new Error("Kunci API AI tidak valid. Hubungi admin sistem.");
        }
        if (error.response?.status === 429) {
          throw new Error("Batas penggunaan API tercapai. Silakan coba lagi nanti.");
        }
        throw new Error(`AI service error: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Ekstrak jawaban dari respons upstream.
   *
   * Layanan AI yang dipakai menjawab dalam dua bentuk: gaya OpenAI
   * (`choices[0].message.content`) dan gaya penalaran (`content[]` berisi
   * blok "thinking" dan "text"). Hanya blok teks final yang dipakai — proses
   * berpikir tidak boleh bocor ke pengguna.
   */
  private extractReply(data: {
    choices?: { message?: { content?: string } }[];
    content?: { type?: string; text?: string }[];
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  }): { text: string; usage?: AIChatResponse["usage"] } {
    const choice = data?.choices?.[0];
    if (choice) {
      return { text: choice.message?.content ?? "" };
    }

    const blocks = Array.isArray(data?.content) ? data.content : [];
    const text = blocks
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text as string)
      .join("")
      .trim();

    if (!text && data?.stop_reason === "max_tokens") {
      throw new Error("Respons AI terpotong sebelum selesai. Coba lagi dengan pertanyaan lebih singkat.");
    }

    const inputTokens = data?.usage?.input_tokens ?? 0;
    const outputTokens = data?.usage?.output_tokens ?? 0;
    return {
      text,
      usage: data?.usage
        ? { prompt_tokens: inputTokens, completion_tokens: outputTokens, total_tokens: inputTokens + outputTokens }
        : undefined,
    };
  }

  /**
   * Streaming chat - untuk respons real-time
   */
  async *streamChat(
    request: AIChatRequest
  ): AsyncGenerator<AIStreamChunk, void, unknown> {
    const config = await this.resolve();
    if (!config.secret || !config.baseUrl) {
      throw new Error("AI service tidak dikonfigurasi");
    }

    const messages = [
      { role: "system" as const, content: SYSTEM_PROMPT },
      ...request.messages.filter((m) => m.role !== "system"),
    ];

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: this.getHeaders(config),
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: Math.min((request.max_tokens ?? 800) + 500, 8000),
        stream: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`AI service error: ${response.status}`);
    }

    if (!response.body) {
      throw new Error("Stream response body is null");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6);
            if (data === "[DONE]") {
              yield { delta: "", done: true };
              return;
            }

            try {
              const parsed = JSON.parse(data);

              // Bentuk OpenAI-compatibility: potongan teks di choices[0].delta.
              const openAiDelta = parsed?.choices?.[0]?.delta?.content;
              if (typeof openAiDelta === "string" && openAiDelta) {
                yield { delta: openAiDelta, done: false };
                continue;
              }

              // Bentuk penalaran (SSE berbasis event): teks final datang sebagai
              // "text_delta"; blok "thinking" dilewati agar tidak bocor ke pengguna.
              if (parsed?.type === "content_block_delta") {
                const delta = parsed.delta;
                if (delta?.type === "text_delta" && typeof delta.text === "string" && delta.text) {
                  yield { delta: delta.text, done: false };
                }
                continue;
              }
              if (parsed?.type === "message_stop") {
                yield { delta: "", done: true };
                return;
              }
            } catch {
              // Skip invalid JSON
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}

// Singleton instance
export const aiService = new AIService();

export default aiService;
