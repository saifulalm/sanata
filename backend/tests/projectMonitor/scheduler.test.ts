import { describe, expect, it } from "vitest";
import cron from "node-cron";
import { isValidProjectCron } from "@/services/projectMonitor/scheduler";

describe("isValidProjectCron", () => {
  it(" menerima cron harian bawaan", () => {
    expect(isValidProjectCron("17 6 * * *")).toBe(true);
  });

  it(" menolak cron tak valid", () => {
    expect(isValidProjectCron("bukan cron")).toBe(false);
  });

  it(" menolak cron kosong", () => {
    expect(isValidProjectCron("")).toBe(false);
  });

  it(" konsistensi dengan validator node-cron", () => {
    for (const expr of ["17 6 * * *", "0 3 * * 1", "bukan cron", ""]) {
      expect(isValidProjectCron(expr)).toBe(cron.validate(expr));
    }
  });
});
