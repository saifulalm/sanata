/**
 * Full API test for all Client Portal tabs
 * Run: npx tsx prisma/test-all-tabs.ts
 */
import http from "http";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function apiCall(method: string, path: string, token?: string): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve) => {
    const opts = {
      hostname: "localhost",
      port: 5000,
      path,
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
    };
    const req = http.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        try { resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode ?? 0, body: data }); }
      });
    });
    req.on("error", (e) => resolve({ status: 0, body: { error: e.message } }));
    req.end();
  });
}

function extract(body: unknown): string {
  const b = body as any;
  if (!b) return "null";
  if (b.success === true) {
    if (b.data == null) return "null data";
    if (Array.isArray(b.data)) return `${b.data.length} items`;
    if (typeof b.data === "object") {
      const keys = Object.keys(b.data).slice(0, 4).join(", ");
      return `{${keys}}`;
    }
    return "OK";
  }
  return b.message ?? String(b).substring(0, 80);
}

async function main() {
  // 1. Login
  const loginRes = await apiCall("POST", "/api/client/login", undefined);
  const loginBody = loginRes.body as any;
  const token = loginBody?.data?.accessToken;
  const refreshToken = loginBody?.data?.refreshToken;
  if (!token) {
    console.log("FAIL login:", loginBody?.message ?? loginBody);
    return;
  }
  console.log("LOGIN:", loginBody?.data?.client?.name ?? "OK");

  // 2. Get project
  const projRes = await apiCall("GET", "/api/client/projects", token);
  const projects = (projRes.body as any)?.data ?? [];
  const proj = projects.find((p: any) => p.project?.number === "RAB-2026-001") as any
    ?? projects[0] as any;
  const projId = proj?.project?.id;
  console.log("PROJECT:", proj?.project?.number, "|", proj?.project?.title ?? "n/a");
  if (!projId) { console.log("No project ID found"); return; }

  // 3. Test all endpoints
  const endpoints = [
    ["S-Curve", `/api/client/projects/${projId}/s-curve`],
    ["Progress", `/api/client/projects/${projId}/progress`],
    ["Project Detail", `/api/client/projects/${projId}`],
    ["Documents", `/api/client/projects/${projId}/documents`],
    ["Daily Reports", `/api/client/projects/${projId}/daily-reports?limit=5`],
    ["Photos", `/api/client/projects/${projId}/photos?limit=5`],
    ["QC Records", `/api/client/projects/${projId}/qc?limit=5`],
    ["Team", `/api/client/projects/${projId}/team`],
    ["Milestones", `/api/client/projects/${projId}/milestones`],
    ["Stats", `/api/client/stats`],
    ["Notifications", `/api/client/notifications?limit=5`],
    ["Preferences", `/api/client/notifications/preferences`],
  ];

  let passed = 0; let failed = 0;
  console.log("\nENDPOINT TESTS:");
  for (const [label, path] of endpoints) {
    const r = await apiCall("GET", path, token);
    const ok = r.status === 200 && (r.body as any)?.success !== false;
    const detail = ok ? extract(r.body) : (r.body as any)?.message ?? `HTTP ${r.status}`;
    console.log(`${ok ? "PASS" : "FAIL"} [${r.status}] ${label}: ${detail}`);
    if (ok) passed++; else failed++;
  }

  // Document download
  const docsRes = await apiCall("GET", `/api/client/projects/${projId}/documents`, token);
  const docs = (docsRes.body as any)?.data?.letters ?? [];
  if (docs.length > 0) {
    const dl = await apiCall("GET", `/api/client/projects/${projId}/documents/${docs[0].id}/download`, token);
    const dlOk = dl.status === 200;
    console.log(`${dlOk ? "PASS" : "FAIL"} [${dl.status}] Document PDF Download: HTTP ${dl.status}`);
    if (dlOk) passed++; else failed++;
  } else {
    console.log("SKIP  Document Download: no letters found");
  }

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  if (failed === 0) console.log("ALL TABS OPERATIONAL");
}

main().catch(console.error).finally(() => prisma.$disconnect());
