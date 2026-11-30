import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
