// Quick DB check via pg module
const { Pool } = require("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name", (err, res) => {
  if (err) { console.error("ERR", err.message); process.exit(1); }
  const tables = res.rows.map(r => r.table_name);
  console.log("TABLES:", tables.join(", "));
  pool.query("SELECT 'count' as cmd, count(*) as n FROM region UNION ALL SELECT 'count', count(*) FROM harga_source UNION ALL SELECT 'count', count(*) FROM harga_referensi UNION ALL SELECT 'count', count(*) FROM ahsp UNION ALL SELECT 'count', count(*) FROM ahsp_component", (err, res) => {
    if (err) { console.error("ERR2", err.message); process.exit(1); }
    res.rows.forEach(r => console.log("  ", r.cmd, "=", r.n));
    pool.end();
  });
});
