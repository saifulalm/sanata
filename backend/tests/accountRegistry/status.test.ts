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
    expect(schema).toMatch(/channelAccount\s+ChannelAccount\?\s*\n/);
  });
});
