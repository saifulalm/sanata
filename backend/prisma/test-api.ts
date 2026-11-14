/**
 * Test S-Curve and document download API
 * Run: npx tsx prisma/test-api.ts
 */
import http from "http";

function req(method: string, path: string, body: unknown, token?: string) {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const opts: http.RequestOptions = {
      hostname: "localhost",
      port: 5000,
      path,
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
    };
    const r = http.request(opts, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(d) });
        } catch {
          resolve({ status: res.statusCode ?? 0, body: d });
        }
      });
    });
    r.on("error", reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function main() {
  const login = await req("POST", "/api/client/login", { email: "demo@sanatagroup.id", password: "Demo123!" });
  const token = (login.body as any).data?.accessToken as string;
  console.log("Login:", (login.body as any).success ? "✓" : "✗", "| Token:", token ? "yes" : "no");

  const projects = await req("GET", "/api/client/projects", null, token);
  const proj = (projects.body as any).data?.find((p: any) => p.project?.number === "RAB-2026-001") as any;
  console.log("Project:", proj?.project?.number, "|", proj?.project?.title);
  if (!proj?.project?.id) return;

  const projId = proj.project.id;

  // === S-Curve ===
  const scurve = await req("GET", `/api/client/projects/${projId}/s-curve`, null, token);
  const sd = scurve.body as any;
  console.log("\n=== S-Curve ===");
  console.log("Success:", sd.success);
  console.log("Planned curve points:", sd.data?.plannedCurve?.length ?? 0);
  console.log("Actual curve points:", sd.data?.actualCurve?.length ?? 0);
  console.log("Current progress:", sd.data?.currentProgress);
  console.log("Total amount:", sd.data?.totalAmount);
  if (sd.data?.plannedCurve?.length > 0) {
    console.log("First 3 planned:", JSON.stringify(sd.data.plannedCurve.slice(0, 3)));
  }
  if (sd.data?.actualCurve?.length > 0) {
    console.log("First 3 actual:", JSON.stringify(sd.data.actualCurve.slice(0, 3)));
  }

  // === Progress ===
  const progress = await req("GET", `/api/client/projects/${projId}/progress`, null, token);
  const pd = progress.body as any;
  console.log("\n=== Progress ===");
  console.log("Success:", pd.success);
  console.log("Planned curve:", pd.data?.plannedCurve?.length ?? 0);
  console.log("Actual curve:", pd.data?.actualCurve?.length ?? 0);

  // === Document Download ===
  const docs = await req("GET", `/api/client/projects/${projId}/documents`, null, token);
  const dd = docs.body as any;
  console.log("\n=== Documents ===");
  console.log("Success:", dd.success, "| Letters:", dd.data?.letters?.length);
  if (dd.data?.letters?.length > 0) {
    const letter = dd.data.letters[0];
    console.log("First letter:", letter.number, "| ID:", letter.id.substring(0, 8));
    const dl = await req("GET", `/api/client/projects/${projId}/documents/${letter.id}/download`, null, token);
    console.log("Download status:", dl.status, dl.status === 200 ? "✓ PDF generated" : "✗", typeof dl.body === "string" ? "(streaming)" : "");
  }
}

main().catch(console.error);
