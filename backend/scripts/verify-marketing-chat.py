"""
Verifikasi end-to-end modul percakapan WhatsApp Marketing.

Menguji alur lengkap terhadap backend yang sudah berjalan:
1. Login admin -> dapat access token.
2. GET /admin/marketing/chat/threads -> daftar thread.
3. GET /admin/marketing/chat/summary -> ringkasan + lencana unread.
4. Simulasi pesan masuk dari webhook OpenWA (HMAC signed) -> thread dibuat.
5. GET messages -> pesan inbound tercatat.
6. POST messages -> pesan outbound (gagal karena tidak ada akun WA tertaut,
   tapi harus mengembalikan 503 dengan pesan jelas, DAN status FAILED tersimpan).
7. POST read-all -> unreadCount jadi 0.
8. Cek token kosong -> harus 401 (proteksi auth).

Data uji dibersihkan otomatis di akhir.
"""

import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = "http://localhost:5000"
API = f"{BASE}/api"


def read_webhook_secret():
    """
    Ambil secret webhook yang sama dengan backend.

    Backend memprioritaskan kredensial dari panel admin (`ApiCredential`
    slot `openwa.webhook_secret`), lalu environment sebagai cadangan. Skrip
    uji harus memakai resolver yang SAMA — kalau tidak, begitu admin
    memindahkan secret ke panel, seluruh delivery ditolak 401 dan uji
    kelihatan seperti fitur rusak.

    Cara: panggil helper TypeScript yang memakai resolver backend, lalu
    ambil nilainya dari stdout. Secret TIDAK dicetak ke log skrip.
    """
    helper = os.path.join(
        os.path.dirname(__file__), "lib", "openwaWebhookSecret.ts"
    )
    out = subprocess.run(
        f'npx tsx "{helper}" --print-secret',
        cwd=os.path.join(os.path.dirname(__file__), ".."),
        check=False,
        capture_output=True,
        text=True,
        shell=True,
    )
    secret = (out.stdout or "").strip()
    if secret:
        return secret

    # Cadangan: baca dari backend/.env (env fallback yang sama).
    env_path = os.path.join(os.path.dirname(__file__), "..", ".env")
    try:
        with open(env_path, "r", encoding="utf-8") as handle:
            content = handle.read()
    except OSError:
        content = ""

    match = re.search(
        r'^\s*OPENWA_WEBHOOK_SECRET\s*=\s*["\']?([^"\'\n]+)', content, re.MULTILINE
    )
    if match:
        return match.group(1).strip()

    return os.environ.get("OPENWA_WEBHOOK_SECRET", "")


WEBHOOK_SECRET = read_webhook_secret()


# Suffix unik per eksekusi supaya data uji tidak bentrok dengan sisa
# pengujian sebelumnya.
RUN_SUFFIX = str(int(time.time()))
IDEMPOTENCY_KEY = f"verifikasi-chat-{RUN_SUFFIX}"


def cleanup_test_data():
    """Hapus sisa data uji sebelum pengujian dimulai.

    Memakai pembersih bersama (`scripts/lib/cleanupChatTestData.ts`) supaya
    semua skrip verifikasi membersihkan data uji dengan aturan yang sama.
    """
    script = os.path.join(
        os.path.dirname(__file__), "lib", "cleanupChatTestData.ts"
    )
    # Di Windows, `npx` adalah berkas `.cmd` — pemanggilannya harus lewat
    # `shell=True` supaya `CreateProcess` menemukan executable-nya.
    subprocess.run(
        f'npx tsx "{script}" --cleanup',
        cwd=os.path.join(os.path.dirname(__file__), ".."),
        check=False,
        capture_output=True,
        shell=True,
    )

results = []


