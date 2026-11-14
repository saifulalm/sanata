"""
Verifikasi API Jadwal Scraping Topik Media Sosial.

Menjalankan siklus CRUD lengkap terhadap backend yang sedang hidup:
  1. Login admin@sanatagroup.id / admin123
  2. GET  /social-topics/schedules        -> daftar (harus 200, bukan 404)
  3. GET  /social-topics/schedules/runs   -> log eksekusi (harus 200)
  4. POST /social-topics/schedules        -> buat jadwal (harus 201)
  5. GET  /social-topics/schedules/:id    -> detail (harus 200)
  6. PUT  /social-topics/schedules/:id    -> ubah (harus 200)
  7. POST /social-topics/schedules/:id/run -> jalankan manual (harus 200)
  8. Validasi: cron ngawur harus 400, handle id ngawur harus 404
  9. Tanpa token harus 401
 10. DELETE /social-topics/schedules/:id  -> hapus (harus 200)

Jalankan dari folder `backend`:
    python3 scripts/verify-topic-schedule-api.py
"""

import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("API_BASE", "http://localhost:5000/api")
EMAIL = os.environ.get("ADMIN_EMAIL", "admin@sanatagroup.id")
PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")

failures = []
checks = 0


def request(method, path, body=None, token=None):
    """Kirim request HTTP dan kembalikan (status, payload)."""
    url = f"{BASE}{path}"
    data = None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        data = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8")
        try:
            return err.code, json.loads(raw)
        except json.JSONDecodeError:
            return err.code, {"raw": raw}


def check(label, condition, detail=""):
    global checks
    checks += 1
    if condition:
        print(f"  OK   {label}")
    else:
        print(f"  FAIL {label} — {detail}")
        failures.append(label)


print("=== Verifikasi API Jadwal Scraping Topik ===\n")

# ---------------------------------------------------------------- 1. login
print("[1] Login admin")
status, payload = request(
    "POST", "/auth/login", {"email": EMAIL, "password": PASSWORD}
)
check("login 200", status == 200, f"status={status} {payload}")
if status != 200:
    print("\nGagal login — backend mungkin belum jalan atau kredensial berubah.")
    sys.exit(1)

token = payload.get("data", {}).get("accessToken")
if not token:
    token = payload.get("data", {}).get("token") or payload.get("accessToken")
check("accessToken ada", bool(token), str(payload)[:200])
if not token:
    sys.exit(1)

# ------------------------------------------------------- 2. daftar jadwal
print("\n[2] GET /social-topics/schedules")
status, payload = request("GET", "/social-topics/schedules", token=token)
check("status 200", status == 200, f"status={status} {payload}")
check("punya array data", isinstance(payload.get("data"), list), str(payload)[:200])
check("punya meta.summary", "summary" in (payload.get("meta") or {}), str(payload.get("meta")))
check(
    "punya meta.scheduler",
    "scheduler" in (payload.get("meta") or {}),
    str(payload.get("meta")),
)
summary = (payload.get("meta") or {}).get("summary") or {}
for key in ("total", "active", "failedLastRun", "nextRunAt"):
    check(f"summary.{key} ada", key in summary, str(summary))

# ------------------------------------------------------------ 3. log run
print("\n[3] GET /social-topics/schedules/runs")
status, payload = request("GET", "/social-topics/schedules/runs", token=token)
check("status 200 (bukan 404)", status == 200, f"status={status} {payload}")
check("punya array data", isinstance(payload.get("data"), list), str(payload)[:200])

# ---------------------------------------------------------- 4. buat jadwal
print("\n[4] POST /social-topics/schedules (buat)")
schedule_payload = {
    "name": "Verifikasi Jadwal Topik Uji",
    "description": "Jadwal uji verifikasi integrasi",
    "keyword": "konstruksi jakarta",
    "sources": ["GOOGLE_NEWS"],
    "limitPerSource": 3,
    "cronExpression": "0 7 * * *",
    "timezone": "Asia/Jakarta",
    "saveTopics": True,
    "isActive": True,
}
status, payload = request("POST", "/social-topics/schedules", schedule_payload, token)
check("status 201", status == 201, f"status={status} {payload}")
created = payload.get("data") or {}
schedule_id = created.get("id")
check("id_schedule ada", bool(schedule_id), str(payload)[:300])
check("cron tersimpan", created.get("cronExpression") == "0 7 * * *", str(created))
check("keyword tersimpan", created.get("keyword") == "konstruksi jakarta", str(created))
check(
    "sources jadi array",
    isinstance(created.get("sources"), list) and "GOOGLE_NEWS" in created.get("sources"),
    str(created.get("sources")),
)
check("nextRunAt terisi", created.get("nextRunAt") is not None, str(created))
check("timezone default Asia/Jakarta", created.get("timezone") == "Asia/Jakarta", str(created))

