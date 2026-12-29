#!/usr/bin/env bash
# =============================================================================
# dev-up.sh — menyalakan seluruh dependensi dev Sanata Construction.
#
# chiefly dipakai di mesin Linux dev (WSL / container):
#   1. PostgreSQL (cluster "main") dan Redis
#   2. Migrasi Prisma (idempoten — aman diulang)
#   3. Backend di http://localhost:5000
#   4. Frontend Next.js di http://localhost:5001
#
# Pakai:
#   ./scripts/dev-up.sh          # jalankan semua (blocking)
#   ./scripts/dev-up.sh --seed   # jalankan seed data awal juga
#
# Log:
#   /tmp/sanata-backend.log
#   /tmp/sanata-web.log
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

log() { printf '\033[36m[dev-up]\033[0m %s\n' "$*"; }
die() { printf '\033[31m[dev-up] %s\033[0m\n' "$*" >&2; exit 1; }

# --- 1. Pastikan .env ada -------------------------------------------------
if [ ! -f backend/.env ]; then
  log "backend/.env belum ada — menyalin dari backend/.env.example"
  cp backend/.env.example backend/.env
  log "backend/.env dibuat. WAJIB ganti DATABASE_URL + JWT secret sebelum dipakai."
fi
if [ ! -f frontend-next/.env.local ]; then
  log "frontend-next/.env.local belum ada — menyalin dari frontend-next/.env.example"
  cp frontend-next/.env.example frontend-next/.env.local
fi

# --- 2. PostgreSQL --------------------------------------------------------
if command -v pg_isready >/dev/null 2>&1; then
  if ! pg_isready -q; then
    log "menyalakan PostgreSQL"
    if command -v systemctl >/dev/null 2>&1; then
      systemctl start postgresql || service postgresql start || true
    else
      pg_ctlcluster 18 main start || true
    fi
  fi
  pg_isready || die "PostgreSQL tidak merespons di port 5432"
  log "PostgreSQL siap"
fi

# --- 3. Redis -------------------------------------------------------------
if command -v redis-cli >/dev/null 2>&1; then
  if ! redis-cli ping >/dev/null 2>&1; then
    log "menyalakan Redis"
    (redis-server --daemonize yes) || true
    sleep 1
  fi
  redis-cli ping >/dev/null 2>&1 && log "Redis siap"
fi

# --- 4. Migrasi + generate Prisma client ---------------------------------
# Prisma CLI membaca DATABASE_URL dari environment proses, bukan dari
# backend/.env. Jadi nilainya diekspor dulu di shell ini (tanpa dicetak).
log "menjalankan prisma generate + migrate deploy"
set -a
# shellcheck disable=SC1091
. "$ROOT/backend/.env"
set +a
npx prisma generate --schema backend/prisma/schema.prisma >/dev/null
npx prisma migrate deploy --schema backend/prisma/schema.prisma >/dev/null
log "skema database sinkron"

if [ "${1:-}" = "--seed" ]; then
  log "menjalankan seed data awal"
  npm run prisma:seed >/dev/null
  npm run prisma:seed:harga --workspace backend >/dev/null || true
  log "seed selesai"
fi

# --- 5. Backend + frontend ------------------------------------------------
# Idempotensi: matikan instance dev lama dulu. Tanpa ini, `npm run dev:up`
# kedua kalinya akan gagal EADDRINUSE pada :5001, dan wait-loop di bawah
# tetap melaporkan "SIAP" karena instance LAMA masih menjawab — hasil yang
# menyesatkan.
log "membersihkan instance dev sebelumnya (bila ada)"
stop_dev_processes() {
  # Backend: `tsx watch src/index.ts` dari workspace backend.
  pkill -f "tsx watch src/index.ts" 2>/dev/null || true
  # Frontend: proses `next dev -p 5001` beserta server turunannya.
  pkill -f "next dev -p 5001" 2>/dev/null || true
  pkill -f "next-server" 2>/dev/null || true

  # Tunggu port 5000 & 5001 benar-benar bebas (maks 15 detik).
  for _ in $(seq 1 15); do
    if ! (exec 3<>/dev/tcp/127.0.0.1/5000) 2>/dev/null &&
       ! (exec 3<>/dev/tcp/127.0.0.1/5001) 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  die "port 5000/5001 masih dipakai proses lain — hentikan manual lalu ulangi"
}
stop_dev_processes
log "port 5000 & 5001 bebas"

log "menyalakan backend di http://localhost:5000"
nohup npm run dev:backend >/tmp/sanata-backend.log 2>&1 &
BACKEND_PID=$!

log "menyalakan frontend di http://localhost:5001"
nohup npm run dev:web >/tmp/sanata-web.log 2>&1 &
FRONTEND_PID=$!

# --- 6. Tunggu keduanya siap ----------------------------------------------
for i in $(seq 1 60); do
  # Kalau salah satu proses sudah mati, jangan tunggu lagi — akan menggantung
  # 120 detik hanya untuk melaporkan failure yang sudah pasti.
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    die "proses backend berhenti saat start. Cek /tmp/sanata-backend.log"
  fi
  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    die "proses frontend berhenti saat start. Cek /tmp/sanata-web.log"
  fi

  b=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:5000/health || true)
  w=$(curl -s -o /dev/null -w '%{http_code}' http://localhost:5001/ || true)
  if [ "$b" = "200" ] && [ "$w" = "200" ]; then
    log "SIAP"
    echo
    echo "  Frontend : http://localhost:5001"
    echo "  Admin    : http://localhost:5001/admin/login   (admin@sanatagroup.id / admin123)"
    echo "  Client   : http://localhost:5001/client/login  (demo@sanatagroup.id / Demo123!)"
    echo "  API      : http://localhost:5000/api"
    echo "  Health   : http://localhost:5000/health"
    echo
    exit 0
  fi
  sleep 2
done

die "backend/frontend belum siap dalam 120 detik. Cek /tmp/sanata-backend.log dan /tmp/sanata-web.log"
