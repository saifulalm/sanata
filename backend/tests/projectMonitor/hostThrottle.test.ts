import { afterEach, describe, expect, it } from "vitest";
import {
  awaitHostGate,
  resetHostGate,
} from "@/services/projectMonitor/discovery/hostThrottle";

/**
 * Jeda antar request ke host yang sama.
 *
 * Modul membaca `PROJECT_MONITOR_MIN_HOST_INTERVAL_MS` SETIAP
 * pemanggilan, jadi test bisa mengatur jeda sendiri tanpa memuat ulang
 * modul.
 */

/** Nilai environment asli — dikembalikan setelah tiap test. */
const ENV_ASLI = process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS;

afterEach(() => {
  resetHostGate();
  if (ENV_ASLI === undefined) {
    delete process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS;
  } else {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = ENV_ASLI;
  }
});

describe("awaitHostGate", () => {
  it(" tidak menunggu pada request pertama ke host", async () => {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "5000";

    const mulai = Date.now();
    await awaitHostGate("https://www.threads.net/tag/bangunrumah");
    const selisih = Date.now() - mulai;

    expect(selisih).toBeLessThan(1000);
  });

  it(" menunggu jeda minimum pada request berikutnya ke host yang sama", async () => {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "300";

    await awaitHostGate("https://www.threads.net/tag/bangunrumah");

    const mulai = Date.now();
    await awaitHostGate("https://www.threads.net/search?q=bangunrumah");
    const selisih = Date.now() - mulai;

    expect(selisih).toBeGreaterThanOrEqual(250);
  });

  it(" menghitung jeda per PEMILIK host — Threads & Instagram satu pemilik Meta", async () => {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "300";

    await awaitHostGate("https://www.threads.net/tag/bangunrumah");

    const mulai = Date.now();
    // Domain berbeda, tapi pemilik sama (Meta) — jadi HARUS dijeda.
    await awaitHostGate("https://www.instagram.com/sudutsipil/");
    const selisih = Date.now() - mulai;

    expect(selisih).toBeGreaterThanOrEqual(250);
  });

  it(" tidak menjeda host yang berbeda", async () => {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "5000";

    await awaitHostGate("https://www.threads.net/tag/bangunrumah");

    const mulai = Date.now();
    await awaitHostGate("https://www.bing.com/news/search?q=bangun+rumah");
    const selisih = Date.now() - mulai;

    expect(selisih).toBeLessThan(1000);
  });

  it(" tidak menjeda bila jeda dimatikan lewat environment", async () => {
    process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "0";

    await awaitHostGate("https://www.threads.net/tag/bangunrumah");

    const mulai = Date.now();
    await awaitHostGate("https://www.threads.net/search?q=bangunrumah");
    const selisih = Date.now() - mulai;

    expect(selisih).toBeLessThan(500);
  });
});
