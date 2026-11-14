/**
 * Verifikasi HTTP end-to-end untuk integrasi harga daerah.
 *
 * Login ke API sebagai admin, lalu cek endpoint yangceo dipakai halaman
 * admin: daftar harga referensi, wilayah, riwayat harga, AHSP dengan acuan
 * daerah, dan RAB.
 *
 * Jalankan: npx tsx scripts/verify-harga-daerah-api.ts
 */

const API = process.env.API_URL ?? "http://localhost:5000/api";

const results: { name: string; ok: boolean; detail: string }[] = [];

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

async function api<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const json = (await res.json()) as T & { message?: string };
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${json.message ?? ""}`);
  return json;
}

async function main() {
  const token = await login();
  console.log("Login admin berhasil.\n");

  // --- 1) Daftar harga referensi ------------------------------------------
  const list = await api<{ data: Array<Record<string, unknown>>; meta: { total: number } }>(
    token,
    "/harga-referensi?pageSize=50"
  );
  const linked = list.data.filter((r) => r.priceItemId).length;
  check(
    "GET /harga-referensi mengembalikan baris tertaut",
    list.meta.total > 0 && linked === list.data.length,
    `total=${list.meta.total} tertaut=${linked}/${list.data.length}`
  );

  // --- 2) Master wilayah ---------------------------------------------------
  const regions = await api<{ data: Array<{ id: string; code: string }> }>(
    token,
    "/harga-referensi/regions/list"
  );
  const jkt = regions.data.find((r) => r.code === "JKT");
  const sby = regions.data.find((r) => r.code === "SBY");
  check(
    "GET /regions/list mengembalikan master daerah",
    Boolean(jkt && sby),
    `regions=${regions.data.length} JKT=${jkt?.id ?? "-"} SBY=${sby?.id ?? "-"}`
  );
  if (!jkt || !sby) throw new Error("Region JKT/SBY tidak ditemukan");

  // --- 3) Riwayat harga ----------------------------------------------------
  const history = await api<{ data: unknown[] }>(token, "/harga-referensi/history?limit=10");
  check(
    "GET /history mengembalikan jejak harga",
    Array.isArray(history.data),
    `rows=${history.data.length}`
  );

  // --- 4) AHSP dengan acuan daerah -----------------------------------------
  // Pilih AHSP yang benar-benar memuat komponen ber-harga daerah, kalau
  // tidak pengujiannya tidak mengandung apa-apa (AHSP Loh/Upah saja).
  const ahspMaster = await api<{
    data: Array<{
      id: string;
      code: string;
      components: Array<{ priceItem: { code: string } }>;
      computed: { unitPrice: string };
    }>;
  }>(token, "/ahsp?pageSize=50");

  const denganHargaDaerah = ahspMaster.data.find((a) =>
    a.components.some((c) => list.data.some((r) => r.itemCode === c.priceItem.code))
  );
  const ahspTarget = denganHargaDaerah ?? ahspMaster.data[0];
  const ahspId = ahspTarget?.id;
  if (!ahspId) throw new Error("Tidak ada AHSP");

  const ahspJkt = await api<{ data: { computed: { unitPrice: string; lines: Array<{ code: string; priceFromRegion: boolean; regionCode: string | null }> } } }>(
    token,
    `/ahsp/${ahspId}?regionId=${jkt.id}`
  );
  const ahspSby = await api<{ data: { computed: { unitPrice: string } } }>(
    token,
    `/ahsp/${ahspId}?regionId=${sby.id}`
  );

  const regionLines = ahspJkt.data.computed.lines.filter((l) => l.priceFromRegion);
  check(
    "GET /ahsp?regionId= memakai harga daerah",
    regionLines.length > 0 && ahspJkt.data.computed.unitPrice !== ahspTarget.computed.unitPrice,
    `AHSP=${ahspTarget.code} master=${ahspTarget.computed.unitPrice} JKT=${ahspJkt.data.computed.unitPrice} SBY=${ahspSby.data.computed.unitPrice} barisDaerah=${regionLines.length}`
  );

  // --- 5) RAB memakai daerah acuan ------------------------------------------
  const created = await api<{ data: { id: string; number: string } }>(token, "/rab", {
    method: "POST",
    body: JSON.stringify({
      title: "Verifikasi Harga Daerah (API)",
      taxPct: "11",
      discountPct: "0",
      regionId: jkt.id,
      sections: [
        {
          name: "Verifikasi",
          items: [
            {
              ahspId,
              description: "Item verifikasi",
              unit: "ls",
              volume: "10",
              unitPrice: "0",
            },
          ],
        },
      ],
    }),
  });
  console.log(`\nRAB uji dibuat: ${created.data.number}\n`);

  const detail = await api<{ data: { regionId: string | null; region: { code: string } | null; sections: Array<{ items: Array<{ unitPrice: string; amount: string }> }> } }>(
    token,
    `/rab/${created.data.id}`
  );
  const item = detail.data.sections[0].items[0];
  check(
    "POST /rab menyimpan daerah acuan",
    detail.data.regionId === jkt.id && detail.data.region?.code === "JKT",
    `regionId=${detail.data.regionId} code=${detail.data.region?.code}`
  );
  check(
    "POST /rab memakai harga daerah pada item AHSP",
    item.unitPrice === ahspJkt.data.computed.unitPrice,
    `item=${item.unitPrice} ahspJKT=${ahspJkt.data.computed.unitPrice}`
  );

  // --- 6) Takeoff memakai harga daerah --------------------------------------
  const takeoff = await api<{ data: { lines: Array<{ code: string; unitPrice: string }> } }>(
    token,
    `/rab/${created.data.id}/takeoff`
  );
  // Baris takeoff yang punya harga daerah = komponen AHSP yang tertaut ke
  // master harga satuan punya data harga daerah di daerah acuan.
  const daerahCodes = new Set(
    list.data
      .filter((r) => (r.region as { code: string })?.code === "JKT" && r.priceItemId)
      .map((r) => r.itemCode as string)
  );
  const lineDaerah = takeoff.data.lines.find((l) => daerahCodes.has(l.code));
  const refDaerah = list.data.find(
    (r) => r.itemCode === lineDaerah?.code && (r.region as { code: string })?.code === "JKT"
  );
  check(
    "GET /takeoff memakai harga daerah",
    lineDaerah !== undefined && refDaerah !== undefined && lineDaerah.unitPrice === String(refDaerah.price),
    `baris=${lineDaerah?.code} takeoff=${lineDaerah?.unitPrice} referensi=${refDaerah?.price}`
  );

  // Bersihkan.
  await api(token, `/rab/${created.data.id}`, { method: "DELETE" });
  console.log("\nRAB uji dihapus.");

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} pemeriksaan lulus.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
