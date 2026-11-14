const B = "http://localhost:5000";

async function main() {
  const l = await (
    await fetch(`${B}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "admin@sanatagroup.id", password: "admin123" }),
    })
  ).json();
  const tok = l.data.accessToken;
  const cs = (
    await (
      await fetch(`${B}/api/broadcasts/connections`, {
        headers: { Authorization: `Bearer ${tok}` },
      })
    ).json()
  ).data;
  const wa = cs.find((c: { provider: string }) => c.provider === "WHATSAPP_OPENWA");
  const r = await fetch(`${B}/api/broadcasts/connections/${wa.id}/session/pair`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ phoneNumber: "6281234567890" }),
  });
  console.log("PAIR HTTP", r.status, await r.text());
}

main();
