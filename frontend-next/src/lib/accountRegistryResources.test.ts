import { describe, expect, it } from "vitest";
import {
  CHANNEL_PLATFORM_LABELS,
  CHANNEL_STATUS_LABELS,
  channelStatusTone,
} from "@/lib/accountRegistryResources";

describe("label registry akun", () => {
  it("mempunyai label untuk seluruh platform registry", () => {
    for (const platform of [
      "INSTAGRAM",
      "THREADS",
      "FACEBOOK",
      "WHATSAPP",
      "TELEGRAM",
      "EMAIL",
    ] as const) {
      expect(CHANNEL_PLATFORM_LABELS[platform]).toBeTruthy();
    }
  });

  it("mempunyai label untuk seluruh status registry", () => {
    for (const status of ["ACTIVE", "DEGRADED", "DISCONNECTED"] as const) {
      expect(CHANNEL_STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it("status DEGRADED memakai tone warning", () => {
    // DEGRADED adalah kondisi baru yang selama ini tak terlihat — harus
    // menonjol di panel, bukan terlihat seperti kondisi sehat.
    expect(channelStatusTone("DEGRADED")).toBe("warning");
  });

  it("status ACTIVE memakai tone success dan DISCONNECTED memakai danger", () => {
    expect(channelStatusTone("ACTIVE")).toBe("success");
    expect(channelStatusTone("DISCONNECTED")).toBe("danger");
  });
});
