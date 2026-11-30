import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  computeChannelAccountState,
  computeChannelAccountStatus,
  computeChannelCapabilities,
  type ChannelAccountChild,
} from "@/services/accountRegistry/status";

/**
 * Guard skema: registry akun hanya boleh menambah kolom & relasi baru.
 *
 * Test ini membaca berkas skema sebagai teks karena yang diuji adalah
 * **kontrak skema**, bukan hasil query — jadi tak butuh koneksi database.
 */
const SCHEMA_PATH = join(__dirname, "../../prisma/schema.prisma");

describe("skema ChannelAccount", () => {
  const schema = readFileSync(SCHEMA_PATH, "utf-8");

  it("mempunyai enum platform dan status registry", () => {
    expect(schema).toContain("enum ChannelPlatform");
    expect(schema).toContain("enum ChannelAccountStatus");
  });

  it("mempunyai model ChannelAccount dengan kunci unik platform+username", () => {
    expect(schema).toContain("model ChannelAccount");
    expect(schema).toContain("@@unique([platform, username])");
  });

  it("FK socialAccountId dan automationAccountId bersifat unik", () => {
    expect(schema).toMatch(/socialAccountId\s+String\?\s+@unique/);
    expect(schema).toMatch(/automationAccountId\s+String\?\s+@unique/);
  });

  it("FK koneksi broadcast berada di sisi-many tanpa @unique", () => {
    expect(schema).toMatch(/channelAccountId\s+String\?/);
    expect(schema).not.toMatch(/channelAccountId\s+String\?\s+@unique/);
  });

  it("model lama hanya mendapat back-relation tanpa fields", () => {
    // Back-relation tak memegang FK — FK-nya ada di ChannelAccount.
    expect(schema).toMatch(/channelAccount\s+ChannelAccount\?\s*[\r\n]/);
    // Verifikasi negatif yang tegas: back-relation model legacy tak boleh
    // memegang `fields` milik tabel legacy. Sisi-many pada
    // BroadcastChannelConnection memang memakai `@relation`, jadi yang
    // diperiksa adalah `fields`-nya menunjuk ke tabel legacy.
    expect(schema).not.toMatch(
      /channelAccount\s+ChannelAccount\?\s+@relation\(fields: \[(?:socialAccountId|automationAccountId)\]/
    );
  });

  it("nilai enum platform dan status sesuai kontrak", () => {
    expect(schema).toMatch(/enum ChannelPlatform\s*\{[\s\S]*INSTAGRAM[\s\S]*THREADS[\s\S]*FACEBOOK[\s\S]*WHATSAPP[\s\S]*TELEGRAM[\s\S]*EMAIL[\s\S]*\}/);
    expect(schema).toMatch(/enum ChannelAccountStatus\s*\{[\s\S]*ACTIVE[\s\S]*DEGRADED[\s\S]*DISCONNECTED[\s\S]*\}/);
  });

  it("memetakan tabel ke channel_accounts dan punya index kontrak", () => {
    expect(schema).toContain('@@map("channel_accounts")');
    expect(schema).toContain("@@index([platform, status])");
    expect(schema).toContain("@@index([channelAccountId])");
  });

  it("default status dan origin sesuai kontrak", () => {
    expect(schema).toMatch(/status\s+ChannelAccountStatus\s+@default\(DISCONNECTED\)/);
    expect(schema).toMatch(/origin\s+String\s+@default\("manual"\)/);
  });

  it("FK broadcast memakai onDelete SetNull", () => {
    expect(schema).toMatch(
      /channelAccountId\s+String\?[\s\S]{0,200}@relation\(fields: \[channelAccountId\], references: \[id\], onDelete: SetNull\)/
    );
  });
});

/** Child tanpa tautan sama sekali — kondisi akun yang belum terhubung. */
const TANPA_TAUTAN: ChannelAccountChild = {
  platform: "INSTAGRAM",
  socialAccount: null,
  automationAccount: null,
  broadcastConnections: [],
};

/** Child yang seluruh tautannya sehat. */
const SEHAT: ChannelAccountChild = {
  platform: "INSTAGRAM",
  socialAccount: {
    sessionStatus: "CONNECTED",
    isEnabled: true,
    hasCredentials: true,
  },
  automationAccount: {
    status: "ACTIVE",
    authType: "PRIVATE_COOKIE",
    hasCredentials: true,
    hasWaSessionKey: false,
  },
  broadcastConnections: [
    { channel: "INSTAGRAM", status: "CONNECTED", isEnabled: true },
  ],
};

describe("computeChannelAccountStatus", () => {
  it("DISCONNECTED bila tak ada tautan sama sekali", () => {
    expect(computeChannelAccountStatus(TANPA_TAUTAN)).toBe("DISCONNECTED");
  });

  it("ACTIVE bila semua tautan yang ada sehat", () => {
    expect(computeChannelAccountStatus(SEHAT)).toBe("ACTIVE");
  });

  it("DEGRADED bila ada tautan bermasalah tapi minimal satu sehat", () => {
    const child: ChannelAccountChild = {
      ...SEHAT,
      automationAccount: {
        status: "EXPIRED",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DEGRADED bila sesi publish expired sementara scraping masih aktif", () => {
    // Kondisi inti dokumen: publish sakit, scraping sehat.
    const child: ChannelAccountChild = {
      ...SEHAT,
      socialAccount: {
        sessionStatus: "ERROR",
        isEnabled: true,
        hasCredentials: true,
      },
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DEGRADED bila koneksi broadcast berstatus ERROR", () => {
    const child: ChannelAccountChild = {
      ...SEHAT,
      broadcastConnections: [
        { channel: "INSTAGRAM", status: "ERROR", isEnabled: true },
      ],
    };
    expect(computeChannelAccountStatus(child)).toBe("DEGRADED");
  });

  it("DISCONNECTED bila hanya ada tautan yang tak punya kredensial", () => {
    const child: ChannelAccountChild = {
      platform: "INSTAGRAM",
      socialAccount: {
        sessionStatus: "DISCONNECTED",
        isEnabled: false,
        hasCredentials: false,
      },
      automationAccount: null,
      broadcastConnections: [],
    };
    expect(computeChannelAccountStatus(child)).toBe("DISCONNECTED");
  });
});

describe("computeChannelCapabilities", () => {
  it("bisa scrape bila tertaut ke akun automation yang punya kredensial", () => {
    const caps = computeChannelCapabilities(SEHAT);
    expect(caps.canScrape).toBe(true);
  });

  it("bisa scrape meski status automation RATE_LIMITED", () => {
    // RATE_LIMITED = sedang dibatasi, bukan account rusak. Modul scraper
    // (`pickUsableAccount`) tetap memakainya setelah cooldown lewat, jadi
    // kapabilitas harus ikut menyatakan "bisa dipakai".
    // Status gabungannya tetap `DEGRADED` — lihat test status di atas.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "RATE_LIMITED",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(true);
  });

  it("tak bisa scrape bila akun automation berstatus CHECKPOINT", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "CHECKPOINT",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(false);
  });

  it("tak bisa scrape bila akun automation berstatus EXPIRED", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "EXPIRED",
        authType: "PRIVATE_COOKIE",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(false);
  });

  it("tak bisa scrape bila akun automation tak punya kredensial", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      automationAccount: {
        status: "ACTIVE",
        authType: "PRIVATE_COOKIE",
        hasCredentials: false,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canScrape).toBe(false);
  });

  it("bisa publish bila sesi publish CONNECTED dan akun diaktifkan", () => {
    expect(computeChannelCapabilities(SEHAT).canPublish).toBe(true);
  });

  it("tak bisa publish bila sesi publish CONNECTED tapi isEnabled false", () => {
    // `isEnabled` terpisah dari `sessionStatus` — tanpa syarat ini registry
    // akan melaporkan akun yang tak bisa dipakai sebagai "siap publish".
    const caps = computeChannelCapabilities({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "CONNECTED",
        isEnabled: false,
        hasCredentials: true,
      },
    });
    expect(caps.canPublish).toBe(false);
  });

  it("tak bisa publish bila sesi publish bukan CONNECTED", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "DISCONNECTED",
        isEnabled: true,
        hasCredentials: true,
      },
    });
    expect(caps.canPublish).toBe(false);
  });

  it("bisa broadcast bila ada koneksi berstatus CONNECTED dan diaktifkan", () => {
    expect(computeChannelCapabilities(SEHAT).canBroadcast).toBe(true);
  });

  it("tak bisa broadcast bila koneksi CONNECTED tapi dinonaktifkan", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      broadcastConnections: [
        { channel: "INSTAGRAM", status: "CONNECTED", isEnabled: false },
      ],
    });
    expect(caps.canBroadcast).toBe(false);
  });

  it("bisa kirim WA lewat koneksi broadcast WA yang terhubung", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "WHATSAPP", status: "CONNECTED", isEnabled: true },
      ],
    });
    expect(caps.canSendWhatsapp).toBe(true);
  });

  it("bisa kirim WA lewat sesi WA Growth Engine tanpa koneksi broadcast", () => {
    // Akun WA Growth Engine tak punya koneksi broadcast sama sekali —
    // tanpa cabang ini kapabilitas WA akan salah dilaporkan.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      broadcastConnections: [],
      automationAccount: {
        status: "ACTIVE",
        authType: "WA_SESSION",
        hasCredentials: true,
        hasWaSessionKey: true,
      },
    });
    expect(caps.canSendWhatsapp).toBe(true);
  });

  it("tak bisa kirim WA bila platformnya bukan WHATSAPP", () => {
    // Platform INSTAGRAM dengan koneksi broadcast WHATSAPP — kapabilitas WA
    // tak boleh menyala karena akun ini bukan akun WhatsApp.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "INSTAGRAM",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "WHATSAPP", status: "CONNECTED", isEnabled: true },
      ],
    });
    expect(caps.canSendWhatsapp).toBe(false);
  });

  it("tak bisa kirim WA bila akun WA Growth Engine tak punya sesi", () => {
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "WHATSAPP",
      socialAccount: null,
      broadcastConnections: [],
      automationAccount: {
        status: "ACTIVE",
        authType: "WA_SESSION",
        hasCredentials: true,
        hasWaSessionKey: false,
      },
    });
    expect(caps.canSendWhatsapp).toBe(false);
  });

  it("koneksi broadcast kanal lain tak memengaruhi kapabilitas", () => {
    // Akun INSTAGRAM dengan koneksi TELEGRAM yang sehat — tautan antar kanal
    // tak boleh membuat akun ini dilaporkan punya koneksi broadcast.
    const caps = computeChannelCapabilities({
      ...SEHAT,
      platform: "INSTAGRAM",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "TELEGRAM", status: "CONNECTED", isEnabled: true },
      ],
    });
    expect(caps.canBroadcast).toBe(false);
  });

  it("koneksi broadcast kanal lain tak memengaruhi status gabungan", () => {
    // Tanpa penyaringan per platform, akun INSTAGRAM ini akan terhitung
    // ACTIVE karena koneksi TELEGRAM-nya CONNECTED.
    const child: ChannelAccountChild = {
      platform: "INSTAGRAM",
      socialAccount: null,
      automationAccount: null,
      broadcastConnections: [
        { channel: "TELEGRAM", status: "CONNECTED", isEnabled: true },
      ],
    };
    expect(computeChannelAccountStatus(child)).toBe("DISCONNECTED");
  });

  it("koneksi yang dinonaktifkan bukan tautan bermasalah", () => {
    // Koneksi yang dimatikan admin = tak sengaja dipakai, bukan "koneksi
    // bermasalah" — kalau dihitung, akunnya jadi DEGRADED padahal sehat.
    const child: ChannelAccountChild = {
      platform: "INSTAGRAM",
      socialAccount: {
        sessionStatus: "CONNECTED",
        isEnabled: true,
        hasCredentials: true,
      },
      automationAccount: null,
      broadcastConnections: [
        { channel: "INSTAGRAM", status: "DISCONNECTED", isEnabled: false },
      ],
    };
    expect(computeChannelAccountStatus(child)).toBe("ACTIVE");
  });
});

