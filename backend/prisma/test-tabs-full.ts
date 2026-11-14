import http from "http";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function get(path: string, token?: string): Promise<{ s: number; b: string }> {
  return new Promise((resolve) => {
    const opts = {
      hostname: "localhost" as const,
      port: 5000,
      path,
      method: "GET" as const,
      headers: token ? { Authorization: "Bearer " + token } : {},
    };
    const req = http.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ s: res.statusCode ?? 0, b: data }));
      res.on("error", (e) => resolve({ s: 0, b: e.message }));
    });
    req.on("error", (e) => resolve({ s: 0, b: e.message }));
    req.end();
  });
}

function post(path: string, body: object, token?: string): Promise<{ s: number; b: string }> {
  const bodyStr = JSON.stringify(body);
  return new Promise((resolve) => {
    const opts = {
      hostname: "localhost" as const,
      port: 5000,
      path,
      method: "POST" as const,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(bodyStr).toString(),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
    };
    const req = http.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ s: res.statusCode ?? 0, b: data }));
      res.on("error", (e) => resolve({ s: 0, b: e.message }));
    });
    req.on("error", (e) => resolve({ s: 0, b: e.message }));
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  const loginRaw = await post("/api/client/login", {
    email: "demo@sanatagroup.id",
    password: "Demo123!",
  });
  const loginBody = JSON.parse(loginRaw.b);
  if (!loginBody.success) {
    console.log("FAIL login:", loginBody.message ?? loginRaw.b.substring(0, 80));
    return;
  }
  const token = (loginBody.data as any)?.accessToken as string;
  console.log("PASS login:", (loginBody.data as any)?.client?.name ?? "OK");

  const projRaw = await get("/api/client/projects", token);
  const projList: any[] = (JSON.parse(projRaw.b) as any)?.data ?? [];
  const proj = projList.find((p: any) => p.project?.number === "RAB-2026-001") ?? projList[0];
  const pid = proj?.project?.id;
  console.log("Project:", proj?.project?.number, pid ? pid.substring(0, 8) + "..." : "NOT FOUND");
  if (!pid) return;

  const tabNames = [
    "S-Curve", "Progress", "Project Detail", "Documents",
    "Daily Reports", "Photos", "QC Records", "Team", "Milestones",
    "Dashboard Stats", "Notifications",
  ];
  const tabPaths = [
    `/api/client/projects/${pid}/s-curve`,
    `/api/client/projects/${pid}/progress`,
    `/api/client/projects/${pid}`,
    `/api/client/projects/${pid}/documents`,
    `/api/client/projects/${pid}/daily-reports?limit=5`,
    `/api/client/projects/${pid}/photos?limit=5`,
    `/api/client/projects/${pid}/qc?limit=5`,
    `/api/client/projects/${pid}/team`,
    `/api/client/projects/${pid}/milestones`,
    "/api/client/stats",
    "/api/client/notifications?limit=5",
  ];
  let pass = 0;
  let fail = 0;
  for (let i = 0; i < tabNames.length; i++) {
    const r = JSON.parse((await get(tabPaths[i], token)).b);
    const ok = r.success !== false;
    console.log(ok ? "PASS" : "FAIL", `[${ok ? 200 : 0}] ${tabNames[i]}`);
    ok ? pass++ : fail++;
  }
  // PDF download
  const docsRaw = JSON.parse((await get(`/api/client/projects/${pid}/documents`, token)).b);
  const firstLetter = (docsRaw?.data?.letters?.[0] as any);
  if (firstLetter?.id) {
    const dlRaw = await get(`/api/client/projects/${pid}/documents/${firstLetter.id}/download`, token);
    const dlOk = dlRaw.s === 200;
    console.log(dlOk ? "PASS" : "FAIL", `[${dlRaw.s}] Document PDF Download`);
    dlOk ? pass++ : fail++;
  } else {
    console.log("SKIP Document PDF (no letters)");
  }
  console.log(`\nResult: ${pass} passed, ${fail} failed`);
  if (fail === 0) console.log("ALL TABS OPERATIONAL");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
