/**
 * Setup global untuk test backend.
 *
 * Menonaktifkan jeda antar request ke host yang sama (≥20 detik) saat
 * test berjalan — jeda itu untuk keselamatan IP di produksi, bukan
 * untuk test. Tanpa ini, suite discovery akan menggantung belasan
 * detik per pemanggilan Meta.
 *
 * Nilai environment dibaca modul `projectMonitor/discovery/hostThrottle`
 * SETIAP pemanggilan, jadi cukup di-set sekali di sini.
 */

process.env.PROJECT_MONITOR_MIN_HOST_INTERVAL_MS = "0";
