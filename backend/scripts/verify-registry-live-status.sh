#!/usr/bin/env bash
# Uji Review Focus #3: status registry dihitung dari child saat baca.
# Ubah status child di DB, lalu baca registry lewat API — status harus ikut berubah
# TANPA menulis ulang baris registry.
#
# Skrip ini mengubah data uji sementara lalu memulihkannya (child -> CONNECTED).
set -u
API=${API:-http://localhost:5000/api}
HELPER="npx tsx scripts/registry-live-status-helper.ts"

TOK=$(curl -s -m 8 -X POST "$API/auth/login" -H "Content-Type: application/json" \
  -d '{"email":"admin@sanatagroup.id","password":"admin123"}' \
  | python -c "import sys,json; d=json.load(sys.stdin); print(d.get('data',{}).get('accessToken') or d.get('accessToken') or '')")
if [ -z "$TOK" ]; then
  echo "GAGAL: token admin tak diperoleh" >&2
  exit 1
fi
AUTH="Authorization: Bearer $TOK"

echo "=== SEBELUM: status child broadcast WA di-DB vs status registry ==="
$HELPER show 2>&1 | grep -v "npm notice"

CONN=$($HELPER id 2>/dev/null | tail -1 | tr -d '\r')
if [ -z "$CONN" ]; then
  echo "GAGAL: id koneksi tak ditemukan" >&2
  exit 1
fi
echo "conn id = $CONN"

# Jaring pengaman: apa pun yang terjadi (error, Ctrl+C, timeout), child dipulihkan
# ke CONNECTED supaya data produksi tak tertinggal dalam status uji.
restore_child() {
  $HELPER set CONNECTED >/dev/null 2>&1 || true
}
trap restore_child EXIT INT TERM

echo "=== API: status registry SEBELUM perubahan child ==="
curl -s -m 8 "$API/accounts" -H "$AUTH" | python -c "
import sys,json
for a in json.load(sys.stdin)['data']:
    if a['status']=='ACTIVE':
        print('  ',a['username'],'status=',a['status'],'storedStatus=',a.get('storedStatus'))
"

echo "=== Ubah status child -> ERROR (tanpa menyentuh baris registry) ==="
$HELPER set ERROR 2>&1 | grep -v "npm notice"

echo "=== API: status registry SESUDAH perubahan child (harus ikut berubah) ==="
curl -s -m 8 "$API/accounts" -H "$AUTH" | python -c "
import sys,json
for a in json.load(sys.stdin)['data']:
    for c in a.get('broadcastConnections') or []:
        if c['id']=='$CONN':
            print('  ',a['username'],'status=',a['status'],'storedStatus=',a.get('storedStatus'),'| child status=',c['status'])
"

echo "=== Kembalikan child ke CONNECTED ==="
$HELPER set CONNECTED 2>&1 | grep -v "npm notice"

echo "=== API final ==="
curl -s -m 8 "$API/accounts/summary" -H "$AUTH" | head -c 200; echo