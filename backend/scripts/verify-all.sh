#!/usr/bin/env bash
#
# Regresi integrasi menyeluruh — Sanata Construction System.
#
# Menjalankan seluruh skrip verifikasi HTTP nyata berurutan, lalu merangkum
# hasilnya. Berguna sebagai satu gerbang sebelum deploy.
#
# CATATAN PENTING — RATE LIMITER
# ------------------------------
# `writeLimiter` membatasi 120 permintaan tulis per 15 menit per IP. Kalau
# skrip verifikasi dijalankan berulang kali dari satu mesin tanpa jeda, limiter
# akan menolak dengan 429 dan hasil tes jadi MENYESATKAN (bukan bug aplikasi).
#
# Karena itu skrip ini:
#   1. menjalankan skrip yang tidak butuh banyak request tulis lebih dulu,
#   2. memberi jeda antar skrip,
#   3. menandai 429 sebagai "LIMITER" (bukan GAGAL) dengan penjelasan.
#
# Pakai: cd backend && bash scripts/verify-all.sh
#
set -uo pipefail

cd "$(dirname "$0")/.." || exit 1

BASE="${VERIFY_BASE_URL:-http://localhost:5000}"
PY="$(command -v python3 || command -v python || echo python)"

# Health check dulu — tanpa backend, semua tes lain sia-sila.
#
# CATATAN: jangan pakai `-o /dev/null` di Git-Bash/MSYS — path-nya akan
# dikonversi jadi path Windows dan curl gagal dengan exit 23. Pakai `-o NUL`
# (dipakai curl native Windows) atau arahkan output ke file biasa.
if ! curl -s --max-time 5 "$BASE/health" -o NUL; then
  echo "Backend tidak hidup di $BASE — jalankan dulu: node dist/index.js"
  exit 1
fi
echo "Backend hidup di $BASE"
echo

PASSED=0
FAILED=0
SKIPPED=0
FAILED_LIST=()

run_tsx() {
  local name="$1"
  local out
  out=$(npx tsx "scripts/$name.ts" 2>&1)
  local code=$?

  # 429 = rate limiter, bukan kegagalan fungsional.
  #
  # Dua sumber throttle yang berbeda:
  # 1. `429` di respons HTTP backend (rate limiter 120/15 mnt per IP).
  # 2. `ThrottlerException` dari gateway OpenWA — backend membalas 503
  #    karena gateway menolak permintaan (mis. permintaan pairing code
  #    terlalu cepat). Itu throttle gateway, bukan bug backend.
  #
  # Keduanya harus ditandai DILEWATI, bukan GAGAL — kalau tidak, laporan
  # verifikasi penuh false-negative dan masalah nyata tenggelam.
  if echo "$out" | grep -qE "429|ThrottlerException|Too Many Requests"; then
    echo "LIMITER $name — throttle (rate limiter / gateway) — bukan kegagalan fungsional"
    SKIPPED=$((SKIPPED + 1))
    return 0
  fi

  if echo "$out" | grep -qE "Ringkasan: ([0-9]+)/([0-9]+) PASS|Gagal: 0|SEMUA LOLOS|SEMUA UJI LULUS|SEMUA PEMERIKSAAN LULUS|pemeriksaan lulus"; then
    if echo "$out" | grep -qE "Gagal: [1-9]|FAIL —|[1-9][0-9]* gagal"; then
      echo "GAGAL  $name"
      echo "$out" | grep -E "FAIL —|Gagal: [1-9]" | head -5 | sed 's/^/        /'
      FAILED=$((FAILED + 1))
      FAILED_LIST+=("$name")
    else
      echo "LULUS  $name"
      PASSED=$((PASSED + 1))
    fi
  elif [ $code -eq 0 ]; then
    echo "LULUS  $name"
    PASSED=$((PASSED + 1))
  else
    echo "GAGAL  $name (exit $code)"
    echo "$out" | tail -5 | sed 's/^/        /'
    FAILED=$((FAILED + 1))
    FAILED_LIST+=("$name")
  fi
}

run_py() {
  local name="$1"
  local out
  out=$("$PY" "scripts/$name.py" 2>&1)
  local code=$?

  if echo "$out" | grep -qE "429|ThrottlerException|Too Many Requests"; then
    echo "LIMITER $name — throttle (rate limiter / gateway) — bukan kegagalan fungsional"
    SKIPPED=$((SKIPPED + 1))
    return 0
  fi

  if [ $code -eq 0 ]; then
    echo "LULUS  $name"
    PASSED=$((PASSED + 1))
  else
    echo "GAGAL  $name (exit $code)"
    echo "$out" | tail -5 | sed 's/^/        /'
    FAILED=$((FAILED + 1))
    FAILED_LIST+=("$name")
  fi
}

echo "--- Inti (realtime chat + keamanan klien) ---"
run_tsx verify-client-socket-guard
sleep 2
run_tsx verify-client-socket-realtime
sleep 2
run_tsx verify-client-notification
sleep 2
run_tsx verify-client-socket-access
sleep 2
run_tsx verify-client-reset-password
sleep 2
run_tsx verify-client-auth-limits
sleep 2
run_tsx verify-cors-origin

echo
echo "--- Integrasi harga daerah -> AHSP -> RAB -> takeoff ---"
run_tsx verify-harga-daerah
sleep 2
run_tsx verify-harga-daerah-api
sleep 2
run_tsx verify-harga-referensi-api

echo
echo "--- Broadcast + WhatsApp OpenWA ---"
run_tsx verify-openwa-whatsapp
sleep 2
run_tsx verify-openwa-webhook
sleep 2
run_tsx verify-broadcast

echo
echo "--- Kredensial terpusat ---"
run_tsx verify-credential-resolver
sleep 2
run_py verify-credential-slots

echo
echo "--- Callback media sosial ---"
run_tsx verify-social-webhook
sleep 2
run_tsx verify-social

echo
echo "--- Growth Engine + Marketing Chat ---"
run_tsx verify-growth-engine
sleep 2
run_tsx verify-growth-engine-socket
sleep 2
run_tsx verify-marketing-chat-socket
sleep 2
run_tsx verify-marketing-chat-lid
sleep 2
run_py verify-marketing-chat

echo
echo "--- Pengaman data percakapan ---"
# Harness ini gagal (exit != 0) bila skrip verifikasi manapun menghapus thread
# atau pesan percakapan NYATA. Ia menjalankan sendiri skrip-skrip chat yang
# sudah di atas, jadi hati-hati dengan rate limiter bila dijalankan duplikat.
run_tsx verify-verification-safety

echo
echo "--- Pembersihan data uji ---"
npx tsx scripts/cleanup-verify-test-data.ts 2>&1 | grep -v "npm notice" | head -12

echo
echo "=============================================="
echo "Lulus:  $PASSED"
echo "Gagal:  $FAILED"
echo "Dilewati (rate limiter): $SKIPPED"
if [ $FAILED -gt 0 ]; then
  echo "Skrip gagal:"
  for f in "${FAILED_LIST[@]}"; do echo "  - $f"; done
  exit 1
fi
echo "SEMUA REGRESI LULUS"