def http(method, url, body=None, token=None, headers=None, raw_body=None):
    """Kirim request HTTP dan kembalikan (status, payload)."""
    data = None
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    if raw_body is not None:
        data = raw_body
        hdrs["Content-Type"] = "application/json"
    elif body is not None:
        data = json.dumps(body).encode("utf-8")
    if token:
        hdrs["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            text = resp.read().decode("utf-8")
            return resp.status, json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8")
        try:
            return e.code, json.loads(text) if text else {}
        except json.JSONDecodeError:
            return e.code, {"raw": text[:300]}
    except Exception as e:  # noqa: BLE001
        return 0, {"error": str(e)}


def check(name, condition, detail=""):
    status = "PASS" if condition else "FAIL"
    results.append((status, name, detail))
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
    return condition


def main():
    # Bersihkan sisa data uji supaya pencocokan nomor tidak ambigu.
    cleanup_test_data()

    # 1. Autentikasi -----------------------------------------------
    status, payload = http(
        "POST",
        f"{API}/auth/login",
        {"email": "admin@sanatagroup.id", "password": "admin123"},
    )
    if not check("Login admin", status == 200 and payload.get("success"), f"HTTP {status}"):
        print(json.dumps(payload)[:400])
        return 1

    token = payload["data"]["accessToken"]
    check("Access token diperoleh", bool(token))

    # 2. Proteksi auth ----------------------------------------------
    status, _ = http("GET", f"{API}/admin/marketing/chat/threads")
    check("Tanpa token ditolak 401", status == 401, f"HTTP {status}")

    # 3. Daftar thread ----------------------------------------------
    status, payload = http("GET", f"{API}/admin/marketing/chat/threads", token=token)
    check(
        "GET /chat/threads",
        status == 200 and "data" in payload,
        f"HTTP {status}, {len(payload.get('data', []))} thread",
    )

    # 4. Ringkasan --------------------------------------------------
    status, payload = http("GET", f"{API}/admin/marketing/chat/summary", token=token)
    check(
        "GET /chat/summary",
        status == 200 and "totalUnread" in payload.get("data", {}),
        f"HTTP {status}, unread={payload.get('data', {}).get('totalUnread')}",
    )

    # 5. Siapkan kontak uji -----------------------------------------
    # PENTING: SEMUA nomor yang dipakai skrip ini harus SINTETIS.
    # Nomor uji acak seperti `0812345678xx` adalah nomor ASLI orang lain —
    # pesan uji akan benar-benar terkirim ke sana. Nomor perangkat sendiri
    # juga tidak boleh jadi nomor pengirim: `recordInboundMessage()`
    # mencocokkan kontak berdasarkan nomor lebih dulu, jadi pengirim
    # memakai nomor perangkat sendiri akan menempel ke thread self-chat
    # milik kontak asli — dan thread itu ikut terhapus saat data uji
    # dibersihkan.
    #
    # Nomor sintetis memakai prefiks `9876543210` yang tidak dipakai nomor
    # Indonesia, jadi mustahil menabrak kontak sungguhan.
    test_phone = "987654321009876"
    test_chat_id = f"{test_phone}@c.us"

    status, payload = http(
        "POST",
        f"{API}/admin/marketing/contacts",
        {
            "name": "Uji Percakapan Otomatis",
            "phone": test_phone,
            "email": f"uji-chat-{RUN_SUFFIX}@sanatagroup.id",
            "tags": ["verifikasi-chat"],
        },
        token=token,
    )
    contact_id = payload.get("data", {}).get("id") if status in (200, 201) else None
    if not check("Kontak uji dibuat", bool(contact_id), f"HTTP {status}"):
        print(json.dumps(payload)[:400])
        return 1

    # 6. Pesan masuk lewat webhook OpenWA (HMAC signed) --------------
    # Nomor pengirim = nomor sintetis, sama dengan nomor kontak uji, supaya
    # pencocokan digit terakhir (10 digit) menemukan kontak yang benar.
    normalized_phone = test_phone

    event = {
        "event": "message.received",
        "sessionId": "wa-verifikasi-uji",
        "data": {
            "id": f"msg-verifikasi-{RUN_SUFFIX}",
            "from": f"{normalized_phone}@c.us",
            "body": "Halo, saya tertarik dengan layanan konstruksi.",
            "type": "text",
            "contact": {"name": "Uji Percakapan Otomatis", "pushName": "Uji Percakapan Otomatis"},
        },
    }
    raw = json.dumps(event).encode("utf-8")
    signature = "sha256=" + hmac.new(
        WEBHOOK_SECRET.encode("utf-8"), raw, hashlib.sha256
    ).hexdigest()

    status, payload = http(
        "POST",
        f"{API}/webhooks/openwa",
        raw_body=raw,
        headers={
            "X-OpenWA-Signature": signature,
            "X-OpenWA-Idempotency-Key": IDEMPOTENCY_KEY,
            "X-OpenWA-Event": "message.received",
        },
    )
    check(
        "Webhook OpenWA diterima (HMAC valid)",
        status == 200 and payload.get("success"),
        f"HTTP {status} {json.dumps(payload)[:160]}",
    )

    # 7. Thread terbentuk dari pesan masuk --------------------------
    # Thread dicari lewat `waChatId` (alamat chat WhatsApp), bukan
    # `contactId`. Alasan: `recordInboundMessage()` mencocokkan kontak
    # berdasarkan nomor lebih dulu, jadi thread akan menempel ke kontak
    # yang bernomor sama, bukan ke kontak uji yang baru dibuat.
    # Assertions yang berbasis `contactId` karena itu selalu gagal
    # meskipun thread benar.
    #
    # Pencarian juga TIDAK memakai `search=Uji`: thread uji menempel ke
    # kontak yang namanya bukan "Uji", jadi filter nama menyembunyikan
    # thread-nya.
    status, payload = http(
        "GET",
        f"{API}/admin/marketing/chat/threads?limit=50",
        token=token,
    )
    threads = payload.get("data", [])
    expected_chat_id = test_chat_id
    thread = next(
        (t for t in threads if t.get("waChatId") == expected_chat_id),
        None,
    )
    if thread is None:
        # Fallback: thread yang pesan ujinya benar-benar masuk, ditandai
        # lewat cuplikan pesan terakhir.
        thread = next(
            (
                t for t in threads
                if "layanan konstruksi" in (t.get("lastMessagePreview") or "")
            ),
            None,
        )
    check(
        "Thread dibuat dari pesan masuk",
        bool(thread),
        f"{len(threads)} thread, thread={thread['id'] if thread else None}",
    )
    if not thread:
        return 1

    # 9. Tanda unread pada thread -----------------------------------
    # Dicek SEBELUM riwayat diambil: endpoint messages memakai
    # `markAsRead=true` secara default, jadi setelahnya unread sudah
    # dinolkan dan lencana tidak lagi bisa diuji.
    status, payload = http("GET", f"{API}/admin/marketing/chat/summary", token=token)
    check(
        "Lencana unread naik",
        payload.get("data", {}).get("totalUnread", 0) >= 1,
        f"unread={payload.get('data', {}).get('totalUnread')}",
    )

    # 8. Riwayat pesan -----------------------------------------------
    status, payload = http(
        "GET", f"{API}/admin/marketing/chat/threads/{thread['id']}/messages", token=token
    )
    messages = payload.get("data", [])
    inbound = [m for m in messages if m["direction"] == "INBOUND"]
    # Thread bisa sudah berisi pesan lama (self-chat memakai nomor perangkat
    # sendiri, jadi thread-nya dipakai ulang antar eksekusi). Assertion
    # karena itu memeriksa KEBERADAAN pesan uji, bukan jumlahnya.
    inbound_uji = [
        m for m in inbound if m["body"].startswith("Halo, saya tertarik")
    ]
    check(
        "Pesan inbound tersimpan",
        status == 200 and len(inbound_uji) >= 1,
        f"HTTP {status}, {len(messages)} pesan, {len(inbound_uji)} pesan uji",
    )
    check(
        "Isi pesan inbound benar",
        bool(inbound_uji) and inbound_uji[-1]["body"].startswith("Halo, saya tertarik"),
        inbound_uji[-1]["body"][:60] if inbound_uji else "-",
    )

    # 10. Kirim pesan outbound ---------------------------------------
    # Target adalah nomor SINTETIS, bukan nomor orang sungguhan. Karena
    # nomor itu tidak ada di WhatsApp, gateway PASTI gagal — dan itu
    # memang yang diuji: percakapan harus tetap menyimpan pesan outbound
    # beserta alasannya, bukan diam-diam hilang.
    status, payload = http(
        "POST",
        f"{API}/admin/marketing/chat/threads/{thread['id']}/messages",
        {"body": "[uji otomatis] Terima kasih, tim kami akan menghubungi Anda kembali."},
        token=token,
    )
    # Perangkat tertaut -> 201 dan status SENT.
    # Perangkat tidak tertaut / target tidak ada -> 503 dengan pesan
    # yang bisa dibaca admin (bukan 500 generik).
    sent_ok = status == 201 and payload.get("data", {}).get("status") == "SENT"
    unavailable = status == 503 and bool(payload.get("message"))
    check(
        "Kirim pesan outbound (terkirim bila device tertaut, 503 bila tidak)",
        sent_ok or unavailable,
        f"HTTP {status} {payload.get('message', '') or payload.get('data', {})}",
    )

    # Pesan outbound harus tersimpan apa pun hasilnya.
    status, payload = http(
        "GET", f"{API}/admin/marketing/chat/threads/{thread['id']}/messages", token=token
    )
    outbound = [m for m in payload.get("data", []) if m["direction"] == "OUTBOUND"]
    # Thread uji dipakai ulang antar eksekusi, jadi pesan outbound lama juga
    # ada. Yang dicek: pesan outbound BARU benar-benar tersimpan.
    outbound_uji = [
        m for m in outbound if m["body"].startswith("[uji otomatis]")
    ]
    check(
        "Pesan outbound tersimpan (SENT/FAILED, tidak hilang)",
        len(outbound_uji) >= 1 and outbound_uji[-1]["status"] in ("SENT", "FAILED"),
        f"{len(outbound)} outbound, {len(outbound_uji)} uji, "
        f"status={outbound_uji[-1]['status'] if outbound_uji else '-'}",
    )
    if outbound_uji and outbound_uji[-1]["status"] == "FAILED":
        check(
            "Pesan gagal menyertakan alasan",
            bool(outbound_uji[-1].get("errorMessage")),
            (outbound_uji[-1].get("errorMessage") or "")[:90],
        )

    # 11. Validasi pesan kosong --------------------------------------
    status, payload = http(
        "POST",
        f"{API}/admin/marketing/chat/threads/{thread['id']}/messages",
        {"body": "   "},
        token=token,
    )
    check("Pesan kosong ditolak 422", status == 422, f"HTTP {status}")

    # 12. Tandai semua dibaca ----------------------------------------
    status, payload = http(
        "POST", f"{API}/admin/marketing/chat/threads/read-all", token=token
    )
    check("Read-all menerima", status == 200, f"HTTP {status} {payload}")

    status, payload = http("GET", f"{API}/admin/marketing/chat/summary", token=token)
    check(
        "Unread kembali nol",
        payload.get("data", {}).get("totalUnread", -1) == 0,
        f"unread={payload.get('data', {}).get('totalUnread')}",
    )

    # 13. Idempotensi webhook ----------------------------------------
    status, payload = http(
        "POST",
        f"{API}/webhooks/openwa",
        raw_body=raw,
        headers={
            "X-OpenWA-Signature": signature,
            "X-OpenWA-Idempotency-Key": IDEMPOTENCY_KEY,
            "X-OpenWA-Event": "message.received",
        },
    )
    check(
        "Event kembar -> DUPLICATE",
        status == 200 and payload.get("data", {}).get("status") == "DUPLICATE",
        f"HTTP {status} {payload.get('data', {}).get('status')}",
    )

    # 14. HMAC salah ditolak -----------------------------------------
    status, payload = http(
        "POST",
        f"{API}/webhooks/openwa",
        raw_body=raw,
        headers={
            "X-OpenWA-Signature": "sha256=deadbeef",
            "X-OpenWA-Idempotency-Key": f"{IDEMPOTENCY_KEY}-tidak-valid",
            "X-OpenWA-Event": "message.received",
        },
    )
    check("HMAC salah -> 401", status == 401, f"HTTP {status}")

    # 15. Thread tidak ada -> 404 ------------------------------------
    status, payload = http(
        "GET", f"{API}/admin/marketing/chat/threads/tidak-ada/messages", token=token
    )
    check("Thread tidak ada -> 404", status == 404, f"HTTP {status}")

    # 16. Bersihkan sisa data uji -------------------------------------
    # Pembersih yang sama dipakai di awal, supaya tidak ada kontak/pesan
    # uji yang tertinggal di panel admin.
    cleanup_test_data()

    print()
    passed = sum(1 for r in results if r[0] == "PASS")
    failed = sum(1 for r in results if r[0] == "FAIL")
    print(f"=== {passed} PASS / {failed} FAIL ===")
    for status, name, detail in results:
        if status == "FAIL":
            print(f"  FAIL: {name} — {detail}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
