/**
 * Adapter logger untuk Baileys.
 *
 * Baileys v6/sniffies membutuhkan logger berbentuk pino: harus punya
 * `level`, `child()`, dan level `trace/debug/info/warn/error` dengan
 * signature `(obj, msg)`. Winston tidak memenuhi kontrak itu, sehingga
 * socket akan gagal dibuat dengan error "logger.child is not a function".
 *
 * Adapter ini menerjemahkan log Baileys ke logger winston milik aplikasi
 * supaya tetap satu sumber log.
 */

import { logger as appLogger } from "@/lib/logger";

export interface BaileysLogger {
  level: string;
  child(bindings: Record<string, unknown>): BaileysLogger;
  trace(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

/** Level winston tidak punya "trace", jadi dipetakan ke "debug". */
const LEVEL_MAP: Record<string, string> = {
  trace: "debug",
  silly: "debug",
  debug: "debug",
  info: "info",
  warn: "warn",
  error: "error",
};

function createBaileysLogger(bindings: Record<string, unknown>): BaileysLogger {
  const emit = (level: string, obj: unknown, msg?: string) => {
    const message =
      typeof msg === "string" && msg.length > 0
        ? msg
        : typeof obj === "string"
          ? obj
          : "baileys";
    const meta =
      typeof obj === "object" && obj !== null ? (obj as Record<string, unknown>) : {};

    // Level `trace` tidak dikenal winston — dipetakan ke `debug`.
    const target = LEVEL_MAP[level] ?? "debug";
    appLogger.log(target, message, { ...bindings, ...meta });
  };

  return {
    level: "info",
    child(childBindings: Record<string, unknown>) {
      return createBaileysLogger({ ...bindings, ...childBindings });
    },
    trace: (obj, msg) => emit("trace", obj, msg),
    debug: (obj, msg) => emit("debug", obj, msg),
    info: (obj, msg) => emit("info", obj, msg),
    warn: (obj, msg) => emit("warn", obj, msg),
    error: (obj, msg) => emit("error", obj, msg),
  };
}

/** Logger siap pakai untuk semua socket Baileys. */
export const baileysLogger: BaileysLogger = createBaileysLogger({ module: "baileys" });