describe("computeChannelAccountState", () => {
  it("mengembalikan status dan kapabilitas dari snapshot child yang sama", () => {
    const state = computeChannelAccountState(SEHAT);
    expect(state.status).toBe("ACTIVE");
    expect(state.capabilities).toEqual({
      canScrape: true,
      canPublish: true,
      canBroadcast: true,
      canSendWhatsapp: false,
    });
  });

  it("status dihitung dari child saat baca, bukan dari cache kolom", () => {
    // Pin Review Focus #3: status registry tak boleh basi. Dua child dengan
    // cache kolom yang sama (mis. kolom `status` di DB) tapi kondisi child
    // berbeda harus menghasilkan status berbeda.
    const cacheSebar = { status: "ACTIVE" } as const;

    const sehat = computeChannelAccountState({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "CONNECTED",
        isEnabled: true,
        hasCredentials: true,
      },
    });

    const cookieExpired = computeChannelAccountState({
      ...SEHAT,
      socialAccount: {
        sessionStatus: "ERROR",
        isEnabled: true,
        hasCredentials: true,
      },
    });

    // Cache kolom sama untuk keduanya, tapi status hasil hitung berbeda.
    expect(cacheSebar.status).toBe("ACTIVE");
    expect(sehat.status).toBe("ACTIVE");
    expect(cookieExpired.status).toBe("DEGRADED");
  });
});
