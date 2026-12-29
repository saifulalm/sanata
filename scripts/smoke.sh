#!/usr/bin/env bash
# Smoke test singkat: cek API backend + halaman frontend.
set -u
BASE_API="http://localhost:5000"
BASE_WEB="http://localhost:5001"

curl -s -X POST "$BASE_API/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}' \
  -o /tmp/smoke-login.json

TOKEN=$(grep -o '"accessToken":"[^"]*"' /tmp/smoke-login.json | cut -d'"' -f4)
if [ -z "$TOKEN" ]; then
  echo "LOGIN GAGAL:"; head -c 300 /tmp/smoke-login.json; echo; exit 1
fi
echo "login: OK"

for p in /health /api/dashboard/summary /api/harga-referensi /api/project-monitor/watches /api/growth-engine/accounts /api/ai/seo/social/platforms; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$BASE_API$p")
  echo "API  $p -> $code"
done

for p in / /admin/login /client/login /admin/seo /admin/referensi-harga /admin/growth-engine; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_WEB$p")
  echo "WEB  $p -> $code"
done
