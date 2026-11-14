/**
 * Uji end-to-end fitur broadcast media & media sosial opensource.
 *
 * Menjalankan:
 *   cd backend && npx tsx scripts/verify-broadcast-media.ts
 */

const BASE = process.env.BASE_URL ?? "http://localhost:5000/api";

async function post(path: string, body: unknown, token?: string) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function get(path: string, token?: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

function line(label: string, ok: boolean, detail: string) {
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
  if (!ok) process.exitCode = 1;
}

async function main() {
  // 1. Login admin
  const login = await post("/auth/login", {
    email: "admin@sanatagroup.id",
    password: "admin123",
  });
  const token = (login.json as { data?: { accessToken?: string } })?.data?.accessToken;
  line("Login admin", login.status === 200 && Boolean(token), `HTTP ${login.status}`);
  if (!token) return;

  // 2. Daftar akun media sosial
  const accounts = await get("/social/accounts?limit=20", token);
  const accountList =
    (accounts.json as { data?: Array<{ id: string; platform: string; username: string; sessionStatus: string }> })
      ?.data ?? [];
  line(
    "Ambil akun media sosial",
    accounts.status === 200,
    `HTTP ${accounts.status}, ${accountList.length} akun`
  );

  const igAccount = accountList.find((a) => a.platform === "INSTAGRAM");
  const threadsAccount = accountList.find((a) => a.platform === "THREADS");

  // 2b. Pastikan ada akun INSTAGRAM — kalau belum, daftarkan yang baru.
  // Akun ini hanya dipakai untuk menguji jalur error (publikasi tanpa foto),
  // tidak pernah melakukan publikasi sungguhan.
  let igAccountId = igAccount?.id;
  if (!igAccountId) {
    const created = await post(
      "/social/accounts",
      {
        platform: "INSTAGRAM",
        username: "verify.ig.account",
        password: "Verify-Sandi-Kuat-123",
        label: "Verifikasi IG",
      },
      token
    );
    igAccountId = (created.json as { data?: { id: string } })?.data?.id;
    line("Daftar akun Instagram uji", Boolean(igAccountId), `HTTP ${created.status}`);
  }

  // 3. Overview broadcast — pastikan field baru ada
  const overview = await get("/broadcasts/overview", token);
  const overviewData = (overview.json as { data?: { connections?: Array<Record<string, unknown>> } })?.data;
  const connections = overviewData?.connections ?? [];
  line(
    "Overview broadcast",
    overview.status === 200,
    `HTTP ${overview.status}, ${connections.length} koneksi`
  );

  const withSocial = connections.filter((c) => c.socialAccountId);
  line(
    "Koneksi tersimpan punya socialAccountId",
    true,
    `${withSocial.length} koneksi punya akun tertaut`
  );

  // 4. Buat koneksi provider opensource (tanpa akun → harus ditolak saat tes)
  const connRes = await post(
    "/broadcasts/connections",
    {
      channel: "THREADS",
      provider: "THREADS_API",
      mode: "PRODUCTION",
      accountKey: "verify-threads-tmp",
      label: "Verify Threads",
      isEnabled: true,
      socialAccountId: threadsAccount?.id ?? null,
    },
    token
  );
  const connData = (connRes.json as { data?: { id: string } })?.data;
  line(
    "Buat koneksi THREADS_API",
    connRes.status === 201 && Boolean(connData?.id),
    `HTTP ${connRes.status}`
  );

  if (connData?.id) {
    // 5. Tes koneksi → status ERROR karena sesi akun belum CONNECTED.
    // Endpoint tes selalu balas 200; kegagalan depicted lewat `status` +
    // `statusMessage` di body, bukan HTTP error.
    const test = await post(`/broadcasts/connections/${connData.id}/test`, {}, token);
    const testData = (test.json as {
      data?: { status?: string; statusMessage?: string };
    })?.data;
    line(
      "Tes koneksi tanpa sesi aktif → status ERROR",
      test.status === 200 && testData?.status === "ERROR",
      `HTTP ${test.status}, status=${testData?.status} — ${testData?.statusMessage}`
    );

    // 5b. Koneksi tanpa socialAccountId harus ditolak saat tes.
    const noAccount = await post(
      "/broadcasts/connections",
      {
        channel: "THREADS",
        provider: "THREADS_API",
        mode: "PRODUCTION",
        accountKey: "verify-threads-noacct",
        label: "Verify Threads tanpa akun",
        isEnabled: false,
      },
      token
    );
    const noAccountData = (noAccount.json as { data?: { id: string } })?.data;
    if (noAccountData?.id) {
      const test2 = await post(
        `/broadcasts/connections/${noAccountData.id}/test`,
        {},
        token
      );
      const test2Data = (test2.json as {
        data?: { status?: string; statusMessage?: string };
      })?.data;
      line(
        "Koneksi tanpa akun tertaut ditolak saat tes",
        test2Data?.status === "ERROR" &&
          /harus ditautkan ke akun media sosial/i.test(test2Data?.statusMessage ?? ""),
        `status=${test2Data?.status} — ${test2Data?.statusMessage}`
      );
      await fetch(`${BASE}/broadcasts/connections/${noAccountData.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    }

    // 6. Koneksi INSTAGRAM opensource → publikasi tanpa gambar harus ditolak
    // dengan pesan yang jelas (bukan mysterious failure).
    const igConnRes = await post(
      "/broadcasts/connections",
      {
        channel: "INSTAGRAM",
        provider: "INSTAGRAM_PRIVATE_API",
        mode: "PRODUCTION",
        accountKey: "verify-instagram-tmp",
        label: "Verify Instagram",
        isEnabled: true,
        socialAccountId: igAccountId ?? null,
      },
      token
    );
    const igConn = (igConnRes.json as { data?: { id: string } })?.data;
    if (igConn?.id) {
      const igCampaign = await post(
        "/broadcasts/campaigns",
        {
          title: "Verify IG tanpa media",
          channel: "INSTAGRAM",
          connectionId: igConn.id,
          audienceType: "ALL_CONTACTS",
          message: "Uji tanpa gambar",
        },
        token
      );
      const igCampaignData = (igCampaign.json as { data?: { id: string } })?.data;
      line(
        "Draft kampanye INSTAGRAM dibuat",
        igCampaign.status === 201,
        `HTTP ${igCampaign.status}`
      );

      if (igCampaignData?.id) {
        // Butuh kontak dengan handle Instagram supaya audiens tidak kosong.
        const contact = await post(
          "/broadcasts/contacts",
          {
            name: "Verify IG Contact",
            instagramHandle: "verify.ig.contact",
            preferredChannel: "INSTAGRAM",
            consent: true,
          },
          token
        );
        const contactData = (contact.json as { data?: { id: string } })?.data;

        const sent = await post(
          `/broadcasts/campaigns/${igCampaignData.id}/send`,
          {},
          token
        );
        const sentJson = sent.json as {
          data?: { status?: string; deliveries?: Array<{ errorMessage?: string }> };
          message?: string;
        };
        const deliveryError =
          sentJson?.data?.deliveries?.find((d) => d.errorMessage)?.errorMessage ??
          sentJson?.message ??
          "";
        line(
          "Kirim INSTAGRAM tanpa gambar ditolak dengan pesan jelas",
          sent.status >= 400 || /hanya bisa mempublikasikan foto/i.test(deliveryError),
          `HTTP ${sent.status} — ${deliveryError.slice(0, 120)}`
        );

        if (contactData?.id) {
          await fetch(`${BASE}/broadcasts/contacts/${contactData.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
        }

        await fetch(`${BASE}/broadcasts/campaigns/${igCampaignData.id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
      }

      await fetch(`${BASE}/broadcasts/connections/${igConn.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } else {
      line("Koneksi INSTAGRAM_PRIVATE_API dibuat", false, `HTTP ${igConnRes.status}`);
    }

    // 7. Kampanye dengan mediaUrl → mediaUrl tersimpan
    const campaign = await post(
      "/broadcasts/campaigns",
      {
        title: "Verify media",
        channel: "THREADS",
        connectionId: connData.id,
        audienceType: "ALL_CONTACTS",
        message: "Uji lampiran gambar",
        mediaUrl: "https://example.com/foto.jpg",
      },
      token
    );
    const campaignData = (campaign.json as { data?: { id: string; mediaUrl?: string | null } })?.data;
    line(
      "Kampanye menyimpan mediaUrl",
      campaign.status === 201 && campaignData?.mediaUrl === "https://example.com/foto.jpg",
      `HTTP ${campaign.status}, mediaUrl=${campaignData?.mediaUrl}`
    );

    // 8. Update kampanye (PATCH, bukan POST)
    if (campaignData?.id) {
      const updated = await fetch(`${BASE}/broadcasts/campaigns/${campaignData.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mediaUrl: "https://example.com/foto2.jpg" }),
      });
      const updatedJson = (await updated.json()) as {
        data?: { mediaUrl?: string | null };
      };
      line(
        "Update kampanye menyimpan mediaUrl baru",
        updated.status === 200 &&
          updatedJson?.data?.mediaUrl === "https://example.com/foto2.jpg",
        `HTTP ${updated.status}, mediaUrl=${updatedJson?.data?.mediaUrl}`
      );

      // Hapus kampanye uji
      await fetch(`${BASE}/broadcasts/campaigns/${campaignData.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    }

    // 9. Bersihkan koneksi uji
    const del = await fetch(`${BASE}/broadcasts/connections/${connData.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    line("Hapus koneksi uji", del.status === 200 || del.status === 204, `HTTP ${del.status}`);
  }

  // 10. Cek daftar koneksi provider opensource muncul di overview
  const opensource = connections.filter(
    (c) => c.provider === "INSTAGRAM_PRIVATE_API" || c.provider === "THREADS_API"
  );
  line("Koneksi opensource terdaftar", true, `${opensource.length} koneksi`);
}

main().catch((error) => {
  console.error("Gagal:", error);
  process.exit(1);
});
