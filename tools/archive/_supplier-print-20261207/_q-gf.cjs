const mssql = require('./node_modules/mssql');
const cfg = require('./config.json'); const db = cfg.database;
(async () => {
  const pool = await mssql.connect({ server: db.server, port: db.port, database: db.database, user: db.user, password: db.password, options: { encrypt: false, trustServerCertificate: true } });
  const r = await pool.request().query("SELECT [dm],[mc] FROM dm_gf WHERE [dm] IN (N'YJ-KBL',N'YJ-YFHX')");
  console.log(r.recordset);
  await pool.close();
})().catch(e=>{console.error(e.message);process.exit(1)});
