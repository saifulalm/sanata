import { createApp } from "@/app";
import { env } from "@/config/env";
import { logger } from "@/lib/logger";
import { ensureWorkforceRoles } from "@/services/workforceRole.service";
import { initSocketIO } from "@/lib/socket";
import {
  reloadAllScheduleTasks,
  stopAllScheduleTasks,
} from "@/services/scrapeScheduler.service";
import {
  reloadAllScheduleTasks as reloadAllTopicScheduleTasks,
  stopAllScheduleTasks as stopAllTopicScheduleTasks,
} from "@/services/socialTopicScheduler.service";
import {
  reloadAllProjectWatchTasks,
  stopAllProjectWatchTasks,
} from "@/services/projectMonitor/scheduler";
import { createServer } from "http";

async function bootstrap() {
  await ensureWorkforceRoles();

  const app = createApp();

  // Socket.IO integration — attach to the same HTTP server as Express
  const httpServer = createServer(app);
  initSocketIO(httpServer);

  // Port yang sudah dipakai harus menghasilkan pesan yang bisa dibaca.
  //
  // Tanpa handler `error`, `listen()` melempar error sebagai 'error' event
  // yang tak tertangani — Node lalu membunuh proses dengan pesan stack
  // mentah tanpa hint apa pun. Akibatnya restart backend saat instance
  // lama masih memegang port terlihat seperti crash acak.
  httpServer.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      logger.error(
        `Port ${env.port} sedang dipakai proses lain. ` +
          `Hentikan instance backend yang lama (mis. "taskkill /PID <pid> /F") lalu jalankan ulang.`
      );
    } else {
      logger.error("Gagal menjalankan HTTP server:", error);
    }
    process.exit(1);
  });

  httpServer.listen(env.port, () => {
    logger.info(`Sanata API + Socket.IO listening on http://localhost:${env.port}`);
  });

  // Mendaftarkan kembali jadwal scraping otomatis yang aktif di database.
  //
  // Dilakukan setelah server listen supaya kegagalan registrasi cron tidak
  // memblokir start API — backend tetap harus melayani request lain.
  //
  // Dua scheduler terpisah (harga & topik). Kegagalan satu tidak boleh
  // mematikan yang lain, jadi masing-masing dibungkus try/catch terpisah.
  try {
    await reloadAllScheduleTasks();
  } catch (error) {
    logger.error("Gagal mendaftarkan jadwal scraping otomatis:", error);
  }

  try {
    await reloadAllTopicScheduleTasks();
  } catch (error) {
    logger.error("Gagal mendaftarkan jadwal scraping topik otomatis:", error);
  }

  // Jadwal pantauan proyek (ProjectWatch) — harian, konfigurasi per
  // pantauan. Kegagalan registrasi tak boleh memblokir start API.
  try {
    await reloadAllProjectWatchTasks();
  } catch (error) {
    logger.error("Gagal mendaftarkan jadwal pantauan proyek:", error);
  }
}

bootstrap().catch((err) => {
  logger.error("Failed to start server", err);
  process.exit(1);
});

// Matikan task cron saat proses dihentikan supaya tidak ada eksekusi
// yang menggantung setelah backend dimatikan.
function shutdownScheduler() {
  try {
    stopAllScheduleTasks();
  } catch (error) {
    logger.error("Gagal menghentikan scheduler scraping:", error);
  }
  try {
    stopAllTopicScheduleTasks();
  } catch (error) {
    logger.error("Gagal menghentikan scheduler scraping topik:", error);
  }
  try {
    stopAllProjectWatchTasks();
  } catch (error) {
    logger.error("Gagal menghentikan scheduler pantauan proyek:", error);
  }
}

process.on("SIGINT", shutdownScheduler);
process.on("SIGTERM", shutdownScheduler);
