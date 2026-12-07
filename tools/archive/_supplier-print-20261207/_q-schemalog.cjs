const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const r = await pool.request().query("SELECT COUNT(*) n FROM yj_schema_log");
  console.log('schema_log rows =', r.recordset[0].n);
  const r2 = await pool.request().query("SELECT TOP 5 script_name, hash, applied_at FROM yj_schema_log ORDER BY applied_at DESC");
  console.log(r2.recordset);
  const r3 = await pool.request().query("SELECT TOP 5 * FROM yj_schema_log WHERE script_name LIKE '%supplier-print%'");
  console.log('new script rows:', r3.recordset);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
