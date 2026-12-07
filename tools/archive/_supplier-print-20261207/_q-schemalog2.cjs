const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const cols = await pool.request().query("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='yj_schema_log' ORDER BY ORDINAL_POSITION");
  console.log('cols:', cols.recordset.map(r=>r.COLUMN_NAME).join(','));
  const r2 = await pool.request().query("SELECT TOP 6 * FROM yj_schema_log ORDER BY applied_at DESC");
  console.log(JSON.stringify(r2.recordset, null, 1));
  const r3 = await pool.request().query("SELECT * FROM yj_schema_log WHERE script_name LIKE '%supplier-print%'");
  console.log('new:', JSON.stringify(r3.recordset));
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