if not schedule_id:
    print("\nJadwal gagal dibuat — uji berikutnya dilewati.")
    sys.exit(1)

# ------------------------------------------------------------ 5. detail
print("\n[5] GET /social-topics/schedules/:id")
status, payload = request("GET", f"/social-topics/schedules/{schedule_id}", token=token)
check("status 200", status == 200, f"status={status} {payload}")
detail = payload.get("data") or {}
check("punya array runs", isinstance(detail.get("runs"), list), str(detail)[:200])
check("keyword cocok", detail.get("keyword") == "konstruksi jakarta", str(detail)[:200])

# -------------------------------------------------------------- 6. ubah
print("\n[6] PUT /social-topics/schedules/:id (ubah)")
update_payload = {
    "name": "Verifikasi Jadwal Topik Uji (diubah)",
    "limitPerSource": 5,
}
status, payload = request("PUT", f"/social-topics/schedules/{schedule_id}", update_payload, token)
check("status 200", status == 200, f"status={status} {payload}")
updated = payload.get("data") or {}
check("nama berubah", updated.get("name") == "Verifikasi Jadwal Topik Uji (diubah)", str(updated)[:200])
check("limit berubah", updated.get("limitPerSource") == 5, str(updated)[:200])
check(
    "cron tidak berubah (update parsial)",
    updated.get("cronExpression") == "0 7 * * *",
    str(updated)[:200],
)
check(
    "timezone tidak berubah (update parsial)",
    updated.get("timezone") == "Asia/Jakarta",
    str(updated)[:200],
)

# --------------------------------------------------------- 7. jalankan
print("\n[7] POST /social-topics/schedules/:id/run (eksekusi manual)")
status, payload = request("POST", f"/social-topics/schedules/{schedule_id}/run", {}, token)
check("status 200", status == 200, f"status={status} {payload}")
run_data = payload.get("data") or {}
check("lastStatus terisi", run_data.get("lastStatus") in ("SUCCESS", "FAILED"), str(run_data)[:300])
check("lastRunAt terisi", run_data.get("lastRunAt") is not None, str(run_data)[:300])
last_run = (payload.get("meta") or {}).get("lastRun")
check("meta.lastRun ada", last_run is not None, str(payload.get("meta")))
if last_run:
    check("lastRun punya status", last_run.get("status") in ("SUCCESS", "FAILED"), str(last_run))

# ------------------------------------------------------- 8. validasi error
print("\n[8] Validasi & error handling")
status, payload = request(
    "POST",
    "/social-topics/schedules",
    {**schedule_payload, "cronExpression": "bukan cron"},
    token,
)
check("cron ngawur -> 400", status == 400, f"status={status} {payload}")

status, payload = request(
    "POST",
    "/social-topics/schedules",
    {**schedule_payload, "sources": []},
    token,
)
check("sumber kosong -> 422", status == 422, f"status={status} {payload}")

status, payload = request("GET", "/social-topics/schedules/id-ngawur-123", token=token)
check("id ngawur -> 404", status == 404, f"status={status} {payload}")

status, payload = request("GET", "/social-topics/schedules")
check("tanpa token -> 401", status == 401, f"status={status} {payload}")

# ------------------------------------------------------------- 9. hapus
print("\n[9] DELETE /social-topics/schedules/:id")
status, payload = request("DELETE", f"/social-topics/schedules/{schedule_id}", token=token)
check("status 200", status == 200, f"status={status} {payload}")

status, payload = request("GET", f"/social-topics/schedules/{schedule_id}", token=token)
check("sudah terhapus -> 404", status == 404, f"status={status} {payload}")

# --------------------------------------------------------------- ringkasan
print("\n" + "=" * 60)
if failures:
    print(f"GAGAL: {len(failures)}/{checks} pemeriksaan gagal")
    for item in failures:
        print(f"  - {item}")
    sys.exit(1)

print(f"SEMUA LOLOS: {checks}/{checks} pemeriksaan")
sys.exit(0)
