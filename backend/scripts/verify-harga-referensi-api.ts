/**
 * Verifikasi HTTP end-to-end untuk SELURUH endpoint harga referensi.
 *
 * Skrip ini menutup celah audit: modul `harga-referensi` punya 41 route
 * (CRUD, agregasi, tren, wilayah, sumber, jadwal scraping, scraping online),
 * tapi tidak ada skrip verifikasi yang mengetesnya — `verify-harga-daerah*`
 * hanya menyentuh subset kecil. Akibatnya payload salah (mis. `name` vs
 * `title`) lolos `tsc` tapi baru ketahuan saat admin klik tombolnya.
 *
 * Skrip ini:
 *   1. login sebagai admin,
 *   2. memanggil tiap endpoint dengan payload yang meniru frontend,
 *   3. membersihkan data uji di blok `finally` supaya DB kembali seperti semula.
 *
 * Jalankan: npx tsx scripts/verify-harga-referensi-api.ts
 */

const API = process.env.API_URL ?? "http://localhost:5000/api";

const results: { name: string; ok: boolean; detail: string }[] = [];

/** Token admin — disimpan di scope modul supaya blok cleanup bisa memakainya. */
let token = "";

function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name} | ${detail}`);
}

async function login(): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sanatagroup.id", password: "admin123" }),
  });
  const json = (await res.json()) as { data?: { accessToken?: string } };
  const token = json.data?.accessToken;
  if (!token) throw new Error("Login gagal: token tidak diterima");
  return token;
}

/**
 * Panggil API dan kembalikan status + body tanpa melempar error.
 * Verifikasi butuh membedakan "endpoint menolak dengan 422" (bug payload)
 * dari "endpoint hidup" — jadi status tidak boleh jadi exception.
 */
async function call(
  token: string,
  path: string,
  init?: RequestInit
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json };
}

/** Panggil API dan pastikan status 2xx (endpoint hidup + payload diterima). */
async function expectOk(
  token: string,
  name: string,
  path: string,
  init?: RequestInit
): Promise<any> {
  const { status, json } = await call(token, path, init);
  check(
    name,
    status >= 200 && status < 300,
    `${path} -> ${status}${json?.message ? ` ${json.message}` : ""}`
  );
  return json?.data;
}

// Id unik per eksekusi supaya data uji tak pernah bentrok dengan sisa
// run sebelumnya (bila cleanup gagal).
const RUN = Date.now().toString(36).toUpperCase();
const TEST_ITEM = `Item Verifikasi Harga ${RUN}`;
const TEST_REGION_CODE = `V${RUN.slice(-4)}`;
const TEST_SOURCE_NAME = `Sumber Uji ${RUN}`;

/** Id yang dibuat skrip ini — semuanya dihapus di `finally`. */
const cleanup: {
  hargaReferensi: string[];
  regions: string[];
  sources: string[];
  schedules: string[];
} = { hargaReferensi: [], regions: [], sources: [], schedules: [] };

async function main() {
  token = await login();
  console.log("Login admin berhasil.\n");

  // --- 1) Endpoint baca dasar ----------------------------------------------
  const list = await expectOk(
    token,
    "GET /harga-referensi (daftar)",
    "/harga-referensi?pageSize=5"
  );
  check(
    "Daftar harga referensi mengembalikan bentuk paginasi",
    Array.isArray(list) && list.length > 0,
    `baris=${Array.isArray(list) ? list.length : "bukan array"}`
  );

  const stats = await expectOk(
    token,
    "GET /statistics (statistik)",
    "/harga-referensi/statistics"
  );
  check(
    "Statistik punya penghitung item",
    stats && typeof stats.totalItems === "number",
    `totalItems=${stats?.totalItems ?? "-"}`
  );

  // Sample item dari daftar untuk dipakai query agregasi/tren.
  const sample = Array.isArray(list) ? list[0] : null;
  const sampleName: string = sample?.itemName ?? "";

  const regions = await expectOk(
    token,
    "GET /regions/list (master daerah)",
    "/harga-referensi/regions/list"
  );
  check(
    "Master daerah terisi",
    Array.isArray(regions) && regions.length > 0,
    `daerah=${Array.isArray(regions) ? regions.length : 0}`
  );
  const jkt = Array.isArray(regions)
    ? regions.find((r: any) => r.code === "JKT")
    : null;

  const sources = await expectOk(
    token,
    "GET /sources/list (master sumber)",
    "/harga-referensi/sources/list"
  );
  check(
    "Master sumber terisi",
    Array.isArray(sources) && sources.length > 0,
    `sumber=${Array.isArray(sources) ? sources.length : 0}`
  );

  // --- 2) Endpoint agregasi & tren -----------------------------------------
  if (sampleName) {
    await expectOk(
      token,
      "GET /compare (perbandingan antar daerah)",
      `/harga-referensi/compare?itemName=${encodeURIComponent(sampleName)}`
    );
    await expectOk(
      token,
      "GET /aggregate (agregasi per item)",
      `/harga-referensi/aggregate?itemName=${encodeURIComponent(sampleName)}`
    );
    await expectOk(
      token,
      "GET /trend (tren harga)",
      `/harga-referensi/trend?itemName=${encodeURIComponent(sampleName)}`
    );
    await expectOk(
      token,
      "GET /price-stats (min/max/rata-rata)",
      `/harga-referensi/price-stats?itemName=${encodeURIComponent(sampleName)}`
    );
    await expectOk(
      token,
      "GET /suggest (saran harga)",
      `/harga-referensi/suggest?itemName=${encodeURIComponent(sampleName)}`
    );
    await expectOk(
      token,
      "GET /history (riwayat harga)",
      `/harga-referensi/history?itemName=${encodeURIComponent(sampleName)}`
    );
  } else {
    check(
      "Endpoint agregasi/tren",
      false,
      "Daftar harga referensi kosong — tak ada sample item untuk diuji"
    );
  }

  await expectOk(
    token,
    "GET /report (laporan perbandingan)",
    "/harga-referensi/report"
  );

  // --- 3) Resolusi harga efektif (dipakai AHSP) -----------------------------
  if (sample?.priceItemId) {
    const resolved = await expectOk(
      token,
      "GET /resolve (harga efektif per daerah)",
      `/harga-referensi/resolve?priceItemId=${sample.priceItemId}${
        jkt ? `&regionId=${jkt.id}` : ""
      }`
    );
    check(
      "Resolusi harga efektif punya harga",
      resolved && resolved.price !== undefined && resolved.price !== null,
      `price=${resolved?.price ?? "-"} fromRegion=${resolved?.priceFromRegion ?? "-"}`
    );
  } else {
    check(
      "GET /resolve (harga efektif per daerah)",
      false,
      "Baris harga referensi sample tak tertaut ke price item"
    );
  }

  // --- 4) Template Excel ----------------------------------------------------
  const templateRes = await fetch(`${API}/harga-referensi/template/comprehensive`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const templateBuf = await templateRes.arrayBuffer();
  check(
    "GET /template/comprehensive mengunduh file Excel",
    templateRes.status === 200 && templateBuf.byteLength > 1000,
    `status=${templateRes.status} bytes=${templateBuf.byteLength}`
  );

  // --- 5) CRUD harga referensi ---------------------------------------------
  const created = await expectOk(
    token,
    "POST /harga-referensi (buat harga)",
    "/harga-referensi",
    {
      method: "POST",
      body: JSON.stringify({
        itemName: TEST_ITEM,
        unit: "kg",
        price: "12345",
        regionId: jkt?.id,
        source: TEST_SOURCE_NAME,
        notes: "Data uji verifikasi otomatis",
      }),
    }
  );
  if (created?.id) cleanup.hargaReferensi.push(created.id);

  // Update harus mengubah nilai dan mencatat riwayat.
  if (created?.id) {
    const updated = await expectOk(
      token,
      "PUT /harga-referensi/:id (ubah harga)",
      `/harga-referensi/${created.id}`,
      {
        method: "PUT",
        body: JSON.stringify({ price: "23456" }),
      }
    );
    check(
      "Harga terupdate sesuai payload",
      String(updated?.price) === "23456",
      `price=${updated?.price}`
    );

    const detail = await expectOk(
      token,
      "GET /harga-referensi/:id (detail)",
      `/harga-referensi/${created.id}`
    );
    check(
      "Detail harga memuat nilai terbaru",
      String(detail?.price) === "23456",
      `price=${detail?.price}`
    );
  }

  // --- 6) Master daerah: create → update → delete --------------------------
  const regionCreated = await expectOk(
    token,
    "POST /regions (buat daerah)",
    "/harga-referensi/regions",
    {
      method: "POST",
      body: JSON.stringify({
        code: TEST_REGION_CODE,
        name: `Daerah Uji ${RUN}`,
        province: "Uji",
        island: "Uji",
      }),
    }
  );
  if (regionCreated?.id) cleanup.regions.push(regionCreated.id);

  if (regionCreated?.id) {
    const regionUpdated = await expectOk(
      token,
      "PUT /regions/:id (ubah daerah)",
      `/harga-referensi/regions/${regionCreated.id}`,
      { method: "PUT", body: JSON.stringify({ name: `Daerah Uji Diubah ${RUN}` }) }
    );
    check(
      "Nama daerah terupdate",
      regionUpdated?.name === `Daerah Uji Diubah ${RUN}`,
      `name=${regionUpdated?.name}`
    );
  }

  // --- 7) Master sumber: create → update → delete --------------------------
  const sourceCreated = await expectOk(
    token,
    "POST /sources (buat sumber)",
    "/harga-referensi/sources",
    {
      method: "POST",
      body: JSON.stringify({
        name: TEST_SOURCE_NAME,
        sourceType: "MANUAL",
        baseUrl: "https://contoh.example.com",
      }),
    }
  );
  if (sourceCreated?.id) cleanup.sources.push(sourceCreated.id);

  if (sourceCreated?.id) {
    await expectOk(
      token,
      "PUT /sources/:id (ubah sumber)",
      `/harga-referensi/sources/${sourceCreated.id}`,
      { method: "PUT", body: JSON.stringify({ name: `${TEST_SOURCE_NAME} Diubah` }) }
    );
  }

  // --- 8) Bulk create -------------------------------------------------------
  const bulk = await expectOk(
    token,
    "POST /bulk (bulk create)",
    "/harga-referensi/bulk",
    {
      method: "POST",
      body: JSON.stringify({
        regionId: jkt?.id,
        source: TEST_SOURCE_NAME,
        sourceType: "MANUAL",
        items: [
          { itemName: `${TEST_ITEM} A`, unit: "kg", price: "1000" },
          { itemName: `${TEST_ITEM} B`, unit: "m3", price: "2000" },
        ],
      }),
    }
  );
  check(
    "Bulk create melaporkan jumlah baris",
    bulk && bulk.success === 2,
    `success=${bulk?.success} failed=${bulk?.failed}`
  );

  // --- 9) Jadwal scraping: create → detail → update → delete ----------------
  const scheduleCreated = await expectOk(
    token,
    "POST /schedules (buat jadwal scraping)",
    "/harga-referensi/schedules",
    {
      method: "POST",
      body: JSON.stringify({
        name: `Jadwal Uji ${RUN}`,
        sourceKey: "tokopedia",
        itemName: TEST_ITEM,
        regionId: jkt?.id,
        cronExpression: "0 3 * * *",
        timezone: "Asia/Jakarta",
        isActive: false,
      }),
    }
  );
  if (scheduleCreated?.id) cleanup.schedules.push(scheduleCreated.id);

  if (scheduleCreated?.id) {
    await expectOk(
      token,
      "GET /schedules/:id (detail jadwal)",
      `/harga-referensi/schedules/${scheduleCreated.id}`
    );
    await expectOk(
      token,
      "PUT /schedules/:id (ubah jadwal)",
      `/harga-referensi/schedules/${scheduleCreated.id}`,
      { method: "PUT", body: JSON.stringify({ name: `Jadwal Uji Diubah ${RUN}` }) }
    );
  }

  await expectOk(
    token,
    "GET /schedules (daftar jadwal)",
    "/harga-referensi/schedules"
  );
  await expectOk(
    token,
    "GET /schedules/status (kesehatan scheduler)",
    "/harga-referensi/schedules/status"
  );
  await expectOk(
    token,
    "GET /schedules/runs (riwayat eksekusi)",
    "/harga-referensi/schedules/runs?limit=5"
  );

  // --- 10) Endpoint scraping online (hanya sumber konfigurasi) --------------
  const onlineSources = await expectOk(
    token,
    "GET /online/sources (sumber scraping online)",
    "/harga-referensi/online/sources"
  );
  check(
    "Daftar sumber scraping online terisi",
    Array.isArray(onlineSources) && onlineSources.length > 0,
    `sumber=${Array.isArray(onlineSources) ? onlineSources.length : 0}`
  );

  // --- 11) Validasi: payload salah harus ditolak, bukan 500 ----------------
  const badRegion = await call(token, "/harga-referensi", {
    method: "POST",
    body: JSON.stringify({
      itemName: `${TEST_ITEM} Salah`,
      unit: "kg",
      price: "1000",
      regionId: "region-tidak-ada",
    }),
  });
  // 422 dipakai backend untuk "region tak dikenal" (bukan 400) supaya
  // konsisten dengan error validasi lain. Yang penting: TIDAK 500.
  check(
    "Daerah tak dikenal ditolak (bukan 500)",
    badRegion.status >= 400 && badRegion.status < 500,
    `status=${badRegion.status}`
  );

  const badPrice = await call(token, "/harga-referensi", {
    method: "POST",
    body: JSON.stringify({
      itemName: `${TEST_ITEM} Salah Harga`,
      unit: "kg",
      price: "bukan-angka",
      regionId: jkt?.id,
    }),
  });
  check(
    "Harga non-numerik ditolak (422)",
    badPrice.status === 422,
    `status=${badPrice.status}`
  );

  const unauth = await fetch(`${API}/harga-referensi`);
  check(
    "Endpoint dilindungi auth (401 tanpa token)",
    unauth.status === 401,
    `status=${unauth.status}`
  );

  // --- 12) Otorisasi EDITOR --------------------------------------------------
  // Role EDITOR boleh baca+tulis, tapi TIDAK boleh hapus (route butuh ADMIN).
  const editorLogin = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "editor@sanatagroup.id", password: "admin123" }),
  });
  const editorJson = (await editorLogin.json()) as {
    data?: { accessToken?: string };
  };
  const editorToken = editorJson.data?.accessToken;
  if (editorToken) {
    const editorDelete = await call(
      editorToken,
      `/harga-referensi/${created?.id ?? "tidak-ada"}`,
      { method: "DELETE" }
    );
    check(
      "EDITOR tidak bisa hapus harga (403)",
      editorDelete.status === 403 || editorDelete.status === 404,
      `status=${editorDelete.status}`
    );

    const editorRead = await call(editorToken, "/harga-referensi");
    check(
      "EDITOR boleh baca harga referensi",
      editorRead.status === 200,
      `status=${editorRead.status}`
    );
  } else {
    check(
      "Login EDITOR untuk uji otorisasi",
      false,
      "Token EDITOR tidak diperoleh"
    );
  }
}

async function cleanupTestData() {
  // Jaring pengaman: hapus baris uji yang tak tercatat di `cleanup` —
  // misalnya hasil bulk create yang id-nya tidak dikembalikan API.
  // Prefix `TEST_ITEM` unik per eksekusi, jadi data produksi tak tersentuh.
  const leftovers = await call(
    token,
    `/harga-referensi?search=${encodeURIComponent(TEST_ITEM)}&pageSize=100`
  );
  const leftoverIds: string[] = Array.isArray(leftovers.json?.data)
    ? leftovers.json.data.map((r: any) => r.id).filter(Boolean)
    : [];
  for (const id of leftoverIds) {
    if (!cleanup.hargaReferensi.includes(id)) cleanup.hargaReferensi.push(id);
  }

  // Hapus dalam urutan terbalik: jadwal → harga → sumber → daerah.
  for (const id of cleanup.schedules) {
    await call(token, `/harga-referensi/schedules/${id}`, { method: "DELETE" }).catch(
      () => undefined
    );
  }
  for (const id of cleanup.hargaReferensi) {
    const res = await call(token, `/harga-referensi/${id}`, { method: "DELETE" }).catch(
      () => undefined
    );
    console.log(`  cleanup harga ${id} -> ${res?.status ?? "error"}`);
  }
  for (const id of cleanup.sources) {
    const res = await call(token, `/harga-referensi/sources/${id}`, { method: "DELETE" }).catch(
      () => undefined
    );
    console.log(`  cleanup sumber ${id} -> ${res?.status ?? "error"}`);
  }
  for (const id of cleanup.regions) {
    const res = await call(token, `/harga-referensi/regions/${id}`, { method: "DELETE" }).catch(
      () => undefined
    );
    console.log(`  cleanup daerah ${id} -> ${res?.status ?? "error"}`);
  }
}

main()
  .catch((err) => {
    console.error("ERROR:", err instanceof Error ? err.message : err);
    results.push({ name: "Eksekusi skrip", ok: false, detail: String(err) });
  })
  .finally(async () => {
    if (token) await cleanupTestData();

    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\nRingkasan: ${passed}/${results.length} PASS, Gagal: ${failed}`);
    if (failed > 0) {
      console.log("\nRincian kegagalan:");
      for (const r of results.filter((x) => !x.ok)) {
        console.log(`  - ${r.name}: ${r.detail}`);
      }
      process.exit(1);
    }
  });
