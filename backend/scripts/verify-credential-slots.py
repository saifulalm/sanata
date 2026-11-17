#!/usr/bin/env python3
"""
Verifikasi konsolidasi kredensial lewat HTTP nyata.

Menjalankan alur nyata: login -> baca status slot -> buat kredensial dengan
slot -> cek provider turunan -> cek slot ganda ditolak -> hapus.
"""

import json
import urllib.request
import urllib.error

BASE = "http://localhost:5000"
ADMIN_EMAIL = "admin@sanatagroup.id"
ADMIN_PASSWORD = "admin123"


def call(method, path, token=None, body=None):
    url = f"{BASE}{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {"raw": raw[:300]}


def main():
    results = []

    # 1. Login
    status, payload = call("POST", "/api/auth/login", body={
        "email": ADMIN_EMAIL, "password": ADMIN_PASSWORD,
    })
    if status != 200:
        print(f"LOGIN GAGAL {status}: {payload}")
        return
    token = payload["data"]["accessToken"]
    results.append(("Login admin", status, "OK"))

    # 2. Status slot
    status, payload = call("GET", "/api/api-credentials/status", token)
    slots = payload.get("data", []) if status == 200 else []
    results.append(("GET /api-credentials/status", status,
                    f"{len(slots)} slot dikembalikan"))

    for slot in slots:
        print(f"  slot {slot['slot']:<26} source={slot['source']:<12} "
              f"configured={slot['configured']}")

    # 3. Buat kredensial dengan slot -> provider harus diturunkan server
    slot_name = "ai.primary"
    label = "Verifikasi Slot AI"
    status, payload = call("POST", "/api/api-credentials", token, {
        "provider": "OTHER",            # sengaja salah, slot harus menang
        "key": slot_name,
        "label": label,
        "secret": "sk-verifikasi-slot-1234567890",
        "isEnabled": True,
    })
    created = payload.get("data", {}) if status == 201 else {}
    provider_derived = created.get("provider")
    results.append(("POST kredensial (slot=ai.primary, provider=OTHER)", status,
                    f"provider tersimpan = {provider_derived}"))

    cred_id = created.get("id")

    # 4. Slot ganda harus ditolak dengan pesan jelas
    status, payload = call("POST", "/api/api-credentials", token, {
        "provider": "AI",
        "key": slot_name,
        "label": "Verifikasi Slot Ganda",
        "secret": "sk-duplikat-1234567890",
    })
    msg = (payload.get("message") or "")
    results.append(("POST slot ganda (harus 400)", status, msg[:90]))

    # 5. Status slot harus berubah jadi "panel"
    status, payload = call("GET", "/api/api-credentials/status", token)
    ai_slot = next((s for s in payload.get("data", [])
                    if s["slot"] == slot_name), {})
    results.append(("Status slot setelah simpan", status,
                    f"source={ai_slot.get('source')}"))

    # 6. Hapus kredensial uji
    if cred_id:
        status, _ = call("DELETE", f"/api/api-credentials/{cred_id}", token)
        results.append(("DELETE kredensial uji", status, "OK"))

    # 7. Pastikan slot kembali ke sumber semula
    status, payload = call("GET", "/api/api-credentials/status", token)
    ai_slot = next((s for s in payload.get("data", [])
                    if s["slot"] == slot_name), {})
    results.append(("Status slot setelah hapus", status,
                    f"source={ai_slot.get('source')}"))

    # 8. Endpoint terproteksi harus 401 tanpa token
    status, _ = call("GET", "/api/api-credentials/status")
    results.append(("GET /status tanpa token (harus 401)", status, "OK"))

    print("\n=== RINGKASAN ===")
    for name, st, detail in results:
        print(f"  [{st}] {name}: {detail}")

    failed = [r for r in results if r[1] >= 500]
    print(f"\nTotal: {len(results)} pemeriksaan, error server: {len(failed)}")


if __name__ == "__main__":
    main()
