import { describe, expect, it } from "vitest";
import {
  planBackfill,
  type LegacyAutomationAccount,
  type LegacyBroadcastConnection,
  type LegacySocialAccount,
} from "@/services/accountRegistry/backfill";

/** Akun publish Threads. */
const SOCIAL: LegacySocialAccount = {
  id: "soc-1",
  platform: "THREADS",
  username: "sanata",
  displayName: "Sanata",
  label: "Akun publish",
};

/** Akun scraping untuk akun yang sama. */
const AUTOMATION: LegacyAutomationAccount = {
  id: "auto-1",
  platform: "THREADS",
  username: "sanata",
  label: "Akun scraping",
  socialAccountId: "soc-1",
};

/** Koneksi WhatsApp OpenWA tanpa akun media sosial. */
const KONEKSI_WA: LegacyBroadcastConnection = {
  id: "konek-1",
  channel: "WHATSAPP",
  accountKey: "gateway-openwa",
  label: "Gateway OpenWA",
  socialAccountId: null,
};

describe("planBackfill", () => {
  it("membuat satu baris registry per akun publish", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "THREADS",
      username: "sanata",
      socialAccountId: "soc-1",
      automationAccountId: null,
      origin: "social_account",
    });
  });

  it("menggabungkan akun publish dan scraping dengan username sama jadi satu baris", () => {
    // Ini kondisi inti: satu akun ada di dua tabel legacy. Hasilnya harus
    // SATU baris registry dengan dua FK terisi — bukan dua baris.
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [AUTOMATION],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0].socialAccountId).toBe("soc-1");
    expect(plan.accounts[0].automationAccountId).toBe("auto-1");
  });

  it("menggabungkan akun scraping ke baris publish bila socialAccountId terisi", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [{ ...AUTOMATION, platform: "INSTAGRAM" }],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    // Platform ikut dari akun publish — FK `socialAccountId` yang menentukan.
    expect(plan.accounts[0].platform).toBe("THREADS");
    expect(plan.accounts[0].automationAccountId).toBe("auto-1");
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it("membuat baris baru bila akun scraping tak tertaut dan tak ada baris kembar", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [{ ...AUTOMATION, socialAccountId: null }],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "THREADS",
      username: "sanata",
      socialAccountId: null,
      automationAccountId: "auto-1",
      origin: "automation_account",
    });
  });

  it("membuat baris registry dari koneksi broadcast tanpa akun media sosial", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [KONEKSI_WA],
    });

    expect(plan.accounts).toHaveLength(1);
    expect(plan.accounts[0]).toMatchObject({
      platform: "WHATSAPP",
      username: "gateway-openwa",
      origin: "broadcast_connection",
    });
    expect(plan.connectionAssignments).toEqual([
      { connectionId: "konek-1", platform: "WHATSAPP", username: "gateway-openwa" },
    ]);
  });

  it("memetakan platform koneksi broadcast sesuai kanalnya", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [
        { ...KONEKSI_WA, id: "konek-2", channel: "EMAIL", accountKey: "smtp-utama" },
        { ...KONEKSI_WA, id: "konek-3", channel: "TELEGRAM", accountKey: "bot-utama" },
      ],
    });

    expect(plan.accounts.map((a) => a.platform).sort()).toEqual(["EMAIL", "TELEGRAM"]);
  });

  it("menautkan koneksi broadcast yang punya socialAccountId ke baris registry itu", () => {
    const plan = planBackfill({
      socialAccounts: [SOCIAL],
      automationAccounts: [],
      broadcastConnections: [
        { ...KONEKSI_WA, channel: "THREADS", accountKey: "sanata", socialAccountId: "soc-1" },
      ],
    });

    // Tak boleh membuat baris baru — akunnya sudah ada.
    expect(plan.accounts).toHaveLength(1);
    expect(plan.connectionAssignments).toEqual([
      { connectionId: "konek-1", platform: "THREADS", username: "sanata" },
    ]);
  });

  it("mengabaikan akun dengan platform yang tak dikenal", () => {
    const plan = planBackfill({
      socialAccounts: [{ ...SOCIAL, platform: "TIKTOK" }],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(0);
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it("menghasilkan rencana kosong bila tak ada data legacy", () => {
    const plan = planBackfill({
      socialAccounts: [],
      automationAccounts: [],
      broadcastConnections: [],
    });

    expect(plan.accounts).toHaveLength(0);
    expect(plan.connectionAssignments).toHaveLength(0);
  });
});
