import { describe, expect, it } from "vitest";
import {
  channelAccountCreateSchema,
  channelAccountListSchema,
  channelAccountUpdateSchema,
} from "@/validators/accountRegistry.validator";

describe("channelAccountListSchema", () => {
  it("menerima platform dan status yang valid", () => {
    const parsed = channelAccountListSchema.parse({
      platform: "INSTAGRAM",
      status: "DEGRADED",
    });
    expect(parsed.platform).toBe("INSTAGRAM");
    expect(parsed.status).toBe("DEGRADED");
  });

  it("menerima query kosong", () => {
    expect(channelAccountListSchema.parse({})).toEqual({});
  });

  it("menolak platform yang tak dikenal", () => {
    expect(() =>
      channelAccountListSchema.parse({ platform: "TIKTOK" })
    ).toThrow();
  });

  it("menolak status yang tak dikenal", () => {
    expect(() =>
      channelAccountListSchema.parse({ status: "SEHAT" })
    ).toThrow();
  });
});

describe("channelAccountCreateSchema", () => {
  it("menerima username yang valid", () => {
    const parsed = channelAccountCreateSchema.parse({
      platform: "WHATSAPP",
      username: "sanata",
    });
    expect(parsed.username).toBe("sanata");
  });

  it("memangkas spasi di username", () => {
    const parsed = channelAccountCreateSchema.parse({
      platform: "WHATSAPP",
      username: "  sanata  ",
    });
    expect(parsed.username).toBe("sanata");
  });

  it("menolak username kosong", () => {
    expect(() =>
      channelAccountCreateSchema.parse({ platform: "WHATSAPP", username: "" })
    ).toThrow();
  });

  it("menolak username yang terlalu panjang", () => {
    expect(() =>
      channelAccountCreateSchema.parse({
        platform: "WHATSAPP",
        username: "a".repeat(121),
      })
    ).toThrow();
  });
});

describe("channelAccountUpdateSchema", () => {
  it("menerima perubahan label saja", () => {
    const parsed = channelAccountUpdateSchema.parse({ label: "Kampanye IG" });
    expect(parsed.label).toBe("Kampanye IG");
  });

  it("menerima attach dan detach", () => {
    const parsed = channelAccountUpdateSchema.parse({
      socialAccountId: "soc-1",
      automationAccountId: null,
    });
    expect(parsed.socialAccountId).toBe("soc-1");
    expect(parsed.automationAccountId).toBeNull();
  });

  it("menolak id akun yang bukan string", () => {
    expect(() =>
      channelAccountUpdateSchema.parse({ socialAccountId: 123 })
    ).toThrow();
  });
});
